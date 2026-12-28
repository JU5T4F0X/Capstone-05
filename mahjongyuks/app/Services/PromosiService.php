<?php

namespace App\Services;

use App\Models\Promosi;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class PromosiService
{
    /**
     * Daftar data awal 3 poster promosi resmi kolaborasi MahjongYuks.
     */
    public static function defaultPromotions(): array
    {
        return [
            [
                'judul' => 'Toast & Tiles: East Jakarta Mahjong Session',
                'mitra' => 'Ya Kun Kaya Toast x The Amboja',
                'kategori' => 'Kolaborasi F&B',
                'deskripsi' => 'Sesi komunitas Hong Kong Mahjong perdana di Jakarta Timur bersama Ya Kun Kaya Toast di The Amboja. Terbuka untuk seluruh tingkat kemahiran dengan suasana santai dan pendampingan komunitas.',
                'benefit_voucher' => '2 Jam Bermain + Voucher F&B Rp 50.000',
                'harga_promo' => 'Rp 125.000 / Pax',
                'jadwal_promo' => 'Kamis, 12 Nov | Sesi 1: 14.00 - 16.00 | Sesi 2: 16.00 - 18.00 WIB',
                'lokasi' => 'The Amboja, Lantai Ground, Jl. Raya Mabes Hankam, Cipayung, Jakarta Timur',
                'kontak_rsvp' => '0819-9615-4635',
                'cta_label' => 'Lihat Event & Jadwal',
                'cta_url' => '/events',
                'poster' => '/assets/promosi/promo_toast_and_tiles.jpg',
                'urutan' => 1,
                'is_active' => true,
            ],
            [
                'judul' => 'Mahjong Afternoon at Aprez Locale',
                'mitra' => 'Aprez Locale Citadines Sudirman',
                'kategori' => 'Social Play & F&B',
                'deskripsi' => 'Nikmati sesi sore bermain Hong Kong Mahjong di Aprez Locale Citadines Sudirman. Setiap peserta mendapatkan voucher konsumsi untuk dinikmati langsung selama permainan berlangsung.',
                'benefit_voucher' => 'Termasuk Voucher F&B Aprez Locale Rp 50.000',
                'harga_promo' => 'Rp 150.000 / Pax',
                'jadwal_promo' => 'Minggu, 13 Des 2026 | 14.00 - 16.00 WIB',
                'lokasi' => 'Aprez Locale, Citadines Sudirman Jakarta',
                'kontak_rsvp' => '+62 819-9615-4635',
                'cta_label' => 'Reservasi Meja',
                'cta_url' => '/pemesanan',
                'poster' => '/assets/promosi/promo_mahjong_afternoon.jpg',
                'urutan' => 2,
                'is_active' => true,
            ],
            [
                'judul' => 'Mahjong Social Play Session',
                'mitra' => 'Citadines Cafe Gatot Subroto Jakarta',
                'kategori' => 'Paket Bundling',
                'deskripsi' => 'Program bermain sosial kolaborasi MahjongYuks dengan Citadines Cafe. Tersedia tarif hemat Bring a Friend untuk pendaftaran berpasangan maupun paket Solo Player.',
                'benefit_voucher' => 'Bring a Friend Rp 125K/org (Solo Rp 150K) + Voucher F&B Rp 50.000',
                'harga_promo' => 'Mulai Rp 125.000 / Pax',
                'jadwal_promo' => 'Sabtu, 14 Nov 2026 | 14.00 - 16.00 WIB',
                'lokasi' => 'Citadines Cafe, Citadines Gatot Subroto Jakarta',
                'kontak_rsvp' => '+62 819-9615-4635',
                'cta_label' => 'Pesan Kursi Sekarang',
                'cta_url' => '/pemesanan',
                'poster' => '/assets/promosi/promo_citadines_social.jpg',
                'urutan' => 3,
                'is_active' => true,
            ],
        ];
    }

    /**
     * Ambil daftar promosi dengan dukungan filter status, kategori, dan kata kunci pencarian.
     */
    public function listPromotions(array $filters, bool $includeInactive = false): Collection
    {
        $query = Promosi::query();

        if (! $includeInactive) {
            $query->aktif();
        } elseif (! empty($filters['status']) && $filters['status'] !== 'all') {
            if ($filters['status'] === 'active') {
                $query->where('is_active', true);
            } elseif ($filters['status'] === 'inactive') {
                $query->where('is_active', false);
            }
        }

        if (! empty($filters['kategori']) && $filters['kategori'] !== 'all') {
            $query->where('kategori', $filters['kategori']);
        }

        if (! empty($filters['q'])) {
            $search = trim((string) $filters['q']);
            $query->where(function ($sub) use ($search) {
                $sub->where('judul', 'like', "%{$search}%")
                    ->orWhere('mitra', 'like', "%{$search}%")
                    ->orWhere('deskripsi', 'like', "%{$search}%")
                    ->orWhere('lokasi', 'like', "%{$search}%");
            });
        }

        return $query
            ->orderBy('urutan', 'asc')
            ->orderBy('id', 'desc')
            ->get();
    }

    /**
     * Simpan promosi baru beserta upload poster jika disertakan.
     */
    public function createPromotion(array $validated, ?UploadedFile $posterFile = null): Promosi
    {
        if ($posterFile) {
            $path = $posterFile->store('promosi', 'public');
            $validated['poster'] = '/storage/' . $path;
        } elseif (empty($validated['poster'])) {
            $validated['poster'] = '/assets/promosi/promo_toast_and_tiles.jpg';
        }

        $validated['kategori'] = $validated['kategori'] ?? 'Kolaborasi F&B';
        $validated['cta_label'] = $validated['cta_label'] ?? 'Reservasi Sekarang';
        $validated['cta_url'] = $validated['cta_url'] ?? '/pemesanan';
        $validated['urutan'] = isset($validated['urutan']) ? (int) $validated['urutan'] : 1;
        $validated['is_active'] = array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : true;

        return Promosi::create($validated);
    }

    /**
     * Perbarui data promosi yang ada beserta pembersihan file lama jika diganti.
     */
    public function updatePromotion(Promosi $promosi, array $validated, ?UploadedFile $posterFile = null): Promosi
    {
        if ($posterFile) {
            $this->deleteStoredPoster($promosi->poster);
            $path = $posterFile->store('promosi', 'public');
            $validated['poster'] = '/storage/' . $path;
        } elseif (empty($validated['poster'])) {
            unset($validated['poster']);
        }

        $promosi->update($validated);

        return $promosi->refresh();
    }

    /**
     * Ubah status tayang (aktif / nonaktif) secara instan.
     */
    public function toggleActiveStatus(Promosi $promosi): Promosi
    {
        $promosi->update([
            'is_active' => ! $promosi->is_active,
        ]);

        return $promosi->refresh();
    }

    /**
     * Hapus promosi dan file poster di storage lokal apabila ada.
     */
    public function deletePromotion(Promosi $promosi): void
    {
        $this->deleteStoredPoster($promosi->poster);
        $promosi->delete();
    }

    private function deleteStoredPoster(?string $posterPath): void
    {
        if ($posterPath && str_starts_with($posterPath, '/storage/')) {
            $relativePath = substr($posterPath, strlen('/storage/'));
            Storage::disk('public')->delete($relativePath);
        }
    }
}
