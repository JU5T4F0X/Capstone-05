<?php

namespace App\Services;

use App\Models\Meja;
use App\Models\Pembayaran;
use App\Models\Pemesanan;
use Illuminate\Support\Facades\DB;

class BookingService
{
    public const TARIF_PER_JAM = [
        'Casual' => 25000,
        'Competitive' => 30000,
    ];
    public const BIAYA_LAYANAN = 5000;

    /**
     * Hitung rincian biaya pemesanan meja permainan.
     */
    public function hitungHarga(string $jenis, int $durasi, ?int $totalKhusus = null): array
    {
        if ($totalKhusus !== null && $totalKhusus > 0) {
            return [
                'durasi_jam' => $durasi,
                'tarif_per_jam' => (int) round($totalKhusus / max(1, $durasi)),
                'biaya_sewa' => $totalKhusus,
                'biaya_layanan' => 0,
                'total' => $totalKhusus,
            ];
        }

        $tarif = self::TARIF_PER_JAM[$jenis] ?? self::TARIF_PER_JAM['Casual'];
        $sewa = $tarif * $durasi;

        return [
            'durasi_jam' => $durasi,
            'tarif_per_jam' => $tarif,
            'biaya_sewa' => $sewa,
            'biaya_layanan' => self::BIAYA_LAYANAN,
            'total' => $sewa + self::BIAYA_LAYANAN,
        ];
    }

    /**
     * Cek regulasi alokasi meja MahjongYuks:
     * - Meja yang sedang terisi sebagian harus diprioritaskan sebelum membuka meja baru.
     * - Jika semua meja kosong, wajib mulai dari meja nomor terendah.
     */
    public function cekRegulasiMeja(Meja $meja, string $tanggalMain, string $mulaiStr, string $selesaiStr, ?int $eventId = null): ?string
    {
        $currentMejaOccupied = Pemesanan::where('meja_id', $meja->id)
            ->whereDate('tanggal_main', $tanggalMain)
            ->untukEvent($eventId)
            ->menempati()
            ->bentrok($mulaiStr, $selesaiStr)
            ->count();

        // Jika meja yang dipilih kosong, cek apakah regulasi mengizinkan membuka meja ini
        if ($currentMejaOccupied === 0) {
            $venueTables = Meja::where('venue_id', $meja->venue_id)->orderBy('id')->get();

            // Hitung okupansi per meja dan meja yang sedang terisi sebagian
            $tableOccupancy = [];
            $partialTables = [];
            foreach ($venueTables as $vTable) {
                $cnt = Pemesanan::where('meja_id', $vTable->id)
                    ->whereDate('tanggal_main', $tanggalMain)
                    ->untukEvent($eventId)
                    ->menempati()
                    ->bentrok($mulaiStr, $selesaiStr)
                    ->count();
                $tableOccupancy[$vTable->id] = $cnt;
                if ($cnt > 0 && $cnt < ($vTable->kapasitas ?: 4)) {
                    $partialTables[] = $vTable->id;
                }
            }

            // Cari meja kosong pertama & pemetaan meja sebelumnya
            $firstEmptyTableId = null;
            $prevTableId = null;
            $prevTableMap = [];
            foreach ($venueTables as $vTable) {
                $prevTableMap[$vTable->id] = $prevTableId;
                $prevTableId = $vTable->id;

                if ($tableOccupancy[$vTable->id] === 0 && $firstEmptyTableId === null) {
                    $firstEmptyTableId = $vTable->id;
                }
            }

            if ($firstEmptyTableId && $meja->id !== $firstEmptyTableId) {
                return 'Sesuai regulasi MahjongYuks, silakan pilih meja nomor awal yang tersedia terlebih dahulu sebelum membuka meja lainnya.';
            }

            $prevId = $prevTableMap[$meja->id] ?? null;
            $prevOcc = $prevId ? ($tableOccupancy[$prevId] ?? 0) : null;
            if ($prevId !== null && $prevOcc < 2) {
                return 'Sesuai regulasi MahjongYuks, meja sebelumnya harus terisi minimal 2–3 pemain terlebih dahulu sebelum membuka meja baru.';
            }

            if (count($partialTables) > 1) {
                return 'Sesuai regulasi MahjongYuks, tidak boleh ada lebih dari 1 meja yang belum penuh saat membuka meja baru.';
            }
        }

        return null;
    }

    /**
     * Format payload e-tiket reservasi.
     */
    public function formatTiket(Pemesanan $p, ?Pembayaran $b): array
    {
        $u = $p->player?->user;

        return [
            'kode_booking' => $p->kode_booking,
            'meja' => $p->meja?->nomor_meja,
            'meja_detail' => $p->meja,
            'kursi' => $p->detailPemesanans->first()?->posisi_kursi,
            'nama_pemain' => $u?->name ?? $u?->nama,
            'jenis_pemesanan' => $p->jenis_pemesanan,
            'durasi_jam' => $p->durasi_jam,
            'tanggal_main' => $p->tanggal_main?->toDateString(),
            'waktu_mulai' => $p->waktu_mulai,
            'waktu_selesai' => $p->waktu_selesai,
            'total_bayar' => (int) ($b?->jumlah ?? 0),
        ];
    }
}

