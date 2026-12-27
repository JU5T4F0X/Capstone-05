<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\EventRequest;
use App\Models\DetailPemesanan;
use App\Models\Event;
use App\Models\EventPendaftaran;
use App\Models\GameRound;
use App\Models\GameTable;
use App\Models\Meja;
use App\Models\Pembayaran;
use App\Models\Pemesanan;
use App\Models\Player;
use App\Models\ScoreRevision;
use App\Models\SesiBermain;
use App\Models\SkorPemain;
use App\Models\TablePlayer;
use App\Models\WinRecord;
use App\Models\Venue;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class EventController extends Controller
{
    /**
     * Urutan rotasi kursi otomatis (Clockwise pada denah meja):
     * Timur (ton) -> Utara (pei) -> Barat (sha) -> Selatan (nan)
     */
    public const AUTO_SEAT_ORDER = ['ton', 'pei', 'sha', 'nan'];

    public const SEAT_LABELS = [
        'ton' => 'Timur (Ton)',
        'pei' => 'Utara (Pei)',
        'sha' => 'Barat (Sha)',
        'nan' => 'Selatan (Nan)',
    ];
    /**
     * Ambil daftar seluruh event dengan pencarian dan filter.
     * Masyarakat umum hanya melihat event terpublikasi (bukan draft).
     * Admin dapat melihat seluruh event termasuk draft.
     */
    public function index(Request $request): JsonResponse
    {
        $user = auth('sanctum')->user();
        $isAdmin = $user && $user->isAdmin();
        $player = $user && $user->isPlayer() ? $user->player : null;

        $query = Event::with(['venue', 'pendaftarans']);

        // Jika bukan Admin, sembunyikan event draf dan non-event (hanya tampilkan jenis_event 'Event')
        if (! $isAdmin) {
            $query->where('status', '!=', 'draft');
            $query->where(function ($q) {
                $q->where('jenis_event', 'Event')
                  ->orWhere('jenis_event', 'event')
                  ->orWhereNull('jenis_event');
            });
        } elseif ($request->filled('jenis_event') && $request->jenis_event !== 'all') {
            $query->where('jenis_event', $request->jenis_event);
        }

        // Filter pencarian nama atau deskripsi
        if ($request->filled('q')) {
            $search = $request->input('q');
            $query->where(function ($q) use ($search) {
                $q->where('nama_event', 'like', "%{$search}%")
                  ->orWhere('deskripsi', 'like', "%{$search}%");
            });
        }

        // Filter status
        if ($request->filled('status') && $request->status !== 'all') {
            $query->where('status', $request->status);
        }

        $sortOrder = strtolower($request->input('sort_order', 'desc')) === 'asc' ? 'asc' : 'desc';
        $events = $query->orderBy('tanggal_event', $sortOrder)
                        ->orderBy('waktu_mulai', $sortOrder)
                        ->orderBy('id', $sortOrder)
                        ->get();

        $formatted = $events->map(function ($event) use ($player) {
            return $this->formatEvent($event, false, $player);
        });

        return response()->json([
            'success' => true,
            'message' => 'Daftar event berhasil dimuat',
            'data' => $formatted,
        ]);
    }

    /**
     * Ambil detail satu event berdasarkan ID.
     * Event draf hanya dapat dibuka oleh Admin.
     */
    public function show(Request $request, $id): JsonResponse
    {
        $user = auth('sanctum')->user();
        $isAdmin = $user && $user->isAdmin();
        $player = $user && $user->isPlayer() ? $user->player : null;

        $event = Event::with(['venue', 'pendaftarans.player.user'])->find($id);

        if (! $event) {
            return response()->json([
                'success' => false,
                'message' => 'Event tidak ditemukan.',
            ], 404);
        }

        if ($event->status === 'draft' && ! $isAdmin) {
            return response()->json([
                'success' => false,
                'message' => 'Event ini belum dipublikasikan.',
            ], 403);
        }

        return response()->json([
            'success' => true,
            'message' => 'Detail event berhasil dimuat',
            'data' => $this->formatEvent($event, true, $player),
        ]);
    }

    /**
     * Pendaftaran Event oleh Player yang sedang Login.
     * Wajib auth:sanctum & role 'player'.
     * Menjaga identitas player strictly dari user login.
     */
    public function daftar(Request $request, $id): JsonResponse
    {
        $user = $request->user();

        // 1. Validasi peran pemain
        if (! $user || ! $user->isPlayer()) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya pengguna dengan akun Pemain (Player) yang dapat mendaftar event.',
            ], 403);
        }

        // 2. Ambil atau buat profil Player terkait
        $player = $user->player ?: Player::firstOrCreate(
            ['user_id' => $user->id],
            ['tanggal_daftar' => now(), 'status' => 'active']
        );

        // 3. Ambil data event
        $event = Event::with(['pendaftarans'])->find($id);

        if (! $event) {
            return response()->json([
                'success' => false,
                'message' => 'Event yang dipilih tidak ditemukan.',
            ], 404);
        }

        // 4. Validasi status publikasi & keterbukaan event
        if ($event->status === 'draft') {
            return response()->json([
                'success' => false,
                'message' => 'Pendaftaran belum dibuka karena event masih berupa draf.',
            ], 422);
        }

        if ($event->status === 'cancelled') {
            return response()->json([
                'success' => false,
                'message' => 'Pendaftaran tidak dapat diproses karena event ini telah dibatalkan.',
            ], 422);
        }

        if ($event->status === 'selesai' || $event->status === 'finished') {
            return response()->json([
                'success' => false,
                'message' => 'Pendaftaran telah ditutup karena event ini sudah selesai.',
            ], 422);
        }

        // 5. Validasi kuota pendaftaran (1 meja = 4 pemain)
        $maxCapacity = $this->parseEventCapacity($event->kuota);

        $activeRegistrationsCount = $event->pendaftarans()
            ->where('status_pendaftaran', '!=', 'batal')
            ->count();

        if ($maxCapacity > 0 && $activeRegistrationsCount >= $maxCapacity) {
            return response()->json([
                'success' => false,
                'message' => 'Kuota pendaftaran untuk event ini telah penuh.',
            ], 422);
        }

        // 6. Validasi satu pendaftaran per player (Mencegah ganda)
        $existing = EventPendaftaran::where('event_id', $event->id)
            ->where('player_id', $player->id)
            ->first();

        if ($existing) {
            if ($existing->status_pendaftaran === 'batal') {
                // Aktifkan kembali pendaftaran & alokasikan kursi otomatis dalam satu transaksi
                $reassigned = DB::transaction(function () use ($event, $player, $existing, $request) {
                    $seatInfo = $this->assignInstantEventSeat($event, $player);
                    if (! $seatInfo) {
                        return null;
                    }

                    $catatanBaru = $request->input(
                        'catatan',
                        "Auto-seat: {$seatInfo['meja_label']} - Kursi {$seatInfo['kursi_label']} (Booking #{$seatInfo['kode_booking']})"
                    );

                    $existing->update([
                        'status_pendaftaran' => 'terdaftar',
                        'tanggal_daftar' => now(),
                        'catatan' => $catatanBaru,
                    ]);

                    return $seatInfo;
                });

                if (! $reassigned) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Kuota kursi meja untuk event ini telah penuh.',
                    ], 422);
                }

                return response()->json([
                    'success' => true,
                    'message' => "Pendaftaran diaktifkan kembali! Anda ditempatkan di {$reassigned['meja_label']} — Kursi {$reassigned['kursi_label']}.",
                    'data' => [
                        'pendaftaran_id' => $existing->id,
                        'event_id' => $event->id,
                        'nama_event' => $event->nama_event,
                        'player_id' => $player->id,
                        'nama_player' => $user->nama,
                        'status_pendaftaran' => $existing->status_pendaftaran,
                        'tanggal_daftar' => $existing->tanggal_daftar->format('Y-m-d H:i:s'),
                        'kode_booking' => $reassigned['kode_booking'],
                        'meja_id' => $reassigned['meja_id'],
                        'meja' => $reassigned['meja_label'],
                        'posisi_kursi' => $reassigned['posisi_kursi'],
                        'posisi_kursi_label' => $reassigned['kursi_label'],
                    ],
                ]);
            }

            return response()->json([
                'success' => false,
                'message' => 'Anda sudah terdaftar sebagai peserta pada event ini.',
            ], 422);
        }

        // 7. Simpan data pendaftaran baru + alokasikan kursi otomatis (Timur > Utara > Barat > Selatan)
        $result = DB::transaction(function () use ($event, $player, $request) {
            $seatInfo = $this->assignInstantEventSeat($event, $player);
            if (! $seatInfo) {
                return null;
            }

            $userNote = trim((string) $request->input('catatan', ''));
            $seatNote = "Auto-seat: {$seatInfo['meja_label']} - Kursi {$seatInfo['kursi_label']} (Booking #{$seatInfo['kode_booking']})";
            $finalNote = $userNote !== '' ? "{$userNote} | {$seatNote}" : $seatNote;

            $pendaftaran = EventPendaftaran::create([
                'event_id' => $event->id,
                'player_id' => $player->id,
                'tanggal_daftar' => now(),
                'status_pendaftaran' => 'terdaftar',
                'catatan' => $finalNote,
            ]);

            return ['pendaftaran' => $pendaftaran, 'seat' => $seatInfo];
        });

        if (! $result) {
            return response()->json([
                'success' => false,
                'message' => 'Kuota kursi meja untuk event ini telah penuh.',
            ], 422);
        }

        $pendaftaran = $result['pendaftaran'];
        $seatInfo = $result['seat'];

        return response()->json([
            'success' => true,
            'message' => "Pendaftaran berhasil! Anda ditempatkan otomatis di {$seatInfo['meja_label']} — Kursi {$seatInfo['kursi_label']}.",
            'data' => [
                'pendaftaran_id' => $pendaftaran->id,
                'event_id' => $event->id,
                'nama_event' => $event->nama_event,
                'player_id' => $player->id,
                'nama_player' => $user->nama,
                'status_pendaftaran' => $pendaftaran->status_pendaftaran,
                'tanggal_daftar' => $pendaftaran->tanggal_daftar->format('Y-m-d H:i:s'),
                'kode_booking' => $seatInfo['kode_booking'],
                'meja_id' => $seatInfo['meja_id'],
                'meja' => $seatInfo['meja_label'],
                'posisi_kursi' => $seatInfo['posisi_kursi'],
                'posisi_kursi_label' => $seatInfo['kursi_label'],
            ],
        ], 201);
    }

    /**
     * Batalkan pendaftaran event oleh player yang bersangkutan
     */
    public function batalDaftar(Request $request, $id): JsonResponse
    {
        $user = $request->user();

        if (! $user || ! $user->isPlayer()) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya pengguna Pemain yang dapat membatalkan pendaftaran.',
            ], 403);
        }

        $player = $user->player;
        if (! $player) {
            return response()->json([
                'success' => false,
                'message' => 'Profil pemain tidak ditemukan.',
            ], 404);
        }

        $pendaftaran = EventPendaftaran::where('event_id', $id)
            ->where('player_id', $player->id)
            ->first();

        if (! $pendaftaran || $pendaftaran->status_pendaftaran === 'batal') {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak memiliki pendaftaran aktif pada event ini.',
            ], 404);
        }

        $event = Event::find($id);

        DB::transaction(function () use ($pendaftaran, $event, $player) {
            $pendaftaran->update([
                'status_pendaftaran' => 'batal',
            ]);

            // Bebaskan juga kursi meja yang ditempati pemain pada jadwal event ini agar bisa diisi pemain lain
            if ($event && $event->tanggal_event) {
                $tanggalMain = $event->tanggal_event instanceof \DateTimeInterface
                    ? $event->tanggal_event->format('Y-m-d')
                    : substr((string) $event->tanggal_event, 0, 10);
                $mulaiStr = $event->waktu_mulai ? substr((string) $event->waktu_mulai, 0, 8) : '00:00:00';
                $selesaiStr = $event->waktu_selesai ? substr((string) $event->waktu_selesai, 0, 8) : '23:59:59';

                $bookingQuery = Pemesanan::where('player_id', $player->id)
                    ->whereDate('tanggal_main', $tanggalMain)
                    ->whereIn('status_pemesanan', ['pending', 'confirmed'])
                    ->bentrok($mulaiStr, $selesaiStr);

                if ($event->venue_id) {
                    $venueMejaIds = Meja::where('venue_id', $event->venue_id)->pluck('id')->toArray();
                    if (! empty($venueMejaIds)) {
                        $bookingQuery->whereIn('meja_id', $venueMejaIds);
                    }
                }

                $relatedBookings = $bookingQuery->with('pembayaran')->get();
                foreach ($relatedBookings as $bk) {
                    $bk->update(['status_pemesanan' => 'cancelled']);
                    if ($bk->pembayaran && $bk->pembayaran->status === 'pending') {
                        $bk->pembayaran->update(['status' => 'failed']);
                    }
                }
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Pendaftaran event berhasil dibatalkan dan kursi Anda telah dikosongkan kembali.',
        ]);
    }

    /**
     * Algoritma penempatan kursi otomatis saat pendaftaran instan tanpa memilih bangku:
     * - Mengecek meja berurutan dari Meja 1 s/d batas alokasi meja event pada venue terkait.
     * - Mengecek kursi berputar clockwise: Timur (ton) -> Utara (pei) -> Barat (sha) -> Selatan (nan).
     * - Jika kursi sudah diduduki pemain lain (manual maupun instan), skip ke kursi berikutnya yang kosong.
     */
    public function assignInstantEventSeat(Event $event, Player $player): ?array
    {
        $tanggalMain = $event->tanggal_event
            ? ($event->tanggal_event instanceof \DateTimeInterface
                ? $event->tanggal_event->format('Y-m-d')
                : substr((string) $event->tanggal_event, 0, 10))
            : now()->toDateString();

        $mulaiStr = $event->waktu_mulai ? substr((string) $event->waktu_mulai, 0, 8) : '13:00:00';
        $selesaiStr = $event->waktu_selesai ? substr((string) $event->waktu_selesai, 0, 8) : '17:00:00';
        if (strlen($mulaiStr) === 5) {
            $mulaiStr .= ':00';
        }
        if (strlen($selesaiStr) === 5) {
            $selesaiStr .= ':00';
        }

        try {
            $startCarbon = Carbon::parse($tanggalMain . ' ' . $mulaiStr);
            $endCarbon = Carbon::parse($tanggalMain . ' ' . $selesaiStr);
            $diffMinutes = $startCarbon->diffInMinutes($endCarbon, false);
            $durasiJam = $diffMinutes > 0 ? max(1, (int) ceil($diffMinutes / 60)) : 3;
        } catch (\Throwable $e) {
            $durasiJam = 3;
        }

        $allocatedTables = self::parseEventTableCount($event->kuota);
        $venueId = $event->venue_id ?: 1;

        $venueTables = Meja::where('venue_id', $venueId)
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        // Pastikan venue memiliki record meja fisik minimal sejumlah alokasi meja event
        if ($venueTables->isEmpty()) {
            for ($i = 1; $i <= $allocatedTables; $i++) {
                Meja::create([
                    'venue_id' => $venueId,
                    'nomor_meja' => 'Meja ' . $i,
                    'kapasitas' => 4,
                    'status' => 'tersedia',
                ]);
            }
            $venueTables = Meja::where('venue_id', $venueId)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();
        }

        $eventTables = $venueTables->take($allocatedTables)->values();
        if ($eventTables->isEmpty()) {
            return null;
        }

        $eventTableIds = $eventTables->pluck('id')->toArray();

        // 1. Cek apakah pemain ini sudah memiliki kursi aktif pada jadwal event ini (cegah duplikasi kursi)
        $existingSeatBooking = Pemesanan::whereIn('meja_id', $eventTableIds)
            ->where('player_id', $player->id)
            ->whereDate('tanggal_main', $tanggalMain)
            ->menempati()
            ->bentrok($mulaiStr, $selesaiStr)
            ->with(['meja', 'detailPemesanans'])
            ->first();

        if ($existingSeatBooking) {
            $tableIndex = $eventTables->search(fn ($m) => $m->id === $existingSeatBooking->meja_id);
            $mejaLabel = $tableIndex !== false ? ('Meja ' . ($tableIndex + 1)) : ($existingSeatBooking->meja?->nomor_meja ?? 'Meja 1');
            $seatCode = $existingSeatBooking->detailPemesanans->first()?->posisi_kursi ?? 'ton';

            return [
                'pemesanan_id' => $existingSeatBooking->id,
                'kode_booking' => $existingSeatBooking->kode_booking,
                'meja_id' => $existingSeatBooking->meja_id,
                'meja_label' => $mejaLabel,
                'posisi_kursi' => $seatCode,
                'kursi_label' => self::SEAT_LABELS[$seatCode] ?? strtoupper($seatCode),
            ];
        }

        // 2. Kumpulkan seluruh kursi yang sedang terisi pada meja-meja event ini
        $activeBookings = Pemesanan::whereIn('meja_id', $eventTableIds)
            ->whereDate('tanggal_main', $tanggalMain)
            ->menempati()
            ->bentrok($mulaiStr, $selesaiStr)
            ->with('detailPemesanans')
            ->lockForUpdate()
            ->get();

        $occupiedSeatsByTable = [];
        foreach ($activeBookings as $bk) {
            foreach ($bk->detailPemesanans as $det) {
                if (! empty($det->posisi_kursi)) {
                    $occupiedSeatsByTable[$bk->meja_id][strtolower(trim($det->posisi_kursi))] = true;
                }
            }
        }

        // 3. Cari kursi kosong pertama dengan urutan: Timur (ton) -> Utara (pei) -> Barat (sha) -> Selatan (nan)
        $chosenMeja = null;
        $chosenTableIndex = 0;
        $chosenSeat = null;

        foreach ($eventTables as $idx => $meja) {
            $occupiedOnTable = $occupiedSeatsByTable[$meja->id] ?? [];
            if (count($occupiedOnTable) >= (int) ($meja->kapasitas ?: 4)) {
                continue; // Meja ini penuh 4/4, lanjut ke meja berikutnya
            }

            foreach (self::AUTO_SEAT_ORDER as $seatCode) {
                if (empty($occupiedOnTable[$seatCode])) {
                    $chosenMeja = $meja;
                    $chosenTableIndex = $idx;
                    $chosenSeat = $seatCode;
                    break 2;
                }
            }
        }

        if (! $chosenMeja || ! $chosenSeat) {
            return null;
        }

        // 4. Buat record Pemesanan + DetailPemesanan + Pembayaran agar kursi langsung terisi di denah & Desk Wasit
        $digits = preg_replace('/\D/', '', (string) ($event->biaya ?? ''));
        $numericPrice = $digits !== '' ? (int) $digits : 150000;

        $pemesanan = Pemesanan::create([
            'player_id' => $player->id,
            'meja_id' => $chosenMeja->id,
            'event_id' => $event->id,
            'tanggal_pemesanan' => now()->toDateString(),
            'tanggal_main' => $tanggalMain,
            'waktu_mulai' => $mulaiStr,
            'waktu_selesai' => $selesaiStr,
            'jumlah_pemain' => 1,
            'jenis_pemesanan' => 'Competitive',
            'status_pemesanan' => 'confirmed',
            'durasi_jam' => $durasiJam,
        ]);
        $kodeBooking = sprintf('MJY-BOK-%05d', $pemesanan->id);
        $pemesanan->update(['kode_booking' => $kodeBooking]);

        DetailPemesanan::create([
            'pemesanan_id' => $pemesanan->id,
            'player_id' => $player->id,
            'status_kehadiran' => 'pending',
            'posisi_kursi' => $chosenSeat,
        ]);

        Pembayaran::create([
            'pemesanan_id' => $pemesanan->id,
            'tanggal_pembayaran' => null,
            'jumlah' => $numericPrice,
            'metode_pembayaran' => 'Bayar Nanti / Tunai di Kasir',
            'status' => 'pending',
            'order_id' => $kodeBooking . '-' . strtoupper(Str::random(5)),
            'expires_at' => Carbon::parse($tanggalMain . ' 23:59:59')->addDay(),
        ]);

        $mejaLabel = 'Meja ' . ($chosenTableIndex + 1);

        return [
            'pemesanan_id' => $pemesanan->id,
            'kode_booking' => $kodeBooking,
            'meja_id' => $chosenMeja->id,
            'meja_label' => $mejaLabel,
            'posisi_kursi' => $chosenSeat,
            'kursi_label' => self::SEAT_LABELS[$chosenSeat] ?? strtoupper($chosenSeat),
        ];
    }

    /**
     * Ambil daftar peserta pendaftar suatu event.
     * Khusus Administrator untuk privasi data pemain.
     */
    public function peserta(Request $request, $id): JsonResponse
    {
        $user = $request->user();

        if (! $user || ! $user->isAdmin()) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Daftar peserta hanya dapat diakses oleh Administrator.',
            ], 403);
        }

        $event = Event::find($id);
        if (! $event) {
            return response()->json([
                'success' => false,
                'message' => 'Event tidak ditemukan.',
            ], 404);
        }

        $peserta = EventPendaftaran::with(['player.user'])
            ->where('event_id', $id)
            ->orderBy('tanggal_daftar', 'desc')
            ->get()
            ->map(function ($p) {
                return [
                    'id' => $p->id,
                    'player_id' => $p->player_id,
                    'nama_peserta' => $p->player?->user?->nama ?? 'Pemain Mahjong',
                    'email' => $p->player?->user?->email ?? '-',
                    'no_telepon' => $p->player?->user?->no_telepon ?? '-',
                    'tanggal_daftar' => $p->tanggal_daftar ? $p->tanggal_daftar->format('Y-m-d H:i') : null,
                    'tanggal_daftar_formatted' => $p->tanggal_daftar ? $p->tanggal_daftar->translatedFormat('d M Y, H:i') : null,
                    'status_pendaftaran' => $p->status_pendaftaran,
                    'catatan' => $p->catatan,
                ];
            });

        return response()->json([
            'success' => true,
            'message' => "Daftar peserta event '{$event->nama_event}' berhasil dimuat.",
            'data' => [
                'event_id' => $event->id,
                'nama_event' => $event->nama_event,
                'total_peserta' => $peserta->where('status_pendaftaran', '!=', 'batal')->count(),
                'peserta' => $peserta,
            ],
        ]);
    }

    /**
     * Ambil riwayat pendaftaran event milik pengguna yang sedang login
     */
    public function myRegistrations(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user || ! $user->isPlayer()) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya pengguna Pemain yang memiliki riwayat pendaftaran event.',
            ], 403);
        }

        $player = $user->player;
        if (! $player) {
            return response()->json([
                'success' => true,
                'data' => [],
            ]);
        }

        $registrations = EventPendaftaran::with(['event.venue'])
            ->where('player_id', $player->id)
            ->orderBy('tanggal_daftar', 'desc')
            ->get()
            ->map(function ($p) use ($player) {
                return [
                    'pendaftaran_id' => $p->id,
                    'status_pendaftaran' => $p->status_pendaftaran,
                    'tanggal_daftar' => $p->tanggal_daftar ? $p->tanggal_daftar->format('Y-m-d H:i') : null,
                    'created_at' => $p->created_at ? $p->created_at->toISOString() : ($p->tanggal_daftar ? $p->tanggal_daftar->toISOString() : null),
                    'catatan' => $p->catatan,
                    'event' => $p->event ? $this->formatEvent($p->event, false, $player) : null,
                ];
            });

        return response()->json([
            'success' => true,
            'message' => 'Riwayat pendaftaran event berhasil dimuat.',
            'data' => $registrations,
        ]);
    }

    /**
     * Simpan event baru (Admin CRUD)
     */
    public function store(EventRequest $request): JsonResponse
    {
        $validated = $request->validated();

        // Handle foto upload jika diunggah via file
        if ($request->hasFile('foto')) {
            $path = $request->file('foto')->store('events', 'public');
            $validated['foto'] = '/storage/' . $path;
        } elseif (empty($validated['foto'])) {
            $validated['foto'] = '/assets/event_1.jpg';
        }

        // Handle input alokasi meja (1 meja = 4 kursi pemain Mahjong)
        if ($request->filled('jumlah_meja')) {
            $mejaCount = max(1, (int)$request->input('jumlah_meja'));
            if (!empty($validated['venue_id'])) {
                $venueAvailableTables = \App\Models\Meja::where('venue_id', $validated['venue_id'])->count();
                if ($venueAvailableTables > 0 && $mejaCount > $venueAvailableTables) {
                    return response()->json([
                        'success' => false,
                        'message' => "Alokasi meja event ({$mejaCount} meja) melebihi kapasitas meja yang tersedia pada venue ini ({$venueAvailableTables} meja).",
                        'errors' => ['jumlah_meja' => ["Maksimal {$venueAvailableTables} meja tersedia di venue terpilih."]],
                    ], 422);
                }
            }
            $seatsCount = $mejaCount * 4;
            $validated['kuota'] = "{$seatsCount} Kursi ({$mejaCount} Meja)";
        } elseif (empty($validated['kuota'])) {
            $validated['kuota'] = '4 Kursi (1 Meja)';
        }
        if (empty($validated['biaya'])) {
            $validated['biaya'] = 'Rp 150.000 /kursi';
        }

        // Normalisasi jenis_event (Event vs Non-Event)
        if (empty($validated['jenis_event'])) {
            $validated['jenis_event'] = 'Event';
        } else {
            $validated['jenis_event'] = strcasecmp($validated['jenis_event'], 'Non-Event') === 0 ? 'Non-Event' : 'Event';
        }

        $event = Event::create($validated);
        $event->load('venue');

        // Sinkronkan ke SesiBermain sesuai status event terbaru
        if (in_array(strtolower($event->status), ['active', 'aktif', 'open']) && $event->tanggal_event) {
            $dateStr = $event->tanggal_event instanceof \DateTimeInterface 
                ? $event->tanggal_event->format('Y-m-d') 
                : substr((string)$event->tanggal_event, 0, 10);
            $waktuSelesai = $event->waktu_selesai ? substr((string)$event->waktu_selesai, 0, 8) : '23:59:00';
            $waktuMulai = $event->waktu_mulai ? substr((string)$event->waktu_mulai, 0, 8) : '00:00:00';

            $status = 'pending';
            try {
                $start = Carbon::parse($dateStr . ' ' . $waktuMulai);
                if (now()->greaterThanOrEqualTo($start)) {
                    $status = 'ongoing';
                }
            } catch (\Throwable $e) {}

            SesiBermain::updateOrCreate(
                ['event_id' => $event->id],
                [
                    'nama_sesi' => 'Event: ' . $event->nama_event,
                    'tanggal_permainan' => $dateStr,
                    'waktu_mulai' => $waktuMulai,
                    'waktu_selesai' => $waktuSelesai,
                    'status' => $status,
                ]
            );
        } else {
            // Jika event dibatalkan/selesai/draft, tutup sesi terkait agar tidak muncul di desk wasit
            SesiBermain::where('event_id', $event->id)
                ->whereIn('status', ['pending', 'ongoing'])
                ->update(['status' => 'closed']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Event baru berhasil ditambahkan ke jadwal MahjongYuks.',
            'data' => $this->formatEvent($event, true),
        ], 201);
    }

    /**
     * Perbarui data event yang ada (Admin CRUD)
     */
    public function update(EventRequest $request, $id): JsonResponse
    {
        $event = Event::find($id);

        if (! $event) {
            return response()->json([
                'success' => false,
                'message' => 'Event tidak ditemukan.',
            ], 404);
        }

        $validated = $request->validated();

        // Handle foto upload jika ada file baru diunggah
        if ($request->hasFile('foto')) {
            // Hapus file lama jika disimpan di storage public
            if ($event->foto && str_starts_with($event->foto, '/storage/')) {
                $oldPath = str_replace('/storage/', '', $event->foto);
                Storage::disk('public')->delete($oldPath);
            }
            $path = $request->file('foto')->store('events', 'public');
            $validated['foto'] = '/storage/' . $path;
        } elseif (empty($validated['foto'])) {
            // Pertahankan foto yang sudah ada
            unset($validated['foto']);
        }

        // Normalisasi jenis_event jika ada dalam request
        if (isset($validated['jenis_event'])) {
            $validated['jenis_event'] = strcasecmp($validated['jenis_event'], 'Non-Event') === 0 ? 'Non-Event' : 'Event';
        }

        // Handle update alokasi meja (1 meja = 4 kursi pemain Mahjong)
        if ($request->filled('jumlah_meja')) {
            $mejaCount = max(1, (int)$request->input('jumlah_meja'));
            $targetVenueId = $validated['venue_id'] ?? $event->venue_id;
            if (!empty($targetVenueId)) {
                $venueAvailableTables = \App\Models\Meja::where('venue_id', $targetVenueId)->count();
                if ($venueAvailableTables > 0 && $mejaCount > $venueAvailableTables) {
                    return response()->json([
                        'success' => false,
                        'message' => "Alokasi meja event ({$mejaCount} meja) melebihi kapasitas meja yang tersedia pada venue ini ({$venueAvailableTables} meja).",
                        'errors' => ['jumlah_meja' => ["Maksimal {$venueAvailableTables} meja tersedia di venue terpilih."]],
                    ], 422);
                }
            }
            $seatsCount = $mejaCount * 4;
            $validated['kuota'] = "{$seatsCount} Kursi ({$mejaCount} Meja)";
        }

        $event->update($validated);
        $event->load('venue');

        // Sinkronkan ke SesiBermain sesuai status event terbaru
        if (in_array(strtolower($event->status), ['active', 'aktif', 'open']) && $event->tanggal_event) {
            $dateStr = $event->tanggal_event instanceof \DateTimeInterface 
                ? $event->tanggal_event->format('Y-m-d') 
                : substr((string)$event->tanggal_event, 0, 10);
            $waktuSelesai = $event->waktu_selesai ? substr((string)$event->waktu_selesai, 0, 8) : '23:59:00';
            $waktuMulai = $event->waktu_mulai ? substr((string)$event->waktu_mulai, 0, 8) : '00:00:00';

            $status = 'pending';
            try {
                $start = Carbon::parse($dateStr . ' ' . $waktuMulai);
                if (now()->greaterThanOrEqualTo($start)) {
                    $status = 'ongoing';
                }
            } catch (\Throwable $e) {}

            SesiBermain::updateOrCreate(
                ['event_id' => $event->id],
                [
                    'nama_sesi' => 'Event: ' . $event->nama_event,
                    'tanggal_permainan' => $dateStr,
                    'waktu_mulai' => $waktuMulai,
                    'waktu_selesai' => $waktuSelesai,
                    'status' => $status,
                ]
            );
        } else {
            // Jika event dibatalkan/selesai/draft, tutup sesi terkait agar tidak muncul di desk wasit
            SesiBermain::where('event_id', $event->id)
                ->whereIn('status', ['pending', 'ongoing'])
                ->update(['status' => 'closed']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Data event berhasil diperbarui.',
            'data' => $this->formatEvent($event, true),
        ]);
    }

    /**
     * Hapus event (Admin CRUD)
     */
    public function destroy($id): JsonResponse
    {
        $event = Event::find($id);

        if (! $event) {
            return response()->json([
                'success' => false,
                'message' => 'Event tidak ditemukan.',
            ], 404);
        }

        $namaEvent = $event->nama_event;

        DB::transaction(function () use ($event) {
            // 1. Bersihkan seluruh sesi bermain terkait event ini beserta data anak-anaknya
            $sesiList = SesiBermain::where('event_id', $event->id)->get();
            foreach ($sesiList as $sesi) {
                $tableIds = GameTable::where('sesi_id', $sesi->id)->pluck('id')->toArray();
                if (!empty($tableIds)) {
                    $winRecordIds = WinRecord::whereIn('game_table_id', $tableIds)->pluck('id')->toArray();
                    if (!empty($winRecordIds)) {
                        ScoreRevision::whereIn('win_record_id', $winRecordIds)->delete();
                        WinRecord::whereIn('id', $winRecordIds)->delete();
                    }
                    GameRound::whereIn('game_table_id', $tableIds)->delete();
                    TablePlayer::whereIn('game_table_id', $tableIds)->delete();
                    GameTable::where('sesi_id', $sesi->id)->delete();
                }

                // Bersihkan record kemenangan & skor pemain sesi jika ada
                $remainingWinIds = WinRecord::where('sesi_id', $sesi->id)->pluck('id')->toArray();
                if (!empty($remainingWinIds)) {
                    ScoreRevision::whereIn('win_record_id', $remainingWinIds)->delete();
                    WinRecord::whereIn('id', $remainingWinIds)->delete();
                }
                SkorPemain::where('sesi_id', $sesi->id)->delete();

                $sesi->delete();
            }

            // Bersihkan sesi orphan yang mungkin menyimpan nama event ini
            $orphanSessions = SesiBermain::where('nama_sesi', 'LIKE', 'Event: ' . $event->nama_event . '%')->get();
            foreach ($orphanSessions as $os) {
                $tableIds = GameTable::where('sesi_id', $os->id)->pluck('id')->toArray();
                if (!empty($tableIds)) {
                    $winRecordIds = WinRecord::whereIn('game_table_id', $tableIds)->pluck('id')->toArray();
                    if (!empty($winRecordIds)) {
                        ScoreRevision::whereIn('win_record_id', $winRecordIds)->delete();
                        WinRecord::whereIn('id', $winRecordIds)->delete();
                    }
                    GameRound::whereIn('game_table_id', $tableIds)->delete();
                    TablePlayer::whereIn('game_table_id', $tableIds)->delete();
                    GameTable::where('sesi_id', $os->id)->delete();
                }
                $os->delete();
            }

            // 2. Hapus pendaftaran event
            EventPendaftaran::where('event_id', $event->id)->delete();

            // 3. Hapus file foto dari storage jika tersimpan secara lokal
            if ($event->foto && str_starts_with($event->foto, '/storage/')) {
                $oldPath = str_replace('/storage/', '', $event->foto);
                Storage::disk('public')->delete($oldPath);
            }

            // 4. Hapus record event itu sendiri
            $event->delete();
        });

        return response()->json([
            'success' => true,
            'message' => "Event '{$namaEvent}' berhasil dihapus dari sistem.",
        ]);
    }

    /**
     * Parse kapasitas kursi maksimal berdasarkan kuota/meja
     * 1 meja = 4 kursi pemain Mahjong
     */
    private function parseEventCapacity(?string $kuota): int
    {
        return self::parseEventSeatsCapacity($kuota);
    }

    public static function parseEventSeatsCapacity(?string $kuota): int
    {
        $kuotaStr = (string)($kuota ?? '');
        if (preg_match('/(\d+)\s*(?:kursi|seat|orang|player|peserta)/i', $kuotaStr, $seatMatches)) {
            return max(4, (int)$seatMatches[1]);
        }
        if (preg_match('/(\d+)\s*(?:meja|table)/i', $kuotaStr, $mejaMatches)) {
            return max(4, (int)$mejaMatches[1] * 4);
        }
        if (is_numeric(trim($kuotaStr))) {
            $val = (int)trim($kuotaStr);
            return ($val <= 10) ? max(4, $val * 4) : max(4, $val);
        }
        if (preg_match('/(\d+)/', $kuotaStr, $matches)) {
            return max(4, (int)$matches[1]);
        }
        return 16;
    }

    public static function parseEventTableCount(?string $kuota): int
    {
        $kuotaStr = (string)($kuota ?? '');
        if (preg_match('/(\d+)\s*(?:meja|table)/i', $kuotaStr, $mejaMatches)) {
            return max(1, (int)$mejaMatches[1]);
        }
        return max(1, (int)ceil(self::parseEventSeatsCapacity($kuotaStr) / 4));
    }

    /**
     * Helper pemformat data event
     */
    private function formatEvent(Event $event, bool $isDetail = false, ?Player $currentPlayer = null): array
    {
        // Penentuan venue secara dinamis berdasarkan relasi database
        $venueObj = $event->venue;
        if (! $venueObj && $event->venue_id) {
            $venueObj = Venue::find($event->venue_id);
        }

        if (! $venueObj) {
            $desc = ($event->deskripsi ?? '') . ' ' . ($event->nama_event ?? '');
            if (stripos($desc, 'PIK') !== false) {
                $venueObj = Venue::where('nama_venue', 'like', '%PIK%')->first();
            } elseif (stripos($desc, 'Game House') !== false) {
                $venueObj = Venue::where('nama_venue', 'like', '%Game House%')->first();
            } elseif (stripos($desc, 'Sedayu') !== false) {
                $venueObj = Venue::where('nama_venue', 'like', '%Sedayu%')->first();
            } else {
                $venueObj = Venue::where('nama_venue', 'like', '%Senopati%')->first();
            }
            if (! $venueObj) {
                $venueObj = Venue::orderBy('id', 'asc')->first();
            }
        }

        $venueName = $venueObj ? $venueObj->nama_venue : 'Mahjong Lounge Senopati';
        $venueId = $venueObj ? $venueObj->id : ($event->venue_id ?: 1);
        $venueAlamat = $venueObj ? $venueObj->alamat : null;

        // Penentuan foto
        $image = $event->foto;
        if (empty($image)) {
            $imageMap = [
                1 => '/assets/event_1.jpg',
                2 => '/assets/event_2.jpg',
                3 => '/assets/event_3.jpg',
            ];
            $image = $imageMap[$event->id] ?? '/landing/event-clash.jpg';
        }

        // Kategori & Badge
        $category = 'Event';
        $badgeClass = 'db-event-badge-dark';
        if (stripos($event->nama_event, 'Casual') !== false || stripos($event->nama_event, 'Dimsum') !== false) {
            $category = 'Sesi Santai';
            $badgeClass = 'db-event-badge-mint';
        } elseif (stripos($event->nama_event, 'Bootcamp') !== false || stripos($event->nama_event, 'Workshop') !== false) {
            $category = 'Workshop & Taktik';
            $badgeClass = 'db-event-badge-gold';
        }

        $biaya = $event->biaya;
        if (empty($biaya)) {
            $biaya = (stripos($event->nama_event, 'Casual') !== false || stripos($event->nama_event, 'Dimsum') !== false) 
                ? 'Rp 95.000 /kursi' 
                : 'Rp 150.000 /kursi';
        }

        // Hitung kuota dinamis & sisa kursi (1 meja = 4 kursi pemain Mahjong)
        $maxCapacity = $this->parseEventCapacity($event->kuota);
        $totalTables = max(1, (int)ceil($maxCapacity / 4));

        $pendaftaransCount = $event->relationLoaded('pendaftarans')
            ? $event->pendaftarans->where('status_pendaftaran', '!=', 'batal')->count()
            : $event->pendaftarans()->where('status_pendaftaran', '!=', 'batal')->count();

        $sisaSeats = max(0, $maxCapacity - $pendaftaransCount);
        $kuotaLabel = $sisaSeats > 0 
            ? "{$totalTables} Meja (Sisa {$sisaSeats} Kursi)"
            : "Kuota Penuh ({$totalTables} Meja / {$maxCapacity} Kursi)";

        // Cek status pendaftaran player login
        $isRegistered = false;
        $myRegistrationStatus = null;
        if ($currentPlayer) {
            $reg = $event->relationLoaded('pendaftarans')
                ? $event->pendaftarans->firstWhere('player_id', $currentPlayer->id)
                : $event->pendaftarans()->where('player_id', $currentPlayer->id)->first();

            if ($reg && $reg->status_pendaftaran !== 'batal') {
                $isRegistered = true;
                $myRegistrationStatus = $reg->status_pendaftaran;
            }
        }

        return [
            'id' => $event->id,
            'nama_event' => str_ireplace(['Grand Riichi', 'Riichi Masters', 'Riichi'], ['Hong Kong Open', 'Hong Kong Masters', 'Hong Kong Style'], $event->nama_event),
            'jenis_event' => $event->jenis_event ?? 'Event',
            'deskripsi' => str_ireplace(['Riichi', 'Hanchan', 'Uma/Oka'], ['Hong Kong Mahjong', 'Ronde Putaran', 'Poin Fan'], $event->deskripsi),
            'tanggal_event' => $event->tanggal_event ? $event->tanggal_event->format('Y-m-d') : null,
            'tanggal_formatted' => $event->tanggal_event ? $event->tanggal_event->translatedFormat('l, d F Y') : null,
            'waktu_mulai' => substr($event->waktu_mulai ?? '', 0, 5),
            'waktu_selesai' => substr($event->waktu_selesai ?? '', 0, 5),
            'waktu_formatted' => substr($event->waktu_mulai ?? '', 0, 5) . ' - ' . substr($event->waktu_selesai ?? '', 0, 5) . ' WIB',
            'status' => $event->status,
            'status_label' => ucfirst($event->status),
            'venue' => $venueName,
            'venue_id' => $venueId,
            'venue_alamat' => $venueAlamat,
            'biaya' => $biaya,
            'kuota' => $kuotaLabel,
            'max_kuota' => $maxCapacity,
            'sisa_kuota' => $sisaSeats,
            'jumlah_meja' => $totalTables,
            'pendaftarans_count' => $pendaftaransCount,
            'is_registered' => $isRegistered,
            'registration_status' => $myRegistrationStatus,
            'kategori' => $category,
            'badge_class' => $badgeClass,
            'foto' => $image,
            'standar_aturan' => 'Hong Kong Mahjong Old Style (HKOS)',
            'kapasitas_meja' => "{$totalTables} Meja (" . ($totalTables * 4) . " Kursi Pemain)",
        ];
    }
}
