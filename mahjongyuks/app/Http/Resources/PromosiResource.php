<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PromosiResource extends JsonResource
{
    /**
     * Transformasikan model Promosi ke format JSON standar API MahjongYuks.
     */
    public function toArray(Request $request): array
    {
        $whatsappUrl = $this->buildWhatsappUrl($this->kontak_rsvp, $this->judul);

        return [
            'id' => $this->id,
            'judul' => $this->judul,
            'mitra' => $this->mitra,
            'kategori' => $this->kategori ?: 'Kolaborasi F&B',
            'deskripsi' => $this->deskripsi,
            'benefit_voucher' => $this->benefit_voucher,
            'harga_promo' => $this->harga_promo,
            'jadwal_promo' => $this->jadwal_promo,
            'lokasi' => $this->lokasi,
            'kontak_rsvp' => $this->kontak_rsvp,
            'whatsapp_url' => $whatsappUrl,
            'cta_label' => $this->cta_label ?: 'Reservasi Sekarang',
            'cta_url' => $this->cta_url ?: '/pemesanan',
            'poster' => $this->poster ?: '/assets/promosi/promo_toast_and_tiles.jpg',
            'urutan' => (int) ($this->urutan ?? 1),
            'is_active' => (bool) $this->is_active,
            'status_label' => $this->is_active ? 'Tayang Aktif' : 'Nonaktif',
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }

    private function buildWhatsappUrl(?string $rawContact, string $judul): ?string
    {
        if (empty($rawContact)) {
            return null;
        }

        $digits = preg_replace('/\D+/', '', $rawContact);
        if (empty($digits) || strlen($digits) < 9) {
            return null;
        }

        if (str_starts_with($digits, '0')) {
            $digits = '62' . substr($digits, 1);
        } elseif (! str_starts_with($digits, '62')) {
            $digits = '62' . $digits;
        }

        $text = rawurlencode("Halo Admin MahjongYuks, saya tertarik melakukan RSVP untuk program promosi \"{$judul}\".");

        return "https://wa.me/{$digits}?text={$text}";
    }
}
