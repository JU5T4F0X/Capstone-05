<?php

namespace Database\Seeders;

use App\Models\Promosi;
use App\Services\PromosiService;
use Illuminate\Database\Seeder;

class PromosiSeeder extends Seeder
{
    /**
     * Seed 3 materi promosi kolaborasi resmi MahjongYuks.
     */
    public function run(): void
    {
        foreach (PromosiService::defaultPromotions() as $item) {
            Promosi::updateOrCreate(
                ['judul' => $item['judul']],
                $item
            );
        }
    }
}
