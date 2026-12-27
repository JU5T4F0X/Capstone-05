<?php

namespace Tests\Feature;

use App\Models\GameRound;
use App\Models\GameTable;
use App\Models\Player;
use App\Models\ScoreRevision;
use App\Models\SesiBermain;
use App\Models\TablePlayer;
use App\Models\User;
use App\Models\WinRecord;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Tests\TestCase;

class HkScoreRevisionFeatureTest extends TestCase
{
    use DatabaseTransactions;

    private User $adminUser;
    private SesiBermain $activeSession;
    private SesiBermain $expiredSession;
    private GameTable $table;
    private array $players;

    protected function setUp(): void
    {
        parent::setUp();

        $this->adminUser = User::create([
            'nama' => 'Admin Score Master',
            'email' => 'scoremaster@mahjongyuks.com',
            'password' => bcrypt('password123'),
            'role' => 'admin',
            'no_telepon' => '081234567891',
        ]);

        $this->activeSession = SesiBermain::create([
            'nama_sesi' => 'Sesi HK Live Turnamen',
            'tanggal_permainan' => Carbon::today()->toDateString(),
            'waktu_mulai' => '09:00:00',
            'waktu_selesai' => '23:59:00',
            'status' => 'ongoing',
        ]);

        $this->expiredSession = SesiBermain::create([
            'nama_sesi' => 'Sesi Turnamen Lampau (Selesai 3 Hari Lalu)',
            'tanggal_permainan' => Carbon::now()->subDays(3)->toDateString(),
            'waktu_mulai' => '09:00:00',
            'waktu_selesai' => '12:00:00',
            'status' => 'closed',
        ]);

        $this->table = GameTable::create([
            'sesi_id' => $this->activeSession->id,
            'nomor_meja' => 'Meja 1',
            'status' => 'aktif',
        ]);

        $this->players = [];
        $winds = ['East', 'South', 'West', 'North'];
        for ($i = 1; $i <= 4; $i++) {
            $user = User::create([
                'nama' => "Atlet Mahjong $i",
                'email' => "atlet_rev_$i@mahjongyuks.com",
                'password' => bcrypt('password123'),
                'role' => 'player',
                'no_telepon' => "081999888$i",
            ]);
            $player = Player::create([
                'user_id' => $user->id,
                'tanggal_daftar' => now(),
                'status' => 'active',
                'tingkat_kemahiran' => 'Intermediate',
            ]);
            TablePlayer::create([
                'game_table_id' => $this->table->id,
                'player_id' => $player->id,
                'seat_wind' => $winds[$i - 1],
            ]);
            $this->players[] = $player;
        }

        GameRound::create([
            'game_table_id' => $this->table->id,
            'round_number' => 1,
            'status' => 'berjalan',
        ]);
    }

    public function test_admin_can_revise_win_record_within_24_hours(): void
    {
        // 1. Catat kemenangan awal: Player 0 menang dengan All Triplets (3 Fan = 8 Poin Discard)
        $p1 = $this->players[0];
        $p2 = $this->players[1];

        $initialRes = $this->actingAs($this->adminUser)
            ->postJson('/api/hk/record-win', [
                'sesi_id' => $this->activeSession->id,
                'game_table_id' => $this->table->id,
                'winner_id' => $p1->id,
                'win_method' => 'discard',
                'discarder_id' => $p2->id,
                'hand_codes' => ['all_triplets'],
                'idempotency_key' => 'idemp-test-init-01',
            ]);

        $initialRes->assertSuccessful();
        $recordId = $initialRes->json('data.id');

        // 2. Revisi kemenangan: Ternyata pemenang sebenarnya adalah P2 dengan Tarik Sendiri (Zi Mo) Full Flush (7 Fan + 1 Zi Mo = 8 Fan = 96 Poin)
        $reviseRes = $this->actingAs($this->adminUser)
            ->postJson("/api/hk/win-records/{$recordId}/revise", [
                'winner_id' => $p2->id,
                'win_method' => 'self_draw',
                'hand_codes' => ['full_flush'],
                'alasan_revisi' => 'Koreksi wasit meja 1 atas kekeliruan pencatatan pemenang ronde 1',
            ]);

        $reviseRes->assertStatus(200);
        $reviseRes->assertJson([
            'success' => true,
            'data' => [
                'id' => $recordId,
                'winner_id' => $p2->id,
                'win_method' => 'self_draw',
                'is_revised' => true,
                'revision_count' => 1,
            ],
        ]);

        // 3. Pastikan record score_revisions tercatat di database
        $this->assertDatabaseHas('score_revisions', [
            'win_record_id' => $recordId,
            'previous_winner_id' => $p1->id,
            'new_winner_id' => $p2->id,
            'previous_fan' => 3,
            'alasan_revisi' => 'Koreksi wasit meja 1 atas kekeliruan pencatatan pemenang ronde 1',
        ]);
    }

    public function test_score_revision_is_rejected_after_24_hours_timelock(): void
    {
        // Setup meja dan ronde pada sesi yang sudah lewat 3 hari lalu
        $expiredTable = GameTable::create([
            'sesi_id' => $this->expiredSession->id,
            'nomor_meja' => 'Meja Lampau',
            'status' => 'selesai',
        ]);
        $expiredRound = GameRound::create([
            'game_table_id' => $expiredTable->id,
            'round_number' => 1,
            'status' => 'selesai',
        ]);
        $expiredWin = WinRecord::create([
            'game_round_id' => $expiredRound->id,
            'game_table_id' => $expiredTable->id,
            'sesi_id' => $this->expiredSession->id,
            'winner_id' => $this->players[0]->id,
            'win_method' => 'self_draw',
            'hand_codes' => ['all_triplets'],
            'fan' => 4,
            'points_awarded' => 16,
            'season' => 'Season 2025/2026',
            'idempotency_key' => 'idemp-expired-test-01',
            'created_by' => $this->adminUser->id,
            'active_flag' => 1,
        ]);

        // Coba lakukan revisi
        $res = $this->actingAs($this->adminUser)
            ->postJson("/api/hk/win-records/{$expiredWin->id}/revise", [
                'winner_id' => $this->players[1]->id,
                'win_method' => 'self_draw',
                'hand_codes' => ['all_triplets'],
                'alasan_revisi' => 'Coba manipulasi skor lampau',
            ]);

        // Wajib ditolak dengan 403 Forbidden
        $res->assertStatus(403);
        $res->assertJson([
            'success' => false,
        ]);
        $this->assertStringContainsString('24 jam', $res->json('message'));
    }

    public function test_player_point_ledger_returns_transparent_history(): void
    {
        $p1 = $this->players[0];
        $p2 = $this->players[1];

        // Buat 1 kemenangan p1 dari buangan p2
        $this->actingAs($this->adminUser)
            ->postJson('/api/hk/record-win', [
                'sesi_id' => $this->activeSession->id,
                'game_table_id' => $this->table->id,
                'winner_id' => $p1->id,
                'win_method' => 'discard',
                'discarder_id' => $p2->id,
                'hand_codes' => ['all_triplets'],
                'idempotency_key' => 'idemp-ledger-test-01',
            ]);

        // Cek ledger P1 (Pemenang)
        $res1 = $this->getJson("/api/hk/player-ledger/{$p1->id}");
        $res1->assertStatus(200);
        $res1->assertJsonPath('data.summary.total_wins', 1);

        // Cek ledger P2 (Discarder)
        $res2 = $this->getJson("/api/hk/player-ledger/{$p2->id}");
        $res2->assertStatus(200);
        $res2->assertJsonPath('data.summary.total_discards', 1);
    }

    public function test_audit_verify_sync_returns_clean_health_status(): void
    {
        $res = $this->actingAs($this->adminUser)
            ->postJson('/api/hk/leaderboard/verify-sync');

        $res->assertStatus(200);
        $res->assertJson([
            'success' => true,
            'data' => [
                'integrity_status' => 'HEALTHY_SYNCED',
            ],
        ]);
    }
}
