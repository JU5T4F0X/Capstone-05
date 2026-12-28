<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Promosi extends Model
{
    use HasFactory;

    protected $table = 'promosis';

    protected $fillable = [
        'judul',
        'mitra',
        'kategori',
        'deskripsi',
        'benefit_voucher',
        'harga_promo',
        'jadwal_promo',
        'lokasi',
        'kontak_rsvp',
        'cta_label',
        'cta_url',
        'poster',
        'urutan',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'urutan' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Scope untuk memfilter promosi yang sedang aktif tayang di dashboard pemain.
     */
    public function scopeAktif(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }
}
