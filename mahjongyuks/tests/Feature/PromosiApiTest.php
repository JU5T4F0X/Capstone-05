<?php

namespace Tests\Feature;

use App\Models\Promosi;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

class PromosiApiTest extends TestCase
{
    use DatabaseTransactions;

    private User $adminUser;
    private User $playerUser;

    protected function setUp(): void
    {
        parent::setUp();

        $this->adminUser = User::firstOrCreate(
            ['email' => 'admin.promo.test@mahjongyuks.id'],
            [
                'nama' => 'Admin Promosi Test',
                'password' => bcrypt('password123'),
                'role' => 'admin',
                'no_telepon' => '081996150001',
            ]
        );

        $this->playerUser = User::firstOrCreate(
            ['email' => 'player.promo.test@mahjongyuks.id'],
            [
                'nama' => 'Player Promosi Test',
                'password' => bcrypt('password123'),
                'role' => 'player',
                'no_telepon' => '081996150002',
            ]
        );
    }

    public function test_public_and_player_only_see_active_promotions(): void
    {
        $activePromo = Promosi::create([
            'judul' => 'Promo Test Aktif',
            'mitra' => 'Mitra Kafe A',
            'kategori' => 'Kolaborasi F&B',
            'harga_promo' => 'Rp 125.000 / Pax',
            'kontak_rsvp' => '0819-9615-4635',
            'poster' => '/assets/promosi/promo_toast_and_tiles.jpg',
            'urutan' => 1,
            'is_active' => true,
        ]);

        $inactivePromo = Promosi::create([
            'judul' => 'Promo Test Nonaktif',
            'mitra' => 'Mitra Kafe B',
            'kategori' => 'Paket Bundling',
            'poster' => '/assets/promosi/promo_citadines_social.jpg',
            'urutan' => 2,
            'is_active' => false,
        ]);

        $response = $this->actingAs($this->playerUser, 'sanctum')
            ->getJson('/api/promosis');

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        $ids = collect($response->json('data'))->pluck('id')->all();
        $this->assertContains($activePromo->id, $ids);
        $this->assertNotContains($inactivePromo->id, $ids);
    }

    public function test_player_cannot_modify_promotions(): void
    {
        $promo = Promosi::create([
            'judul' => 'Promo Terlindungi RBAC',
            'kategori' => 'Kolaborasi F&B',
            'is_active' => true,
        ]);

        $this->actingAs($this->playerUser, 'sanctum')
            ->postJson('/api/promosis', ['judul' => 'Hack Promo'])
            ->assertStatus(403);

        $this->actingAs($this->playerUser, 'sanctum')
            ->patchJson("/api/promosis/{$promo->id}/toggle")
            ->assertStatus(403);

        $this->actingAs($this->playerUser, 'sanctum')
            ->deleteJson("/api/promosis/{$promo->id}")
            ->assertStatus(403);
    }

    public function test_admin_can_crud_and_toggle_promotion_with_validation(): void
    {
        // 1. Validasi gagal bila judul kosong (422)
        $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/promosis', ['judul' => ''])
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        // 2. Admin membuat promosi baru
        $createRes = $this->actingAs($this->adminUser, 'sanctum')
            ->postJson('/api/promosis', [
                'judul' => 'Promo Bundling Akhir Pekan',
                'mitra' => 'Citadines Sudirman',
                'kategori' => 'Paket Bundling',
                'benefit_voucher' => 'Free Voucher F&B Rp 50.000',
                'harga_promo' => 'Rp 150.000 / Pax',
                'kontak_rsvp' => '0819-9615-4635',
                'cta_label' => 'Reservasi Meja',
                'cta_url' => '/pemesanan',
                'poster' => '/assets/promosi/promo_mahjong_afternoon.jpg',
                'urutan' => 1,
                'is_active' => true,
            ]);

        $createRes->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.judul', 'Promo Bundling Akhir Pekan');

        $promoId = $createRes->json('data.id');
        $this->assertNotEmpty($createRes->json('data.whatsapp_url'));

        // 3. Admin mengubah promosi
        $this->actingAs($this->adminUser, 'sanctum')
            ->putJson("/api/promosis/{$promoId}", [
                'judul' => 'Promo Bundling Akhir Pekan Revisi',
                'harga_promo' => 'Rp 125.000 / Pax',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.judul', 'Promo Bundling Akhir Pekan Revisi')
            ->assertJsonPath('data.harga_promo', 'Rp 125.000 / Pax');

        // 4. Admin toggle status menjadi nonaktif -> otomatis hilang dari view player, tetap muncul di admin ?all=1
        $this->actingAs($this->adminUser, 'sanctum')
            ->patchJson("/api/promosis/{$promoId}/toggle")
            ->assertStatus(200)
            ->assertJsonPath('data.is_active', false);

        $playerListIds = collect($this->getJson('/api/promosis')->json('data'))->pluck('id')->all();
        $this->assertNotContains($promoId, $playerListIds);

        $adminListIds = collect(
            $this->actingAs($this->adminUser, 'sanctum')
                ->getJson('/api/promosis?all=1')
                ->json('data')
        )->pluck('id')->all();
        $this->assertContains($promoId, $adminListIds);

        // 5. Admin menghapus promosi
        $this->actingAs($this->adminUser, 'sanctum')
            ->deleteJson("/api/promosis/{$promoId}")
            ->assertStatus(200)
            ->assertJsonPath('success', true);

        $this->assertDatabaseMissing('promosis', ['id' => $promoId]);
    }
}
