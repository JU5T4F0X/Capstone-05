<?php

namespace Tests\Feature;

use App\Models\DetailPemesanan;
use App\Models\Meja;
use App\Models\Pemesanan;
use App\Models\Player;
use App\Models\User;
use App\Models\Venue;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

class TableRegulationFeatureTest extends TestCase
{
    use DatabaseTransactions;

    private Venue $venue;
    private Meja $meja1;
    private Meja $meja2;
    private Meja $meja3;
    private User $playerUser;
    private Player $player;

    protected function setUp(): void
    {
        parent::setUp();

        $this->venue = Venue::create([
            'nama_venue' => 'Test Venue Regulasi ' . uniqid(),
            'alamat' => 'Alamat Test',
            'deskripsi' => 'Deskripsi Test',
            'status' => 'active',
        ]);

        $this->meja1 = Meja::create([
            'venue_id' => $this->venue->id,
            'nomor_meja' => 'Meja 01 (Regulasi)',
            'kapasitas' => 4,
            'status' => 'tersedia',
        ]);

        $this->meja2 = Meja::create([
            'venue_id' => $this->venue->id,
            'nomor_meja' => 'Meja 02 (Regulasi)',
            'kapasitas' => 4,
            'status' => 'tersedia',
        ]);

        $this->meja3 = Meja::create([
            'venue_id' => $this->venue->id,
            'nomor_meja' => 'Meja 03 (Regulasi)',
            'kapasitas' => 4,
            'status' => 'tersedia',
        ]);

        $this->playerUser = User::create([
            'nama' => 'Tester Pemain ' . uniqid(),
            'email' => 'tester.' . uniqid() . '@mahjongyuks.id',
            'password' => bcrypt('password123'),
            'role' => 'player',
            'no_telepon' => '0812' . rand(10000000, 99999999),
        ]);

        $this->player = Player::create([
            'user_id' => $this->playerUser->id,
            'tanggal_daftar' => now(),
            'status' => 'active',
            'tingkat_kemahiran' => 'intermediate',
        ]);
    }

    private function createOccupancy(Meja $meja, int $count, string $date = '2026-11-23'): void
    {
        $kursiList = ['ton', 'nan', 'sha', 'pei'];
        for ($i = 0; $i < $count; $i++) {
            $u = User::create([
                'nama' => 'Dummy Player ' . uniqid(),
                'email' => 'dummy.' . uniqid() . '@mahjongyuks.id',
                'password' => bcrypt('password123'),
                'role' => 'player',
            ]);
            $p = Player::create([
                'user_id' => $u->id,
                'tanggal_daftar' => now(),
                'status' => 'active',
            ]);

            $pm = Pemesanan::create([
                'player_id' => $p->id,
                'meja_id' => $meja->id,
                'tanggal_pemesanan' => $date,
                'tanggal_main' => $date,
                'waktu_mulai' => '13:00:00',
                'waktu_selesai' => '18:00:00',
                'jumlah_pemain' => 1,
                'durasi_jam' => 5,
                'jenis_pemesanan' => 'Competitive',
                'status_pemesanan' => 'confirmed',
                'kode_booking' => 'MJY-TEST-' . uniqid(),
            ]);

            DetailPemesanan::create([
                'pemesanan_id' => $pm->id,
                'player_id' => $p->id,
                'posisi_kursi' => $kursiList[$i % 4],
                'status_kehadiran' => 'hadir',
            ]);
        }
    }

    public function test_when_meja_1_has_1_player_meja_2_is_locked(): void
    {
        $this->createOccupancy($this->meja1, 1);

        $response = $this->getJson("/api/mejas?venue_id={$this->venue->id}&tanggal_main=2026-11-23&waktu_mulai=13:00&durasi_jam=5");
        $response->assertOk();

        $data = collect($response->json('data'));
        $t1 = $data->firstWhere('id', $this->meja1->id);
        $t2 = $data->firstWhere('id', $this->meja2->id);

        $this->assertFalse($t1['is_locked']);
        $this->assertTrue($t2['is_locked']);
        $this->assertStringContainsString('minimal 2–3 pemain', $t2['lock_reason']);
    }

    public function test_when_meja_1_has_3_players_meja_2_is_unlocked_and_meja_3_is_locked(): void
    {
        $this->createOccupancy($this->meja1, 3);

        $response = $this->getJson("/api/mejas?venue_id={$this->venue->id}&tanggal_main=2026-11-23&waktu_mulai=13:00&durasi_jam=5");
        $response->assertOk();

        $data = collect($response->json('data'));
        $t1 = $data->firstWhere('id', $this->meja1->id);
        $t2 = $data->firstWhere('id', $this->meja2->id);
        $t3 = $data->firstWhere('id', $this->meja3->id);

        $this->assertFalse($t1['is_locked']);
        $this->assertFalse($t2['is_locked'], 'Meja 2 harus terbuka jika meja 1 sudah terisi setidaknya 2-3 pemain.');
        $this->assertTrue($t3['is_locked'], 'Meja 3 harus tetap terkunci.');
    }

    public function test_when_meja_1_has_3_and_meja_2_has_1_player_meja_3_is_locked(): void
    {
        $this->createOccupancy($this->meja1, 3);
        $this->createOccupancy($this->meja2, 1);

        $response = $this->getJson("/api/mejas?venue_id={$this->venue->id}&tanggal_main=2026-11-23&waktu_mulai=13:00&durasi_jam=5");
        $response->assertOk();

        $data = collect($response->json('data'));
        $t1 = $data->firstWhere('id', $this->meja1->id);
        $t2 = $data->firstWhere('id', $this->meja2->id);
        $t3 = $data->firstWhere('id', $this->meja3->id);

        $this->assertFalse($t1['is_locked']);
        $this->assertFalse($t2['is_locked']);
        $this->assertTrue($t3['is_locked'], 'Tidak boleh ada lebih dari 1 meja belum penuh saat membuka meja baru.');
    }

    public function test_when_meja_1_has_3_and_meja_2_has_2_players_meja_3_is_locked_due_to_multiple_unfilled(): void
    {
        $this->createOccupancy($this->meja1, 3);
        $this->createOccupancy($this->meja2, 2);

        $response = $this->getJson("/api/mejas?venue_id={$this->venue->id}&tanggal_main=2026-11-23&waktu_mulai=13:00&durasi_jam=5");
        $response->assertOk();

        $data = collect($response->json('data'));
        $t3 = $data->firstWhere('id', $this->meja3->id);

        $this->assertTrue($t3['is_locked']);
        $this->assertStringContainsString('lebih dari 1 meja', $t3['lock_reason']);
    }
}
