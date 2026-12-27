<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Event;
use App\Models\Meja;
use App\Models\Pemesanan;
use App\Models\Venue;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MejaController extends Controller
{
    /**
     * Ambil daftar meja, opsional difilter berdasarkan venue_id.
     * Mengembalikan daftar kursi terisi (occupied_seats) beserta detail pemain nyata,
     * serta menerapkan regulasi pemenuhan meja MahjongYuks (meja kosong dikunci
     * jika ada meja yang sedang terisi sebagian).
     */
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'venue_id' => 'nullable',
            'event_id' => 'nullable|integer',
            'tanggal_main' => 'nullable|date',
            'waktu_mulai' => 'nullable|date_format:H:i',
            'durasi_jam' => 'nullable|integer|min:1|max:24',
            'status' => 'nullable|string',
        ]);

        $targetEvent = null;
        $allocatedEventTables = null;
        $effectiveVenueId = $request->input('venue_id');

        if ($request->filled('event_id')) {
            $targetEvent = Event::find($request->input('event_id'));
            if ($targetEvent) {
                if ($targetEvent->venue_id) {
                    $effectiveVenueId = $targetEvent->venue_id;
                }
                $allocatedEventTables = EventController::parseEventTableCount($targetEvent->kuota);
            }
        }

        $query = Meja::with('venue');

        if (!empty($effectiveVenueId)) {
            $query->where('venue_id', $effectiveVenueId);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        $mejas = $query->orderBy('id')->get();

        // Jika venue valid tetapi belum memiliki record meja sama sekali di database, sediakan meja awal otomatis
        if ($mejas->isEmpty() && !empty($effectiveVenueId)) {
            $venueModel = Venue::find($effectiveVenueId);
            if ($venueModel) {
                $seedCount = max(1, $allocatedEventTables ?? 4);
                for ($i = 1; $i <= $seedCount; $i++) {
                    Meja::create([
                        'venue_id' => $venueModel->id,
                        'nomor_meja' => 'Meja ' . $i,
                        'kapasitas' => 4,
                        'status' => 'tersedia',
                    ]);
                }
                $mejas = Meja::with('venue')
                    ->where('venue_id', $venueModel->id)
                    ->orderBy('id')
                    ->get();
            }
        }

        // Batasi jumlah meja yang ditampilkan sesuai alokasi meja pada Event (dan tidak melebihi meja yang tersedia di venue)
        if ($allocatedEventTables !== null && $allocatedEventTables > 0) {
            $mejas = $mejas->take($allocatedEventTables)->values();
        }

        // Kursi dan data pemain yang terisi untuk jadwal yang dipilih
        $terisi = [];
        $seatDetails = [];

        if ($request->filled('tanggal_main') && $request->filled('waktu_mulai')) {
            $mulai = Carbon::createFromFormat('H:i', $request->input('waktu_mulai'));
            $selesai = $mulai->copy()->addHours((int) $request->input('durasi_jam', 4));
            $akhir = $selesai->isSameDay($mulai) ? $selesai->format('H:i:s') : '23:59:59';
            $eventId = $request->filled('event_id') ? (int) $request->input('event_id') : null;

            $pemesanans = Pemesanan::whereIn('meja_id', $mejas->pluck('id'))
                ->whereDate('tanggal_main', $request->input('tanggal_main'))
                ->untukEvent($eventId)
                ->menempati()
                ->bentrok($mulai->format('H:i:s'), $akhir)
                ->with(['detailPemesanans.player.user', 'player.user'])
                ->get();

            foreach ($pemesanans as $pm) {
                foreach ($pm->detailPemesanans as $detail) {
                    $pos = $detail->posisi_kursi;
                    if ($pos) {
                        $occupantName = $detail->player?->user?->nama ?? $pm->player?->user?->nama ?? 'Pemain';
                        $terisi[$pm->meja_id][] = $pos;
                        $seatDetails[$pm->meja_id][$pos] = [
                            'occupant' => $occupantName,
                            'player_id' => $detail->player_id,
                            'user_id' => $detail->player?->user_id ?? $pm->player?->user_id,
                            'status_kehadiran' => $detail->status_kehadiran,
                        ];
                    }
                }
            }
        }

        // Hitung okupansi per meja dan meja yang sedang terisi sebagian (1-3 pemain)
        $tableOccupancy = [];
        $partiallyFilledTables = [];
        foreach ($mejas as $m) {
            $occCount = count(array_unique($terisi[$m->id] ?? []));
            $tableOccupancy[$m->id] = $occCount;
            if ($occCount > 0 && $occCount < ($m->kapasitas ?: 4)) {
                $partiallyFilledTables[] = $m->id;
            }
        }
        $partialCount = count($partiallyFilledTables);

        // Cari meja kosong pertama & pemetaan meja sebelumnya
        $firstEmptyTableId = null;
        $prevTableId = null;
        $prevTableMap = [];
        foreach ($mejas as $m) {
            $prevTableMap[$m->id] = $prevTableId;
            $prevTableId = $m->id;

            $occCount = $tableOccupancy[$m->id];
            if ($occCount === 0 && $firstEmptyTableId === null) {
                $firstEmptyTableId = $m->id;
            }
        }

        $formatted = $mejas->values()->map(function ($m, $idx) use ($terisi, $seatDetails, $tableOccupancy, $partialCount, $firstEmptyTableId, $prevTableMap, $effectiveVenueId) {
            $occupied = array_values(array_unique($terisi[$m->id] ?? []));
            $occCount = count($occupied);
            $kapasitas = (int) ($m->kapasitas ?: 4);
            $seatsMap = $seatDetails[$m->id] ?? [];

            $isFull = $occCount >= $kapasitas;
            $isPartial = $occCount > 0 && $occCount < $kapasitas;
            $isEmpty = $occCount === 0;

            // Logika Penguncian Meja Berdasarkan Regulasi MahjongYuks:
            // 1. Meja penuh (4/4) dikunci karena kuota habis.
            // 2. Meja terisi sebagian (1-3 pemain) SELALU TERBUKA untuk pemain baru bergabung.
            // 3. Meja kosong:
            //    - Meja kosong selain meja kosong pertama: selalu dikunci.
            //    - Meja kosong pertama:
            //      * Jika ini meja paling awal: terbuka.
            //      * Jika ada meja sebelumnya: boleh dibuka HANYA jika meja sebelumnya sudah terisi setidaknya 2–3 pemain.
            //      * Kondisi tambahan: tidak boleh ada lebih dari 1 meja yang belum penuh saat membuka meja baru.
            $isLocked = false;
            $lockReason = null;

            if ($isFull) {
                $isLocked = true;
                $lockReason = 'Meja telah penuh (4/4 pemain). Silakan pilih meja lain.';
            } elseif ($isEmpty) {
                if ($firstEmptyTableId && $m->id !== $firstEmptyTableId) {
                    $isLocked = true;
                    $lockReason = 'Terkunci: Silakan pilih meja nomor awal yang tersedia terlebih dahulu.';
                } else {
                    $prevId = $prevTableMap[$m->id] ?? null;
                    $prevOcc = $prevId ? ($tableOccupancy[$prevId] ?? 0) : null;

                    if ($prevId !== null && $prevOcc < 2) {
                        $isLocked = true;
                        $lockReason = 'Terkunci: Meja sebelumnya harus terisi minimal 2–3 pemain terlebih dahulu sebelum meja ini dapat dibuka.';
                    } elseif ($partialCount > 1) {
                        $isLocked = true;
                        $lockReason = 'Terkunci: Regulasi MahjongYuks tidak mengizinkan lebih dari 1 meja yang belum penuh saat membuka meja baru.';
                    }
                }
            }

            // Tentukan status tampilan
            $statusLabel = 'Tersedia';
            if ($isFull) {
                $statusLabel = 'Penuh (4/4)';
            } elseif ($isPartial) {
                $sisa = $kapasitas - $occCount;
                $statusLabel = "Sisa {$sisa} Kursi (Prioritas Penuhkan)";
            } elseif ($isLocked) {
                $statusLabel = 'Terkunci (Regulasi Meja)';
            }

            return [
                'id' => $m->id,
                'venue_id' => $m->venue_id,
                'venue_nama' => $m->venue?->nama_venue,
                'nomor_meja' => !empty($effectiveVenueId)
                    ? ('Meja ' . ($idx + 1))
                    : VenueController::formatMejaDisplayName($m->nomor_meja, $idx + 1),
                'kapasitas' => $kapasitas,
                'status' => $m->status,
                'occupied_seats' => $occupied,
                'occupied_count' => $occCount,
                'seat_details' => $seatsMap,
                'is_full' => $isFull,
                'is_partial' => $isPartial,
                'is_empty' => $isEmpty,
                'is_locked' => $isLocked,
                'lock_reason' => $lockReason,
                'status_label' => $statusLabel,
            ];
        });

        return response()->json([
            'success' => true,
            'message' => 'Data meja berhasil diambil',
            'data' => $formatted,
            'meta' => [
                'has_partially_filled' => $partialCount > 0,
                'partially_filled_table_ids' => $partiallyFilledTables,
            ],
        ]);
    }

    /**
     * Detail meja beserta status ketersediaan kursi.
     */
    public function show(int $id): JsonResponse
    {
        $meja = Meja::with(['venue', 'pemesanans' => function ($q) {
            $q->where('tanggal_main', '>=', now()->toDateString())
              ->whereIn('status_pemesanan', ['pending', 'confirmed'])
              ->with('detailPemesanans.player.user');
        }])->find($id);

        if (!$meja) {
            return response()->json([
                'success' => false,
                'message' => 'Meja tidak ditemukan',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'message' => 'Detail meja berhasil diambil',
            'data' => $meja,
        ]);
    }
}