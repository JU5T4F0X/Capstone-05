<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\PemesananStoreRequest;
use App\Models\DetailPemesanan;
use App\Models\Event;
use App\Models\EventPendaftaran;
use App\Models\Meja;
use App\Models\Pembayaran;
use App\Models\Pemesanan;
use App\Models\Player;
use App\Services\BookingService;
use App\Services\MidtransService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class PemesananController extends Controller
{
    private const MENIT_BAYAR = 15;

    public function __construct(
        private MidtransService $midtrans,
        private BookingService $bookingService
    ) {
    }

    /**
     * Riwayat pemesanan milik pemain (atau semua untuk admin).
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $query = Pemesanan::with([
            'meja.venue',
            'event',
            'pembayaran',
            'detailPemesanans.player.user',
            'player.user',
        ])->latest('id');

        if ($user->role === 'player') {
            $player = Player::where('user_id', $user->id)->first();
            if (!$player) {
                return response()->json([
                    'success' => true,
                    'message' => 'Data riwayat pemesanan kosong',
                    'data' => [],
                ]);
            }
            $query->where('player_id', $player->id);
        }

        $perPage = (int) $request->input('per_page', 50);

        return response()->json([
            'success' => true,
            'message' => 'Daftar pemesanan berhasil diambil',
            'data' => $query->paginate($perPage),
        ]);
    }

    /**
     * Buat pemesanan 1 kursi + token pembayaran Midtrans.
     * Harga, jam selesai, dan kode booking SELALU dihitung di server.
     */
    public function store(PemesananStoreRequest $request): JsonResponse
    {
        $d = $request->validated();
        $durasi = (int) $d['durasi_jam'];

        $mulai = Carbon::createFromFormat('H:i', $d['waktu_mulai']);
        $selesai = $mulai->copy()->addHours($durasi);
        if (!$selesai->isSameDay($mulai)) {
            return response()->json([
                'success' => false,
                'message' => 'Sesi tidak boleh melewati tengah malam. Pilih jam mulai lebih awal.',
            ], 422);
        }
        $mulaiStr = $mulai->format('H:i:s');
        $selesaiStr = $selesai->format('H:i:s');

        $totalKhusus = $request->filled('total_biaya') && (int) $request->total_biaya > 0 ? (int) $request->total_biaya : null;
        $harga = $this->bookingService->hitungHarga($d['jenis_pemesanan'], $durasi, $totalKhusus);

        $user = $request->user();
        if ($user->role === 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Akun Administrator tidak dapat melakukan pemesanan meja permainan.',
            ], 403);
        }

        $player = Player::firstOrCreate(
            ['user_id' => $user->id],
            ['tanggal_daftar' => now(), 'status' => 'active']
        );

        $eventId = !empty($d['event_id'])
            ? (int) $d['event_id']
            : ($request->filled('event_id') ? (int) $request->input('event_id') : null);

        // ── VALIDASI KESESUAIAN MEJA DENGAN ALOKASI EVENT (JIKA PEMESANAN EVENT) ──
        if ($eventId) {
            $eventForCheck = Event::find($eventId);
            if ($eventForCheck && $eventForCheck->venue_id) {
                $maxEventTables = EventController::parseEventTableCount($eventForCheck->kuota);
                $allowedEventMejaIds = Meja::where('venue_id', $eventForCheck->venue_id)
                    ->orderBy('id')
                    ->limit($maxEventTables)
                    ->pluck('id')
                    ->map(fn ($id) => (int) $id)
                    ->toArray();

                if (!empty($allowedEventMejaIds) && !in_array((int) $d['meja_id'], $allowedEventMejaIds, true)) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Meja yang dipilih tidak termasuk dalam alokasi meja untuk event ini.',
                    ], 422);
                }
            }
        }

        // ── CEK 1 PEMAIN HANYA BOLEH 1 KURSI PER SESI/JADWAL (CEGAH DOUBLE-BOOKING) ──
        $existingBooking = Pemesanan::where('player_id', $player->id)
            ->whereDate('tanggal_main', $d['tanggal_main'])
            ->untukEvent($eventId)
            ->menempati()
            ->bentrok($mulaiStr, $selesaiStr)
            ->with(['meja', 'detailPemesanans', 'pembayaran'])
            ->first();

        if ($existingBooking) {
            $existingSeat = $existingBooking->detailPemesanans->first()?->posisi_kursi;
            $isSameTableAndSeat = (int) $existingBooking->meja_id === (int) $d['meja_id'] && $existingSeat === $d['kursi_pilihan'];
            $isPendingWithToken = $existingBooking->status_pemesanan === 'pending' && $existingBooking->pembayaran?->snap_token;

            // Jika sama persis dan masih pending, izinkan melanjutkan transaksi
            if ($isSameTableAndSeat && $isPendingWithToken) {
                return response()->json([
                    'success' => true,
                    'message' => 'Anda sudah memiliki pemesanan menunggu pembayaran untuk kursi ini.',
                    'data' => $this->payloadBayar($existingBooking, $existingBooking->pembayaran),
                ]);
            }

            // Jika mencoba memesan kursi lain pada sesi yang sama, tolak duplikasi
            $namaMeja = $existingBooking->meja?->nomor_meja ?? 'Meja Terkait';
            $seatLabel = $existingSeat ? strtoupper($existingSeat) : 'aktif';
            return response()->json([
                'success' => false,
                'message' => "Anda sudah terdaftar di {$namaMeja} (Kursi {$seatLabel}) pada jadwal ini. Setiap pemain hanya diperbolehkan memesan 1 kursi per sesi bermain.",
            ], 422);
        }

        // Tahap 1: cek bentrok kursi + simpan, dalam satu transaksi
        $hasil = DB::transaction(function () use ($d, $durasi, $player, $mulaiStr, $selesaiStr, $harga, $eventId) {
            $meja = Meja::lockForUpdate()->findOrFail($d['meja_id']);

            // ── REGULASI PEMILIHAN MEJA MAHJONGYUKS (Service Layer) ──
            $regulasiError = $this->bookingService->cekRegulasiMeja($meja, $d['tanggal_main'], $mulaiStr, $selesaiStr, $eventId);
            if ($regulasiError) {
                return ['error_regulasi' => $regulasiError];
            }

            $bentrok = Pemesanan::where('meja_id', $meja->id)
                ->whereDate('tanggal_main', $d['tanggal_main'])
                ->untukEvent($eventId)
                ->menempati()
                ->bentrok($mulaiStr, $selesaiStr)
                ->whereHas('detailPemesanans', fn ($q) => $q->where('posisi_kursi', $d['kursi_pilihan']))
                ->with('pembayaran')
                ->first();

            if ($bentrok) {
                return ['bentrok' => $bentrok];
            }

            $pemesanan = Pemesanan::create([
                'player_id' => $player->id,
                'meja_id' => $meja->id,
                'event_id' => $eventId,
                'tanggal_pemesanan' => now()->toDateString(),
                'tanggal_main' => $d['tanggal_main'],
                'waktu_mulai' => $mulaiStr,
                'waktu_selesai' => $selesaiStr,
                'jumlah_pemain' => 1,
                'jenis_pemesanan' => $d['jenis_pemesanan'],
                'status_pemesanan' => 'pending',
                'durasi_jam' => $durasi,
            ]);
            $pemesanan->update(['kode_booking' => sprintf('MJY-BOK-%05d', $pemesanan->id)]);

            DetailPemesanan::create([
                'pemesanan_id' => $pemesanan->id,
                'player_id' => $player->id,
                'status_kehadiran' => 'pending',
                'posisi_kursi' => $d['kursi_pilihan'],
            ]);

            $pembayaran = Pembayaran::create([
                'pemesanan_id' => $pemesanan->id,
                'tanggal_pembayaran' => null,
                'jumlah' => $harga['total'],
                'metode_pembayaran' => 'QRIS Instant', // nilai lama yang pasti diterima kolom; jenis asli ada di payment_type
                'status' => 'pending',
                // akhiran acak agar order_id tidak bentrok di Midtrans kalau database direset
                'order_id' => $pemesanan->kode_booking . '-' . strtoupper(Str::random(5)),
                'expires_at' => now()->addMinutes(self::MENIT_BAYAR),
            ]);

            return compact('pemesanan', 'pembayaran', 'meja');
        });

        if (isset($hasil['error_regulasi'])) {
            return response()->json([
                'success' => false,
                'message' => $hasil['error_regulasi'],
            ], 422);
        }

        if (isset($hasil['bentrok'])) {
            $b = $hasil['bentrok'];
            $milikSendiri = $b->player_id === $player->id
                && $b->status_pemesanan === 'pending'
                && $b->pembayaran?->snap_token;

            if ($milikSendiri) {
                return response()->json([
                    'success' => true,
                    'message' => 'Anda sudah punya pemesanan menunggu pembayaran untuk kursi ini.',
                    'data' => $this->payloadBayar($b, $b->pembayaran),
                ]);
            }

            return response()->json([
                'success' => false,
                'message' => 'Kursi ini sudah dipesan pada jam tersebut. Silakan pilih kursi atau jam lain.',
            ], 409);
        }

        ['pemesanan' => $pemesanan, 'pembayaran' => $pembayaran, 'meja' => $meja] = $hasil;

        // ── AUTO-REGISTER PLAYER KE EVENT JIKA PEMESANAN BERASAL DARI PORTAL EVENT ──
        $eventId = $request->input('event_id');
        if ($eventId) {
            $event = Event::find($eventId);
            if ($event) {
                // Daftarkan player ke event jika belum terdaftar
                EventPendaftaran::firstOrCreate(
                    ['event_id' => $event->id, 'player_id' => $player->id],
                    [
                        'tanggal_daftar' => now(),
                        'status_pendaftaran' => 'terdaftar',
                        'catatan' => 'Terdaftar melalui pemesanan kursi event (Booking #' . $pemesanan->kode_booking . ')',
                    ]
                );
            }
        }

        // Opsi 1: Pesan Sekarang, Bayar Nanti (Lock kursi, status pending, tanpa paksa gateway)
        if ($request->input('pilihan_bayar') === 'bayar_nanti') {
            $pembayaran->update([
                'metode_pembayaran' => 'Bayar Nanti / Tunai di Kasir',
                'expires_at' => now()->addDays(7), // tidak langsung expire 15 menit
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Pemesanan berhasil disimpan! Kursi Anda telah dikunci dengan status Menunggu Pembayaran.',
                'data' => [
                    'pemesanan_id' => $pemesanan->id,
                    'kode_booking' => $pemesanan->kode_booking,
                    'status' => 'pending',
                    'pilihan_bayar' => 'bayar_nanti',
                    'total_bayar' => (int) $pembayaran->jumlah,
                    'kursi' => $d['kursi_pilihan'],
                    'meja_id' => $meja->id,
                    'tiket' => $this->dataTiket($pemesanan, $pembayaran),
                ],
            ], 201);
        }

        // Opsi 2: Pesan & Bayar Langsung (minta token ke Midtrans)
        try {
            $token = $this->midtrans->createSnapToken([
                'transaction_details' => [
                    'order_id' => $pembayaran->order_id,
                    'gross_amount' => $harga['total'],
                ],
                'item_details' => [[
                    'id' => 'MEJA-' . $meja->id,
                    'price' => $harga['total'],
                    'quantity' => 1,
                    'name' => "Sewa Meja {$meja->nomor_meja} ({$durasi} jam)",
                ]],
                'customer_details' => [
                    'first_name' => $user->name ?? $user->nama ?? 'Pemain',
                    'email' => $user->email,
                ],
                'expiry' => [
                    'start_time' => now()->format('Y-m-d H:i:s O'),
                    'unit' => 'minutes',
                    'duration' => self::MENIT_BAYAR,
                ],
                'page_expiry' => [
                    'duration' => self::MENIT_BAYAR,
                    'unit' => 'minutes',
                ],
            ]);
        } catch (\Throwable $e) {
            Log::error('Midtrans gagal membuat snap token: ' . $e->getMessage());
            $pembayaran->update(['status' => 'failed']);
            $pemesanan->update(['status_pemesanan' => 'cancelled']);

            return response()->json([
                'success' => false,
                'message' => 'Gagal menghubungi layanan pembayaran. Silakan coba lagi.',
                'detail' => config('app.debug') ? $e->getMessage() : null,
            ], 502);
        }

        $pembayaran->update(['snap_token' => $token]);

        return response()->json([
            'success' => true,
            'message' => 'Pemesanan dibuat. Silakan selesaikan pembayaran.',
            'data' => $this->payloadBayar($pemesanan->fresh(), $pembayaran->fresh()),
        ], 201);
    }

    /**
     * Status pembayaran (dipoll frontend). Hanya pemilik atau admin.
     */
    public function status(Request $request, int $id): JsonResponse
    {
        $pemesanan = Pemesanan::with(['meja.venue', 'pembayaran', 'detailPemesanans', 'player.user'])->find($id);

        if (!$pemesanan) {
            return response()->json(['success' => false, 'message' => 'Data pemesanan tidak ditemukan.'], 404);
        }

        $user = $request->user();
        if ($user->role !== 'admin' && $pemesanan->player?->user_id !== $user->id) {
            return response()->json(['success' => false, 'message' => 'Anda tidak berhak melihat pemesanan ini.'], 403);
        }

        $pembayaran = $pemesanan->pembayaran;

        if ($pembayaran && $pembayaran->status === 'pending') {
            // Sinkronisasi cadangan ke Midtrans (maks. 1x tiap 8 detik per order)
            if ($pembayaran->order_id && Cache::add('midtrans-sync:' . $pembayaran->order_id, 1, 8)) {
                $s = $this->midtrans->status($pembayaran->order_id);
                if ($s && isset($s->transaction_status)) {
                    $pembayaran->terapkanStatusGateway(
                        $s->transaction_status,
                        $s->fraud_status ?? null,
                        $s->payment_type ?? null
                    );
                }
            }

            // Lewat batas waktu dan belum dibayar: lepaskan kursi
            if ($pembayaran->status === 'pending' && $pembayaran->expires_at && $pembayaran->expires_at->isPast()) {
                $pembayaran->terapkanStatusGateway('expire');
            }

            $pembayaran->refresh();
            $pemesanan->refresh();
        }

        $state = $this->nilaiStatus($pembayaran);

        return response()->json([
            'success' => true,
            'data' => [
                'pemesanan_id' => $pemesanan->id,
                'status' => $state,
                'kode_booking' => $pemesanan->kode_booking,
                'snap_token' => $state === 'pending' ? $pembayaran?->snap_token : null,
                'expires_at' => $pembayaran?->expires_at,
                'tiket' => $state === 'paid' ? $this->dataTiket($pemesanan, $pembayaran) : null,
            ],
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $pemesanan = Pemesanan::with([
            'meja.venue',
            'pembayaran',
            'detailPemesanans.player.user',
            'player.user',
        ])->find($id);

        if (!$pemesanan) {
            return response()->json(['success' => false, 'message' => 'Data pemesanan tidak ditemukan.'], 404);
        }

        $user = $request->user();
        if ($user->role === 'player' && $pemesanan->player->user_id !== $user->id) {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak memiliki otorisasi untuk melihat pemesanan ini.',
            ], 403);
        }

        return response()->json([
            'success' => true,
            'message' => 'Detail pemesanan berhasil dimuat.',
            'data' => $pemesanan,
        ]);
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        $pemesanan = Pemesanan::with('pembayaran')->find($id);

        if (!$pemesanan) {
            return response()->json(['success' => false, 'message' => 'Data pemesanan tidak ditemukan.'], 404);
        }

        $user = $request->user();
        if ($user->role === 'player' && $pemesanan->player->user_id !== $user->id) {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak memiliki otorisasi untuk membatalkan pemesanan ini.',
            ], 403);
        }

        if ($pemesanan->status_pemesanan === 'cancelled') {
            return response()->json(['success' => false, 'message' => 'Pemesanan ini sudah dibatalkan sebelumnya.'], 400);
        }

        if ($pemesanan->pembayaran?->status === 'paid') {
            return response()->json([
                'success' => false,
                'message' => 'Pemesanan yang sudah dibayar tidak bisa dibatalkan dari sini. Hubungi admin untuk refund.',
            ], 409);
        }

        $pemesanan->update(['status_pemesanan' => 'cancelled']);
        $pemesanan->pembayaran?->update(['status' => 'failed']);

        // Sinkronkan pembatalan ke EventPendaftaran jika pemesanan ini berada pada jadwal Event aktif di venue terkait
        $pemesanan->loadMissing('meja');
        if ($pemesanan->meja && $pemesanan->tanggal_main) {
            $matchingEvents = Event::where('venue_id', $pemesanan->meja->venue_id)
                ->whereDate('tanggal_event', $pemesanan->tanggal_main)
                ->where('waktu_mulai', '<', $pemesanan->waktu_selesai)
                ->where('waktu_selesai', '>', $pemesanan->waktu_mulai)
                ->pluck('id')
                ->toArray();

            if (!empty($matchingEvents)) {
                EventPendaftaran::whereIn('event_id', $matchingEvents)
                    ->where('player_id', $pemesanan->player_id)
                    ->where('status_pendaftaran', '!=', 'batal')
                    ->update(['status_pendaftaran' => 'batal']);
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'Pemesanan berhasil dibatalkan.',
            'data' => $pemesanan,
        ]);
    }

    /**
     * Pemain ganti kursi ke kursi kosong (Self-Service Switch Seat).
     * Wajib mematuhi regulasi pemilihan meja MahjongYuks (tidak boleh buka meja kosong baru jika ada meja terisi sebagian).
     */
    public function gantiKursi(Request $request, int $id): JsonResponse
    {
        $request->validate([
            'meja_id' => 'required|integer|exists:mejas,id',
            'kursi_baru' => 'required|in:ton,nan,sha,pei,east,south,west,north',
        ]);

        $user = $request->user();
        $player = Player::where('user_id', $user->id)->first();
        if (!$player) {
            return response()->json(['success' => false, 'message' => 'Akun pemain tidak ditemukan.'], 404);
        }

        $pemesanan = Pemesanan::with(['detailPemesanans', 'meja'])->find($id);
        if (!$pemesanan || (int) $pemesanan->player_id !== (int) $player->id) {
            return response()->json(['success' => false, 'message' => 'Pemesanan tidak ditemukan atau bukan milik Anda.'], 403);
        }

        if ($pemesanan->status_pemesanan === 'cancelled') {
            return response()->json(['success' => false, 'message' => 'Pemesanan yang sudah dibatalkan tidak dapat diubah kursinya.'], 400);
        }

        $kursiBaru = strtolower($request->kursi_baru);
        $windMap = ['east' => 'ton', 'south' => 'nan', 'west' => 'sha', 'north' => 'pei'];
        if (isset($windMap[$kursiBaru])) {
            $kursiBaru = $windMap[$kursiBaru];
        }

        $targetMeja = Meja::findOrFail($request->meja_id);

        return DB::transaction(function () use ($pemesanan, $targetMeja, $kursiBaru) {
            // Cek apakah kursi tujuan sudah ditempati pemesan lain pada jadwal yang sama
            $bentrok = Pemesanan::where('meja_id', $targetMeja->id)
                ->where('id', '!=', $pemesanan->id)
                ->whereDate('tanggal_main', $pemesanan->tanggal_main)
                ->menempati()
                ->bentrok($pemesanan->waktu_mulai, $pemesanan->waktu_selesai)
                ->whereHas('detailPemesanans', fn ($q) => $q->where('posisi_kursi', $kursiBaru))
                ->exists();

            if ($bentrok) {
                return response()->json([
                    'success' => false,
                    'message' => 'Kursi yang Anda tuju sudah ditempati pemain lain. Silakan pilih kursi kosong lainnya.',
                ], 409);
            }

            // Jika berpindah ke meja yang berbeda, cek regulasi meja
            if ((int) $pemesanan->meja_id !== (int) $targetMeja->id) {
                $regulasiError = $this->bookingService->cekRegulasiMeja(
                    $targetMeja,
                    $pemesanan->tanggal_main,
                    $pemesanan->waktu_mulai,
                    $pemesanan->waktu_selesai
                );

                if ($regulasiError) {
                    return response()->json([
                        'success' => false,
                        'message' => $regulasiError,
                    ], 422);
                }

                $pemesanan->update(['meja_id' => $targetMeja->id]);
            }

            // Update posisi kursi di detail_pemesanans
            $detail = $pemesanan->detailPemesanans->first();
            if ($detail) {
                $detail->update(['posisi_kursi' => $kursiBaru]);
            } else {
                DetailPemesanan::create([
                    'pemesanan_id' => $pemesanan->id,
                    'player_id' => $pemesanan->player_id,
                    'status_kehadiran' => 'pending',
                    'posisi_kursi' => $kursiBaru,
                ]);
            }

            return response()->json([
                'success' => true,
                'message' => "Posisi kursi berhasil dipindahkan ke Meja {$targetMeja->nomor_meja} - Kursi " . strtoupper($kursiBaru) . '.',
                'data' => $pemesanan->fresh(['meja.venue', 'detailPemesanans', 'pembayaran']),
            ]);
        });
    }

    /**
     * Admin verifikasi pembayaran tunai langsung di toko / venue (Cash).
     */
    public function adminBayarCash(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user->role !== 'admin') {
            return response()->json(['success' => false, 'message' => 'Hanya admin yang berwenang memverifikasi pembayaran kasir.'], 403);
        }

        $pemesanan = Pemesanan::with(['pembayaran', 'meja.venue', 'detailPemesanans.player.user'])->find($id);
        if (!$pemesanan) {
            return response()->json(['success' => false, 'message' => 'Data pemesanan tidak ditemukan.'], 404);
        }

        DB::beginTransaction();
        try {
            $pembayaran = $pemesanan->pembayaran;
            if (!$pembayaran) {
                $pembayaran = Pembayaran::create([
                    'pemesanan_id' => $pemesanan->id,
                    'tanggal_pembayaran' => now()->toDateString(),
                    'jumlah' => 150000,
                    'metode_pembayaran' => 'Tunai di Kasir',
                    'status' => 'paid',
                    'paid_at' => now(),
                ]);
            } else {
                $pembayaran->update([
                    'status' => 'paid',
                    'metode_pembayaran' => 'Tunai di Kasir',
                    'tanggal_pembayaran' => now()->toDateString(),
                    'paid_at' => now(),
                    'bukti_pembayaran' => 'CASH-RECEIPT-' . strtoupper(Str::random(6)),
                ]);
            }

            $pemesanan->update(['status_pemesanan' => 'confirmed']);

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Pembayaran tunai di venue berhasil diverifikasi! Pemesanan kini berstatus Terkonfirmasi (Lunas).',
                'data' => $pemesanan->fresh(['pembayaran', 'meja.venue', 'detailPemesanans.player.user']),
            ]);
        } catch (\Throwable $e) {
            DB::rollBack();
            return response()->json(['success' => false, 'message' => 'Gagal memverifikasi pembayaran tunai: ' . $e->getMessage()], 500);
        }
    }

    /**
     * Admin menolak / membatalkan pemesanan yang belum dibayar (Reject Unpaid Booking).
     */
    public function adminReject(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user->role !== 'admin') {
            return response()->json(['success' => false, 'message' => 'Hanya admin yang berwenang menolak pemesanan.'], 403);
        }

        $pemesanan = Pemesanan::with('pembayaran')->find($id);
        if (!$pemesanan) {
            return response()->json(['success' => false, 'message' => 'Data pemesanan tidak ditemukan.'], 404);
        }

        $pemesanan->update(['status_pemesanan' => 'cancelled']);
        $pemesanan->pembayaran?->update(['status' => 'failed']);

        // Sinkronkan pembatalan ke EventPendaftaran jika pemesanan ini berada pada jadwal Event aktif di venue terkait
        $pemesanan->loadMissing('meja');
        if ($pemesanan->meja && $pemesanan->tanggal_main) {
            $matchingEvents = Event::where('venue_id', $pemesanan->meja->venue_id)
                ->whereDate('tanggal_event', $pemesanan->tanggal_main)
                ->where('waktu_mulai', '<', $pemesanan->waktu_selesai)
                ->where('waktu_selesai', '>', $pemesanan->waktu_mulai)
                ->pluck('id')
                ->toArray();

            if (!empty($matchingEvents)) {
                EventPendaftaran::whereIn('event_id', $matchingEvents)
                    ->where('player_id', $pemesanan->player_id)
                    ->where('status_pendaftaran', '!=', 'batal')
                    ->update(['status_pendaftaran' => 'batal']);
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'Pemesanan berhasil ditolak / dibatalkan. Kursi telah dilepas kembali untuk pemain lain.',
            'data' => $pemesanan->fresh(),
        ]);
    }

    /**
     * Admin ganti kursi / switch seat (Pindah ke kursi kosong ATAU swap kursi antar pemain).
     */
    public function adminSwitchSeat(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user->role !== 'admin') {
            return response()->json(['success' => false, 'message' => 'Hanya admin yang berwenang mengelola switch seat.'], 403);
        }

        $request->validate([
            'meja_id' => 'required|integer|exists:mejas,id',
            'kursi_baru' => 'required|in:ton,nan,sha,pei,east,south,west,north',
            'swap_with_pemesanan_id' => 'nullable|integer|exists:pemesanans,id',
        ]);

        $pemesanan = Pemesanan::with(['detailPemesanans', 'meja'])->find($id);
        if (!$pemesanan) {
            return response()->json(['success' => false, 'message' => 'Data pemesanan tidak ditemukan.'], 404);
        }

        $targetMeja = Meja::findOrFail($request->meja_id);
        $kursiBaru = strtolower($request->kursi_baru);
        $windMap = ['east' => 'ton', 'south' => 'nan', 'west' => 'sha', 'north' => 'pei'];
        if (isset($windMap[$kursiBaru])) {
            $kursiBaru = $windMap[$kursiBaru];
        }

        return DB::transaction(function () use ($pemesanan, $targetMeja, $kursiBaru, $request) {
            // Jika swap antar dua pemain yang sudah memesan
            if ($request->filled('swap_with_pemesanan_id')) {
                $swapBooking = Pemesanan::with(['detailPemesanans', 'meja'])->findOrFail($request->swap_with_pemesanan_id);

                $detailA = $pemesanan->detailPemesanans->first();
                $detailB = $swapBooking->detailPemesanans->first();

                $kursiA = $detailA?->posisi_kursi;
                $kursiB = $detailB?->posisi_kursi;
                $mejaA = $pemesanan->meja_id;
                $mejaB = $swapBooking->meja_id;

                // Tukar data
                if ($detailA) $detailA->update(['posisi_kursi' => $kursiB]);
                if ($detailB) $detailB->update(['posisi_kursi' => $kursiA]);

                $pemesanan->update(['meja_id' => $mejaB]);
                $swapBooking->update(['meja_id' => $mejaA]);

                return response()->json([
                    'success' => true,
                    'message' => 'Pertukaran kursi (Seat Swap) antar pemain berhasil diperbarui secara tersentralisasi.',
                    'data' => [
                        'pemesanan' => $pemesanan->fresh(['meja.venue', 'detailPemesanans.player.user']),
                        'swap_booking' => $swapBooking->fresh(['meja.venue', 'detailPemesanans.player.user']),
                    ],
                ]);
            }

            // Jika pindah ke kursi kosong
            $bentrok = Pemesanan::where('meja_id', $targetMeja->id)
                ->where('id', '!=', $pemesanan->id)
                ->whereDate('tanggal_main', $pemesanan->tanggal_main)
                ->menempati()
                ->bentrok($pemesanan->waktu_mulai, $pemesanan->waktu_selesai)
                ->whereHas('detailPemesanans', fn ($q) => $q->where('posisi_kursi', $kursiBaru))
                ->exists();

            if ($bentrok) {
                return response()->json([
                    'success' => false,
                    'message' => 'Kursi tujuan sudah ditempati. Gunakan opsi Tukar Kursi (Swap) jika ingin bertukar dengan pemain tersebut.',
                ], 409);
            }

            $pemesanan->update(['meja_id' => $targetMeja->id]);
            $detail = $pemesanan->detailPemesanans->first();
            if ($detail) {
                $detail->update(['posisi_kursi' => $kursiBaru]);
            }

            return response()->json([
                'success' => true,
                'message' => "Kursi berhasil dialihkan ke Meja {$targetMeja->nomor_meja} - Kursi " . strtoupper($kursiBaru) . '.',
                'data' => $pemesanan->fresh(['meja.venue', 'detailPemesanans.player.user', 'pembayaran']),
            ]);
        });
    }

    /**
     * Dapatkan / perbarui Snap Token Midtrans untuk pelunasan pembayaran booking yang berstatus pending (Bayar Nanti).
     */
    public function bayarOnline(Request $request, $id): JsonResponse
    {
        $user = $request->user();

        $numericId = is_numeric($id) ? (int) $id : (int) preg_replace('/[^0-9]/', '', (string) $id);
        $pemesanan = Pemesanan::with(['meja.venue', 'pembayaran', 'player.user'])
            ->where(function ($q) use ($id, $numericId) {
                if ($numericId > 0) {
                    $q->where('id', $numericId);
                }
                $q->orWhere('kode_booking', $id)
                  ->orWhere('kode_booking', 'like', "%{$id}%");
            })
            ->first();

        if (!$pemesanan) {
            return response()->json([
                'success' => false,
                'message' => 'Data pemesanan tidak ditemukan.',
            ], 404);
        }

        if ($user->role !== 'admin' && $pemesanan->player?->user_id !== $user->id) {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak berhak mengakses transaksi ini.',
            ], 403);
        }

        if ($pemesanan->status_pemesanan === 'confirmed' || $pemesanan->pembayaran?->status === 'paid') {
            return response()->json([
                'success' => false,
                'message' => 'Pemesanan ini sudah terkonfirmasi dan lunas.',
            ], 400);
        }

        if ($pemesanan->status_pemesanan === 'cancelled') {
            return response()->json([
                'success' => false,
                'message' => 'Pemesanan ini sudah dibatalkan.',
            ], 400);
        }

        $pembayaran = $pemesanan->pembayaran;
        $meja = $pemesanan->meja;
        $durasi = (int) ($pemesanan->durasi_jam ?: 2);
        $grossAmount = (int) ($pembayaran ? $pembayaran->jumlah : 95000);

        // Jika snap_token masih ada dan belum expire (> 2 menit tersisa), gunakan token yang aktif
        $reuseToken = false;
        if ($pembayaran && $pembayaran->snap_token && $pembayaran->expires_at && $pembayaran->expires_at->isFuture()) {
            if ($pembayaran->expires_at->diffInMinutes(now()) >= 2) {
                $reuseToken = true;
            }
        }

        if ($reuseToken) {
            return response()->json([
                'success' => true,
                'message' => 'Sesi pembayaran Midtrans berhasil dimuat.',
                'data' => [
                    'pemesanan_id' => $pemesanan->id,
                    'kode_booking' => $pemesanan->kode_booking,
                    'order_id' => $pembayaran->order_id,
                    'snap_token' => $pembayaran->snap_token,
                    'total_bayar' => $grossAmount,
                ],
            ]);
        }

        // Jika belum ada token atau sudah expired, buat order_id baru yang unik untuk Midtrans
        $newOrderId = 'MJY-' . $pemesanan->id . '-' . strtoupper(Str::random(5));

        try {
            $token = $this->midtrans->createSnapToken([
                'transaction_details' => [
                    'order_id' => $newOrderId,
                    'gross_amount' => $grossAmount,
                ],
                'item_details' => [[
                    'id' => 'MEJA-' . ($meja ? $meja->id : '1'),
                    'price' => $grossAmount,
                    'quantity' => 1,
                    'name' => "Pelunasan Meja " . ($meja ? $meja->nomor_meja : '01') . " ({$durasi} jam)",
                ]],
                'customer_details' => [
                    'first_name' => $user->nama ?? $user->name ?? 'Pemain',
                    'email' => $user->email,
                    'phone' => $user->no_telepon ?? '08123456789',
                ],
                'expiry' => [
                    'start_time' => now()->format('Y-m-d H:i:s O'),
                    'unit' => 'minutes',
                    'duration' => self::MENIT_BAYAR,
                ],
                'page_expiry' => [
                    'duration' => self::MENIT_BAYAR,
                    'unit' => 'minutes',
                ],
            ]);
        } catch (\Throwable $e) {
            Log::error('Midtrans Snap gagal dibuat untuk pelunasan pemesanan ' . $pemesanan->id . ': ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Gagal menghubungi gateway Midtrans: ' . $e->getMessage(),
            ], 502);
        }

        if ($pembayaran) {
            $pembayaran->update([
                'order_id' => $newOrderId,
                'snap_token' => $token,
                'metode_pembayaran' => 'Midtrans Snap (Online)',
                'expires_at' => now()->addMinutes(self::MENIT_BAYAR),
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Sesi pembayaran Midtrans berhasil dibuat.',
            'data' => [
                'pemesanan_id' => $pemesanan->id,
                'kode_booking' => $pemesanan->kode_booking,
                'order_id' => $newOrderId,
                'snap_token' => $token,
                'total_bayar' => $grossAmount,
            ],
        ]);
    }

    // ----------------------------------------------------------------

    private function payloadBayar(Pemesanan $p, Pembayaran $b): array
    {
        return [
            'pemesanan_id' => $p->id,
            'kode_booking' => $p->kode_booking,
            'order_id' => $b->order_id,
            'snap_token' => $b->snap_token,
            'total_bayar' => (int) $b->jumlah,
            'expires_at' => $b->expires_at,
            'rincian' => $this->bookingService->hitungHarga($p->jenis_pemesanan, (int) $p->durasi_jam, (int) $b->jumlah),
        ];
    }

    private function nilaiStatus(?Pembayaran $b): string
    {
        if (!$b) {
            return 'failed';
        }
        if ($b->status === 'paid') {
            return 'paid';
        }
        if ($b->status === 'pending') {
            return ($b->expires_at && $b->expires_at->isPast()) ? 'expired' : 'pending';
        }

        return $b->status_midtrans === 'expire' ? 'expired' : 'failed';
    }

    private function dataTiket(Pemesanan $p, ?Pembayaran $b): array
    {
        return $this->bookingService->formatTiket($p, $b);
    }
}