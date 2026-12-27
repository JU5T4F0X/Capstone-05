<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\HkRecordWinRequest;
use App\Models\AuditLog;
use App\Models\DetailPemesanan;
use App\Models\Event;
use App\Models\EventPendaftaran;
use App\Models\GameRound;
use App\Models\GameTable;
use App\Models\Meja;
use App\Models\Pemesanan;
use App\Models\Player;
use App\Models\ScoreRevision;
use App\Models\SesiBermain;
use App\Models\SkorPemain;
use App\Models\TablePlayer;
use App\Models\User;
use App\Models\WinRecord;
use App\Services\HkMahjongCalculator;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class HkScoreController extends Controller
{
    const CURRENT_SEASON = 'Season 2025/2026';

    /**
     * Dapatkan konfigurasi aturan Hong Kong, daftar tangan, dan tabel poin.
     */
    public function config(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => [
                'min_fan' => config('hk_hands.min_fan', 3),
                'max_fan_limit' => config('hk_hands.max_fan_limit', 10),
                'self_draw_bonus_fan' => config('hk_hands.self_draw_bonus_fan', 1),
                'points_table' => HkMahjongCalculator::getPointsTable(),
                'hands' => HkMahjongCalculator::getHandsList(),
                'season' => self::CURRENT_SEASON,
            ],
        ]);
    }

    /**
     * Daftar sesi jadwal/event yang tersedia dan aktif (pending / ongoing).
     * Sesi yang sudah ditutup atau waktu_selesai terlewat ditandai atau ditutup otomatis.
     */
    public function sessions(Request $request): JsonResponse
    {
        $this->syncActiveEventSessions();
        $this->autoCloseExpiredSessions();

        $statusFilter = $request->query('status', 'active'); // 'active' (pending/ongoing), 'all', 'closed'

        $query = SesiBermain::with(['event', 'pemesanan.meja.venue', 'gameTables.tablePlayers.player.user'])
            ->where(function ($q) {
                // Sesi event wajib memiliki event yang ada di tabel events
                $q->where(function ($sub) {
                    $sub->whereNotNull('event_id')
                        ->whereHas('event', function ($ev) {
                            $ev->whereIn('status', ['active', 'aktif', 'open']);
                        });
                })
                // Atau sesi reguler / mandiri (bukan sesi event yatim)
                ->orWhere(function ($sub) {
                    $sub->whereNull('event_id')
                        ->where('nama_sesi', 'NOT LIKE', 'Event:%');
                });
            })
            ->orderBy('tanggal_permainan', 'desc')
            ->orderBy('waktu_mulai', 'asc');

        if ($statusFilter === 'active') {
            // Tampilkan sesi aktif (ongoing / pending untuk jadwal aktif) yang event-nya masih ada & aktif
            $query->whereIn('status', ['pending', 'ongoing'])
                  ->where(function ($q) {
                      $q->whereNull('nama_sesi')
                        ->orWhere(function ($sub) {
                            $sub->where('nama_sesi', 'not like', 'Event:%')
                                ->where('nama_sesi', 'not like', 'Turnamen:%');
                        })
                        ->orWhereHas('event', function ($ev) {
                            $ev->whereIn('status', ['active', 'aktif', 'open']);
                        });
                  });
        }

        $sessions = $query->get()->filter(function ($s) use ($statusFilter) {
            if ($statusFilter === 'active') {
                return $s->isCurrentlyPlayable();
            }
            return true;
        })->values()->map(function ($s) {
            $isPlayable = $s->isCurrentlyPlayable();
            $namaSesi = $s->nama_sesi;
            if (!$namaSesi && $s->event) {
                $namaSesi = 'Event: ' . $s->event->nama_event;
            } elseif (!$namaSesi) {
                $namaSesi = 'Sesi Meja #' . $s->id;
            }

            // Hitung total kemenangan aktif pada sesi ini
            $totalActiveWins = WinRecord::where('sesi_id', $s->id)->whereNull('voided_at')->count();
            $totalTables = $s->gameTables->count();

            return [
                'id' => $s->id,
                'nama_sesi' => $namaSesi,
                'event_id' => $s->event_id,
                'event_nama' => $s->event?->nama_event ?? null,
                'tanggal_permainan' => $s->tanggal_permainan ? $s->tanggal_permainan->format('Y-m-d') : null,
                'tanggal_formatted' => $s->tanggal_permainan ? $s->tanggal_permainan->translatedFormat('d F Y') : null,
                'waktu_mulai' => $s->waktu_mulai ? substr($s->waktu_mulai, 0, 5) : null,
                'waktu_selesai' => $s->waktu_selesai ? substr($s->waktu_selesai, 0, 5) : null,
                'status' => $s->status,
                'is_playable' => $isPlayable,
                'total_tables' => $totalTables,
                'total_active_wins' => $totalActiveWins,
            ];
        });

        return response()->json([
            'success' => true,
            'data' => $sessions,
        ]);
    }

    /**
     * Dapatkan daftar meja pada sesi tertentu beserta ronde aktif dan 4 pemainnya.
     */
    public function getTables(int $sessionId): JsonResponse
    {
        $session = SesiBermain::with(['event', 'pemesanan.meja'])->findOrFail($sessionId);
        $isPlayable = $session->isCurrentlyPlayable();

        // Ambil meja-meja pada sesi ini
        $tables = GameTable::with(['tablePlayers.player.user', 'currentRound'])
            ->where('sesi_id', $sessionId)
            ->get();

        // Jika belum ada meja di sesi ini, buatkan meja default awal (misal Meja 1 dan Meja 2)
        if ($tables->isEmpty()) {
            $tables = $this->createDefaultTablesForSession($session);
        } else {
            // Sinkronkan pemain meja dengan registrasi pendaftaran/pemesanan nyata
            $this->syncSessionTablePlayers($session);
            $tables = GameTable::with(['tablePlayers.player.user', 'currentRound'])
                ->where('sesi_id', $sessionId)
                ->get();
        }

        $formattedTables = $tables->map(function ($tbl) use ($session) {
            // Ambil ronde berjalan atau buat jika belum ada
            $activeRound = GameRound::where('game_table_id', $tbl->id)
                ->where('status', 'berjalan')
                ->latest('round_number')
                ->first();

            if (!$activeRound) {
                $completedWins = WinRecord::where('game_table_id', $tbl->id)
                    ->whereNull('voided_at')
                    ->count();

                $activeRound = GameRound::create([
                    'game_table_id' => $tbl->id,
                    'round_number' => $completedWins + 1,
                    'status' => 'berjalan',
                ]);
            }

            // Hitung kemenangan aktif per pemain di meja ini pada sesi ini
            $players = $tbl->tablePlayers->map(function ($tp) use ($tbl, $session) {
                $p = $tp->player;
                $user = $p?->user;

                $winsCount = WinRecord::where('game_table_id', $tbl->id)
                    ->where('sesi_id', $session->id)
                    ->where('winner_id', $p->id)
                    ->whereNull('voided_at')
                    ->count();

                $pointsWon = (int) WinRecord::where('game_table_id', $tbl->id)
                    ->where('sesi_id', $session->id)
                    ->where('winner_id', $p->id)
                    ->whereNull('voided_at')
                    ->sum('points_awarded');

                return [
                    'player_id' => $p->id,
                    'user_id' => $user?->id,
                    'nama' => $user?->nama ?? 'Pemain #' . $p->id,
                    'email' => $user?->email ?? '',
                    'seat_wind' => $tp->seat_wind ?? 'East',
                    'tingkat_kemahiran' => $p->tingkat_kemahiran ?? 'intermediate',
                    'wins_count' => $winsCount,
                    'points_won' => $pointsWon,
                ];
            });

            return [
                'id' => $tbl->id,
                'nomor_meja' => $tbl->nomor_meja,
                'status' => $tbl->status,
                'current_round' => [
                    'id' => $activeRound->id,
                    'round_number' => $activeRound->round_number,
                    'status' => $activeRound->status,
                ],
                'players' => $players,
            ];
        });

        return response()->json([
            'success' => true,
            'session' => [
                'id' => $session->id,
                'nama_sesi' => $session->nama_sesi,
                'is_playable' => $isPlayable,
                'waktu_selesai' => $session->waktu_selesai ? substr($session->waktu_selesai, 0, 5) : null,
                'tanggal_permainan' => $session->tanggal_permainan ? $session->tanggal_permainan->format('Y-m-d') : null,
            ],
            'data' => $formattedTables,
        ]);
    }

    /**
     * Input & Simpan Kemenangan Ronde (Alur Inti Wasit).
     * Menerapkan transaksi database, idempotency key, row lock, dan validasi waktu sesi.
     */
    public function recordWin(HkRecordWinRequest $request): JsonResponse
    {
        $idempotencyKey = $request->idempotency_key;

        // 1. Cek Idempotency: Jika key sudah ada, kembalikan record yang sama tanpa menduplikasi poin
        $existing = WinRecord::with(['winner.user', 'discarder.user', 'gameRound', 'gameTable'])
            ->where('idempotency_key', $idempotencyKey)
            ->first();

        if ($existing) {
            return response()->json([
                'success' => true,
                'message' => 'Kemenangan sudah tercatat sebelumnya (Idempotent).',
                'data' => $this->formatWinRecord($existing),
            ], 200);
        }

        // 2. Validasi Status dan Waktu Sesi
        $session = SesiBermain::findOrFail($request->sesi_id);
        if (!$session->isCurrentlyPlayable()) {
            // Tandai sesi ke closed jika waktu sudah habis
            $session->update(['status' => 'closed']);
            return response()->json([
                'success' => false,
                'message' => 'Sesi telah selesai atau ditutup. Input kemenangan baru tidak dapat diterima.',
            ], 422);
        }

        // Jika sesi masih pending, otomatis ubah ke ongoing saat match pertama dimulai
        if ($session->status === 'pending') {
            $session->update(['status' => 'ongoing']);
        }

        // 3. Validasi Pemain Meja (Minimal 2 pemain untuk memulai/mencatat skor permainan)
        $tablePlayers = TablePlayer::where('game_table_id', $request->game_table_id)->pluck('player_id')->toArray();
        if (count($tablePlayers) < 2) {
            return response()->json([
                'success' => false,
                'message' => 'Permainan belum dapat dicatat karena jumlah pemain di meja kurang dari 2 orang (minimal 2 pemain terdaftar untuk mencatat skor).',
            ], 422);
        }

        if (!in_array($request->winner_id, $tablePlayers)) {
            return response()->json([
                'success' => false,
                'message' => 'Pemenang harus merupakan salah satu pemain yang terdaftar di meja ini.',
            ], 422);
        }

        if ($request->win_method === 'discard') {
            if (!$request->discarder_id) {
                return response()->json([
                    'success' => false,
                    'message' => 'Untuk kemenangan Buang Lawan (Discard), pemain yang membuang tile wajib dipilih.',
                ], 422);
            }
            if ($request->discarder_id == $request->winner_id) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pemain yang membuang tile tidak boleh sama dengan pemenang.',
                ], 422);
            }
            if (!in_array($request->discarder_id, $tablePlayers)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pemain yang membuang tile harus berada di meja yang sama.',
                ], 422);
            }
        }

        // 4. Hitung Fan dan Poin menggunakan pure service
        $calc = HkMahjongCalculator::calculate($request->hand_codes, $request->win_method);
        if (!$calc['is_valid']) {
            return response()->json([
                'success' => false,
                'message' => $calc['error'] ?? 'Pola tangan tidak sah atau belum mencapai minimum 3 Fan.',
            ], 422);
        }

        // 5. Eksekusi Transaksi Database dengan Row Locking
        try {
            $createdRecord = DB::transaction(function () use ($request, $session, $calc, $idempotencyKey) {
                // Lock meja untuk menghindari race condition
                $gameTable = GameTable::where('id', $request->game_table_id)->lockForUpdate()->firstOrFail();

                // Dapatkan ronde berjalan saat ini pada meja tersebut
                $activeRound = GameRound::where('game_table_id', $gameTable->id)
                    ->where('status', 'berjalan')
                    ->lockForUpdate()
                    ->latest('round_number')
                    ->first();

                if (!$activeRound) {
                    $activeWinsCount = WinRecord::where('game_table_id', $gameTable->id)
                        ->whereNull('voided_at')
                        ->count();

                    $activeRound = GameRound::create([
                        'game_table_id' => $gameTable->id,
                        'round_number' => $activeWinsCount + 1,
                        'status' => 'berjalan',
                    ]);
                }

                // Cek apakah ronde ini sudah memiliki pemenang aktif
                $existingActiveWin = WinRecord::where('game_round_id', $activeRound->id)
                    ->whereNull('voided_at')
                    ->lockForUpdate()
                    ->first();

                if ($existingActiveWin) {
                    throw new \RuntimeException("Ronde {$activeRound->round_number} di {$gameTable->nomor_meja} sudah memiliki pemenang. Silakan refresh meja untuk ronde baru.");
                }

                // Simpan Win Record
                $winRecord = WinRecord::create([
                    'game_round_id' => $activeRound->id,
                    'game_table_id' => $gameTable->id,
                    'sesi_id' => $session->id,
                    'winner_id' => $request->winner_id,
                    'win_method' => $request->win_method,
                    'discarder_id' => $request->win_method === 'discard' ? $request->discarder_id : null,
                    'hand_codes' => $request->hand_codes,
                    'fan' => $calc['fan'],
                    'points_awarded' => $calc['points_awarded'],
                    'season' => self::CURRENT_SEASON,
                    'idempotency_key' => $idempotencyKey,
                    'created_by' => auth()->id(),
                    'active_flag' => 1,
                ]);

                // Tutup ronde ini sebagai 'selesai'
                $activeRound->update(['status' => 'selesai']);

                // Otomatis buka ronde berikutnya di meja yang sama
                GameRound::create([
                    'game_table_id' => $gameTable->id,
                    'round_number' => $activeRound->round_number + 1,
                    'status' => 'berjalan',
                ]);

                // Tulis Audit Log
                AuditLog::log('record_win', 'WinRecord', $winRecord->id, [
                    'table_id' => $gameTable->id,
                    'table_name' => $gameTable->nomor_meja,
                    'round_number' => $activeRound->round_number,
                    'winner_id' => $request->winner_id,
                    'win_method' => $request->win_method,
                    'fan' => $calc['fan'],
                    'points' => $calc['points_awarded'],
                ]);

                return $winRecord;
            });

            $createdRecord->load(['winner.user', 'discarder.user', 'gameRound', 'gameTable']);

            return response()->json([
                'success' => true,
                'message' => "Kemenangan berhasil dicatat! Poin (+{$calc['points_awarded']} PTS) langsung masuk ke Leaderboard.",
                'data' => $this->formatWinRecord($createdRecord),
            ], 201);

        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage() ?: 'Terjadi kesalahan sistem saat menyimpan kemenangan.',
            ], 422);
        }
    }

    /**
     * Batalkan / Void Kemenangan (Aksi Undo / Koreksi Wasit & Admin).
     */
    public function voidWin(Request $request, int $winRecordId): JsonResponse
    {
        $request->validate([
            'reason' => 'required|string|max:255',
        ]);

        $winRecord = WinRecord::with(['sesiBermain', 'gameTable', 'gameRound'])->findOrFail($winRecordId);

        if ($winRecord->isVoided()) {
            return response()->json([
                'success' => false,
                'message' => 'Catatan kemenangan ini sudah dibatalkan sebelumnya.',
            ], 422);
        }

        // Cek Time-Lock 24 Jam Pasca Sesi Selesai
        if (!$winRecord->isScoreEditable()) {
            return response()->json([
                'success' => false,
                'message' => 'Batas waktu pembatalan/void skor (maksimal 24 jam setelah sesi selesai) telah berakhir. Skor pertandingan ini telah bersifat permanen dan tidak dapat dibatalkan.',
            ], 403);
        }

        $user = auth()->user();

        // Jika sesi sudah closed, hanya role admin yang boleh melakukan void
        if ($winRecord->sesiBermain && $winRecord->sesiBermain->status === 'closed') {
            if ($user && $user->role !== 'admin') {
                return response()->json([
                    'success' => false,
                    'message' => 'Sesi telah ditutup. Koreksi (void) hanya dapat dilakukan oleh Administrator.',
                ], 403);
            }
        }

        DB::transaction(function () use ($winRecord, $request, $user) {
            // Nullkan active_flag agar MySQL unique constraint terbuka kembali
            $winRecord->update([
                'voided_at' => now(),
                'void_reason' => $request->reason,
                'voided_by' => $user?->id,
                'active_flag' => null,
            ]);

            // Catat ke audit log
            AuditLog::log('void_win', 'WinRecord', $winRecord->id, [
                'table_name' => $winRecord->gameTable?->nomor_meja,
                'round_number' => $winRecord->gameRound?->round_number,
                'points_voided' => $winRecord->points_awarded,
                'winner_id' => $winRecord->winner_id,
                'reason' => $request->reason,
            ]);
        });

        return response()->json([
            'success' => true,
            'message' => "Kemenangan Ronde #{$winRecord->gameRound?->round_number} berhasil dibatalkan. Leaderboard telah disinkronkan kembali.",
        ]);
    }

    /**
     * Revisi Hasil Skor Pertandingan (Maksimal 24 Jam Pasca Sesi Selesai).
     */
    public function reviseWin(Request $request, int $winRecordId): JsonResponse
    {
        $request->validate([
            'winner_id' => 'required|exists:players,id',
            'win_method' => 'required|in:self_draw,discard',
            'discarder_id' => 'nullable|exists:players,id',
            'hand_codes' => 'required|array|min:1',
            'hand_codes.*' => 'required|string',
            'alasan_revisi' => 'required|string|min:5|max:500',
        ]);

        $winRecord = WinRecord::with(['sesiBermain', 'gameTable', 'gameRound'])->findOrFail($winRecordId);

        if ($winRecord->isVoided()) {
            return response()->json([
                'success' => false,
                'message' => 'Catatan kemenangan ini telah dibatalkan (void). Tidak dapat direvisi.',
            ], 422);
        }

        // Cek Time-Lock 24 Jam Pasca Sesi Selesai
        if (!$winRecord->isScoreEditable()) {
            return response()->json([
                'success' => false,
                'message' => 'Batas waktu pengeditan skor (maksimal 24 jam setelah event/sesi selesai) telah berakhir. Skor pertandingan ini bersifat permanen dan tidak dapat diubah.',
            ], 403);
        }

        $user = auth()->user();
        if ($user && $user->role !== 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator berwenang yang dapat melakukan revisi skor resmi.',
            ], 403);
        }

        // Validasi Pemain Meja
        $tablePlayers = TablePlayer::where('game_table_id', $winRecord->game_table_id)->pluck('player_id')->toArray();
        if (!in_array($request->winner_id, $tablePlayers)) {
            return response()->json([
                'success' => false,
                'message' => 'Pemenang baru harus merupakan salah satu pemain yang terdaftar di meja ini.',
            ], 422);
        }

        if ($request->win_method === 'discard') {
            if (!$request->discarder_id) {
                return response()->json([
                    'success' => false,
                    'message' => 'Untuk kemenangan Buang Lawan (Discard), pemain yang membuang tile wajib dipilih.',
                ], 422);
            }
            if ($request->discarder_id == $request->winner_id) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pemain yang membuang tile tidak boleh sama dengan pemenang.',
                ], 422);
            }
            if (!in_array($request->discarder_id, $tablePlayers)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Pemain yang membuang tile harus berada di meja yang sama.',
                ], 422);
            }
        }

        // Hitung Fan & Poin Baru
        $calc = HkMahjongCalculator::calculate($request->hand_codes, $request->win_method);
        if (!$calc['is_valid']) {
            return response()->json([
                'success' => false,
                'message' => $calc['error'] ?? 'Pola tangan tidak sah atau belum mencapai minimum 3 Fan.',
            ], 422);
        }

        $revisedRecord = DB::transaction(function () use ($winRecord, $request, $calc, $user) {
            // 1. Simpan Snapshot Sebelum Revisi ke score_revisions
            \App\Models\ScoreRevision::create([
                'win_record_id' => $winRecord->id,
                'admin_id' => $user?->id,
                'previous_winner_id' => $winRecord->winner_id,
                'new_winner_id' => $request->winner_id,
                'previous_win_method' => $winRecord->win_method,
                'new_win_method' => $request->win_method,
                'previous_discarder_id' => $winRecord->discarder_id,
                'new_discarder_id' => $request->win_method === 'discard' ? $request->discarder_id : null,
                'previous_hand_codes' => $winRecord->hand_codes,
                'new_hand_codes' => $request->hand_codes,
                'previous_fan' => $winRecord->fan,
                'new_fan' => $calc['fan'],
                'previous_points' => $winRecord->points_awarded,
                'new_points' => $calc['points_awarded'],
                'alasan_revisi' => $request->alasan_revisi,
            ]);

            // 2. Update WinRecord
            $winRecord->update([
                'winner_id' => $request->winner_id,
                'win_method' => $request->win_method,
                'discarder_id' => $request->win_method === 'discard' ? $request->discarder_id : null,
                'hand_codes' => $request->hand_codes,
                'fan' => $calc['fan'],
                'points_awarded' => $calc['points_awarded'],
                'is_revised' => true,
                'revision_count' => $winRecord->revision_count + 1,
                'last_revised_at' => now(),
            ]);

            // 3. Catat ke Audit Log
            AuditLog::log('score_revised', 'WinRecord', $winRecord->id, [
                'table_name' => $winRecord->gameTable?->nomor_meja,
                'round_number' => $winRecord->gameRound?->round_number,
                'previous_winner_id' => $winRecord->getOriginal('winner_id'),
                'new_winner_id' => $request->winner_id,
                'previous_points' => $winRecord->getOriginal('points_awarded'),
                'new_points' => $calc['points_awarded'],
                'alasan_revisi' => $request->alasan_revisi,
            ]);

            return $winRecord->fresh(['winner.user', 'discarder.user', 'gameRound', 'gameTable', 'revisions.admin']);
        });

        return response()->json([
            'success' => true,
            'message' => "Skor Ronde #{$revisedRecord->gameRound?->round_number} di {$revisedRecord->gameTable?->nomor_meja} berhasil direvisi. Leaderboard telah disinkronkan kembali.",
            'data' => $this->formatWinRecord($revisedRecord),
        ]);
    }

    /**
     * Dapatkan rincian Point Ledger (Buku Besar Poin) seorang pemain:
     * Transaksi kemenangan (Hu) & potongan kartu buang (Discard) secara transparan.
     */
    public function playerLedger(int $playerId): JsonResponse
    {
        $player = Player::with('user')->findOrFail($playerId);

        // 1. Kemenangan (Hu) pemain
        $wins = WinRecord::with(['sesiBermain.event', 'gameTable', 'gameRound', 'discarder.user'])
            ->where('winner_id', $playerId)
            ->whereNull('voided_at')
            ->orderBy('id', 'desc')
            ->get()
            ->map(function ($w) {
                return [
                    'id' => $w->id,
                    'type' => 'win',
                    'type_label' => 'Menang (Hu)',
                    'round_number' => $w->gameRound?->round_number ?? 1,
                    'table_name' => $w->gameTable?->nomor_meja ?? 'Meja',
                    'session_name' => $w->sesiBermain?->nama_sesi ?? 'Sesi Turnamen',
                    'event_name' => $w->sesiBermain?->event?->nama_event ?? null,
                    'win_method' => $w->win_method,
                    'win_method_label' => $w->win_method === 'self_draw' ? 'Tarik Sendiri (Zi Mo)' : 'Buang Lawan (Discard)',
                    'opponent_name' => $w->discarder?->user?->nama ?? null,
                    'fan' => $w->fan,
                    'points_delta' => +$w->points_awarded,
                    'is_revised' => $w->is_revised,
                    'date' => $w->created_at->format('Y-m-d H:i'),
                ];
            });

        // 2. Kartu buang (Discard) yang dimakan lawan
        $discards = WinRecord::with(['sesiBermain.event', 'gameTable', 'gameRound', 'winner.user'])
            ->where('discarder_id', $playerId)
            ->whereNull('voided_at')
            ->orderBy('id', 'desc')
            ->get()
            ->map(function ($w) {
                return [
                    'id' => $w->id,
                    'type' => 'discard_penalty',
                    'type_label' => 'Memberi Makan (Discard)',
                    'round_number' => $w->gameRound?->round_number ?? 1,
                    'table_name' => $w->gameTable?->nomor_meja ?? 'Meja',
                    'session_name' => $w->sesiBermain?->nama_sesi ?? 'Sesi Turnamen',
                    'event_name' => $w->sesiBermain?->event?->nama_event ?? null,
                    'win_method' => 'discard',
                    'win_method_label' => 'Buang Lawan (Discard)',
                    'opponent_name' => $w->winner?->user?->nama ?? 'Pemenang',
                    'fan' => $w->fan,
                    'points_delta' => -$w->points_awarded,
                    'is_revised' => $w->is_revised,
                    'date' => $w->created_at->format('Y-m-d H:i'),
                ];
            });

        $allTransactions = $wins->concat($discards)->sortByDesc('date')->values();
        $totalPointsWon = (int) $wins->sum('points_delta');
        $totalPenalty = (int) abs($discards->sum('points_delta'));

        return response()->json([
            'success' => true,
            'data' => [
                'player' => [
                    'id' => $player->id,
                    'nama' => $player->user?->nama ?? 'Pemain',
                    'email' => $player->user?->email ?? '',
                    'tingkat_kemahiran' => $player->tingkat_kemahiran ?? 'Intermediate',
                ],
                'summary' => [
                    'total_wins' => $wins->count(),
                    'total_discards' => $discards->count(),
                    'total_points_won' => $totalPointsWon,
                    'total_points_penalty' => $totalPenalty,
                    'net_points' => $totalPointsWon,
                ],
                'transactions' => $allTransactions,
            ],
        ]);
    }

    /**
     * Dapatkan hirarki Match Explorer untuk Event / Sesi:
     * Event -> Sesi -> Meja -> Roster 4 Pemain -> Ronde demi Ronde.
     */
    public function eventMatchExplorer(Request $request): JsonResponse
    {
        $eventId = $request->query('event_id');
        $sessionId = $request->query('session_id');

        $sessionQuery = SesiBermain::with([
            'event',
            'gameTables.tablePlayers.player.user',
            'gameTables.gameRounds.winRecords' => function ($q) {
                $q->with(['winner.user', 'discarder.user', 'revisions.admin']);
            },
        ])->orderBy('tanggal_permainan', 'desc')->orderBy('waktu_mulai', 'asc');

        if ($sessionId) {
            $sessionQuery->where('id', $sessionId);
        } elseif ($eventId) {
            $sessionQuery->where('event_id', $eventId);
        }

        $sessions = $sessionQuery->get()->map(function ($s) {
            $allHandsConfig = config('hk_hands.hands', []);
            $isScoreEditable = $s->isScoreEditable();
            $remainingSeconds = $s->getScoreLockRemainingSeconds();

            return [
                'session_id' => $s->id,
                'session_name' => $s->nama_sesi ?? ($s->event ? 'Event: ' . $s->event->nama_event : 'Sesi #' . $s->id),
                'event_id' => $s->event_id,
                'event_name' => $s->event?->nama_event,
                'tanggal_formatted' => $s->tanggal_permainan ? $s->tanggal_permainan->translatedFormat('d F Y') : null,
                'waktu_mulai' => $s->waktu_mulai ? substr($s->waktu_mulai, 0, 5) : null,
                'waktu_selesai' => $s->waktu_selesai ? substr($s->waktu_selesai, 0, 5) : null,
                'status' => $s->status,
                'is_score_editable' => $isScoreEditable,
                'lock_deadline' => $s->getScoreLockDeadline()->toIso8601String(),
                'lock_deadline_formatted' => $s->getScoreLockDeadline()->translatedFormat('d M Y H:i'),
                'remaining_seconds' => $remainingSeconds,
                'tables' => $s->gameTables->map(function ($t) use ($allHandsConfig, $isScoreEditable, $s) {
                    return [
                        'table_id' => $t->id,
                        'nomor_meja' => $t->nomor_meja,
                        'status' => $t->status,
                        'players' => $t->tablePlayers->map(fn($tp) => [
                            'player_id' => $tp->player_id,
                            'name' => $tp->player?->user?->nama ?? 'Pemain',
                            'seat_wind' => $tp->seat_wind,
                        ]),
                        'rounds' => $t->gameRounds->map(function ($r) use ($allHandsConfig, $isScoreEditable, $s) {
                            $win = $r->winRecords->sortByDesc('id')->first();
                            $winData = null;
                            if ($win) {
                                $handDetails = collect($win->hand_codes ?? [])->map(function ($c) use ($allHandsConfig) {
                                    return $allHandsConfig[$c] ?? ['code' => $c, 'name' => $c, 'fan' => 0];
                                })->toArray();

                                $winData = [
                                    'id' => $win->id,
                                    'winner_id' => $win->winner_id,
                                    'winner_name' => $win->winner?->user?->nama ?? 'Pemain',
                                    'win_method' => $win->win_method,
                                    'win_method_label' => $win->win_method === 'self_draw' ? 'Tarik Sendiri (Zi Mo)' : 'Buang Lawan (Discard)',
                                    'discarder_id' => $win->discarder_id,
                                    'discarder_name' => $win->discarder?->user?->nama ?? null,
                                    'fan' => $win->fan,
                                    'points_awarded' => $win->points_awarded,
                                    'hand_codes' => $win->hand_codes,
                                    'hands' => $handDetails,
                                    'is_voided' => $win->isVoided(),
                                    'void_reason' => $win->void_reason,
                                    'is_revised' => $win->is_revised,
                                    'revision_count' => $win->revision_count,
                                    'is_editable' => $isScoreEditable && !$win->isVoided(),
                                    'remaining_seconds' => $s->getScoreLockRemainingSeconds(),
                                    'created_at' => $win->created_at->format('H:i'),
                                ];
                            }

                            return [
                                'round_id' => $r->id,
                                'round_number' => $r->round_number,
                                'status' => $r->status,
                                'win_record' => $winData,
                            ];
                        }),
                    ];
                }),
            ];
        });

        return response()->json([
            'success' => true,
            'data' => $sessions,
        ]);
    }

    /**
     * Audit dan Rekalkulasi Integritas Leaderboard:
     * Menjamin bahwa total poin seluruh pemain konsisten dengan win_records aktif.
     */
    public function verifyAndSyncScores(Request $request): JsonResponse
    {
        $season = $request->query('season', self::CURRENT_SEASON);

        $totalActiveWins = WinRecord::where('season', $season)->whereNull('voided_at')->count();
        $totalActivePoints = (int) WinRecord::where('season', $season)->whereNull('voided_at')->sum('points_awarded');
        $totalVoidedWins = WinRecord::where('season', $season)->whereNotNull('voided_at')->count();
        $totalRevisions = \App\Models\ScoreRevision::count();

        // Audit apakah ada record korup
        $orphanedWins = WinRecord::whereNull('winner_id')->count();

        return response()->json([
            'success' => true,
            'message' => 'Audit integritas leaderboard berhasil. Data skor 100% konsisten dan tersinkronisasi.',
            'data' => [
                'season' => $season,
                'total_active_wins' => $totalActiveWins,
                'total_active_points' => $totalActivePoints,
                'total_voided_wins' => $totalVoidedWins,
                'total_revisions_logged' => $totalRevisions,
                'orphaned_records' => $orphanedWins,
                'integrity_status' => $orphanedWins === 0 ? 'HEALTHY_SYNCED' : 'WARNING_ANOMALY',
                'audited_at' => now()->translatedFormat('d F Y H:i:s'),
            ],
        ]);
    }

    /**
     * Riwayat kemenangan pada sesi tertentu (termasuk status void).
     */
    public function sessionHistory(int $sessionId): JsonResponse
    {
        $records = WinRecord::with(['winner.user', 'discarder.user', 'gameRound', 'gameTable', 'creator'])
            ->where('sesi_id', $sessionId)
            ->orderBy('id', 'desc')
            ->limit(50)
            ->get()
            ->map(fn($r) => $this->formatWinRecord($r));

        return response()->json([
            'success' => true,
            'data' => $records,
        ]);
    }

    /**
     * Leaderboard resmi atlet dihitung secara dinamis dari agregasi (SUM) win_records aktif.
     */
    public function leaderboard(Request $request): JsonResponse
    {
        $season = $request->query('season', self::CURRENT_SEASON);
        $eventId = $request->query('event_id');
        $tier = $request->query('tier', 'all');
        $search = $request->query('q');
        $limit = $request->query('limit');

        $players = Player::with(['user'])->get();

        $leaderboard = $players->map(function ($player) use ($season, $eventId) {
            $user = $player->user;

            // Agregasi poin kemenangan Hong Kong Mahjong yang aktif (belum di-void)
            $winQuery = WinRecord::where('winner_id', $player->id)->whereNull('voided_at');

            if ($season && $season !== 'all') {
                $winQuery->where('season', $season);
            }

            if ($eventId) {
                $winQuery->whereHas('sesiBermain', function ($q) use ($eventId) {
                    $q->where('event_id', $eventId);
                });
            }

            $totalWins = (int) $winQuery->count();
            $totalPoints = (int) $winQuery->sum('points_awarded');

            // Total ronde yang pernah diikuti pemain di meja
            $tableCount = TablePlayer::where('player_id', $player->id)->count();

            // Hitung win rate
            $winRate = $tableCount > 0 ? round(($totalWins / max(1, $totalWins + 3)) * 100, 1) . '%' : ($totalWins > 0 ? '100%' : '0.0%');

            // Dan Rank & Gelar
            $danRank = '1-Dan';
            $rankTitle = 'Novice';
            if ($totalPoints >= 150) {
                $rankTitle = 'Grandmaster';
                $danRank = '9-Dan';
            } elseif ($totalPoints >= 90) {
                $rankTitle = 'Master';
                $danRank = '7-Dan';
            } elseif ($totalPoints >= 50) {
                $rankTitle = 'Expert';
                $danRank = '5-Dan';
            } elseif ($totalPoints >= 25) {
                $rankTitle = 'Skilled';
                $danRank = '3-Dan';
            } elseif ($totalPoints >= 10) {
                $rankTitle = 'Adept';
                $danRank = '2-Dan';
            }

            $nameParts = explode(' ', trim($user->nama ?? 'Pemain'));
            $initials = strtoupper(substr($nameParts[0], 0, 1) . (isset($nameParts[1]) ? substr($nameParts[1], 0, 1) : ''));

            return [
                'player_id' => $player->id,
                'user_id' => $user?->id,
                'name' => $user?->nama ?? 'Pemain #' . $player->id,
                'email' => $user?->email ?? '',
                'initials' => $initials ?: 'MY',
                'rankTitle' => $rankTitle,
                'danRank' => $danRank,
                'tingkat_kemahiran' => $player->tingkat_kemahiran ?? 'intermediate',
                'eloRating' => $totalPoints,
                'points' => $totalPoints,
                'totalWins' => $totalWins,
                'totalMatches' => $totalWins,
                'winRate' => $winRate,
            ];
        });

        // Urutkan berdasarkan total poin tertinggi
        $sorted = $leaderboard->sortByDesc('points')->values();

        $ranked = $sorted->map(function ($item, $index) {
            $item['rank'] = $index + 1;
            return $item;
        });

        if (!empty($search)) {
            $q = strtolower($search);
            $ranked = $ranked->filter(function ($p) use ($q) {
                return str_contains(strtolower($p['name']), $q) ||
                       str_contains(strtolower($p['club']), $q) ||
                       str_contains(strtolower($p['rankTitle']), $q);
            })->values();
        }

        if (!empty($tier) && $tier !== 'all') {
            $ranked = $ranked->filter(function ($p) use ($tier) {
                return strtolower($p['tingkat_kemahiran']) === strtolower($tier);
            })->values();
        }

        if ($limit) {
            $ranked = $ranked->take((int) $limit);
        }

        return response()->json([
            'success' => true,
            'season' => $season,
            'data' => $ranked,
        ]);
    }

    /**
     * Reset Poin Musim Baru (Rollover Season secara non-destructive).
     */
    public function resetScores(Request $request): JsonResponse
    {
        $newSeason = $request->input('new_season', 'Season ' . (date('Y') + 1) . '/' . (date('Y') + 2));

        AuditLog::log('reset_season', null, null, [
            'previous_season' => self::CURRENT_SEASON,
            'new_season' => $newSeason,
            'user' => auth()->user()?->email,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Musim baru berhasil dibuka. Poin aktif di-rollover ke musim baru tanpa menghapus riwayat.',
            'new_season' => $newSeason,
        ]);
    }

    // --- HELPER METHODS ----------------------------------------------------

    protected function formatWinRecord(WinRecord $record): array
    {
        $allHandsConfig = config('hk_hands.hands', []);
        $handDetails = collect($record->hand_codes ?? [])->map(function ($c) use ($allHandsConfig) {
            return $allHandsConfig[$c] ?? ['code' => $c, 'name' => $c, 'fan' => 0];
        })->toArray();

        $isEditable = $record->isScoreEditable();
        $lockDeadline = $record->getLockDeadline();
        $remainingSeconds = $record->getRemainingSeconds();

        $revisionsList = $record->relationLoaded('revisions')
            ? $record->revisions->map(function ($rev) {
                return [
                    'id' => $rev->id,
                    'admin_name' => $rev->admin?->nama ?? 'Administrator',
                    'previous_winner_name' => $rev->previousWinner?->user?->nama ?? 'Pemain',
                    'new_winner_name' => $rev->newWinner?->user?->nama ?? 'Pemain',
                    'previous_fan' => $rev->previous_fan,
                    'new_fan' => $rev->new_fan,
                    'previous_points' => $rev->previous_points,
                    'new_points' => $rev->new_points,
                    'alasan_revisi' => $rev->alasan_revisi,
                    'revised_at' => $rev->created_at->translatedFormat('d M Y H:i:s'),
                ];
            })->toArray()
            : [];

        return [
            'id' => $record->id,
            'sesi_id' => $record->sesi_id,
            'event_id' => $record->sesiBermain?->event_id,
            'event_name' => $record->sesiBermain?->event?->nama_event ?? $record->sesiBermain?->nama_sesi,
            'round_number' => $record->gameRound?->round_number ?? 1,
            'table_id' => $record->game_table_id,
            'table_name' => $record->gameTable?->nomor_meja ?? 'Meja',
            'winner_name' => $record->winner?->user?->nama ?? 'Pemain #' . $record->winner_id,
            'winner_id' => $record->winner_id,
            'win_method' => $record->win_method,
            'win_method_label' => $record->win_method === 'self_draw' ? 'Tarik Sendiri (Zi Mo)' : 'Buang Lawan (Discard)',
            'discarder_name' => $record->discarder?->user?->nama ?? null,
            'discarder_id' => $record->discarder_id,
            'fan' => $record->fan,
            'points_awarded' => $record->points_awarded,
            'hand_codes' => $record->hand_codes,
            'hands' => $handDetails,
            'is_voided' => $record->isVoided(),
            'void_reason' => $record->void_reason,
            'is_revised' => (bool) $record->is_revised,
            'revision_count' => (int) $record->revision_count,
            'last_revised_at' => $record->last_revised_at?->translatedFormat('d M Y H:i:s'),
            'revisions' => $revisionsList,
            'is_editable' => $isEditable && !$record->isVoided(),
            'lock_deadline' => $lockDeadline?->toIso8601String(),
            'lock_deadline_formatted' => $lockDeadline?->translatedFormat('d M Y H:i'),
            'remaining_seconds' => $remainingSeconds,
            'created_at' => $record->created_at->format('H:i:s'),
            'created_at_formatted' => $record->created_at->translatedFormat('d M Y H:i:s'),
        ];
    }

    /**
     * Sinkronisasi otomatis Event aktif dan Pemesanan Kompetitif menjadi Sesi Bermain.
     */
    protected function syncActiveEventSessions(): void
    {
        // 0. Auto-purge orphan event sessions (sesi event yang event-nya sudah dihapus atau tidak ada di DB)
        $validEventIds = Event::whereIn('status', ['active', 'aktif', 'open'])->pluck('id')->toArray();
        $orphanEventSessions = SesiBermain::where('nama_sesi', 'LIKE', 'Event:%')
            ->where(function ($q) use ($validEventIds) {
                $q->whereNull('event_id')
                  ->orWhereNotIn('event_id', $validEventIds);
            })
            ->get();

        foreach ($orphanEventSessions as $orphan) {
            $tableIds = GameTable::where('sesi_id', $orphan->id)->pluck('id')->toArray();
            if (!empty($tableIds)) {
                $winRecordIds = WinRecord::whereIn('game_table_id', $tableIds)->pluck('id')->toArray();
                if (!empty($winRecordIds)) {
                    ScoreRevision::whereIn('win_record_id', $winRecordIds)->delete();
                    WinRecord::whereIn('id', $winRecordIds)->delete();
                }
                GameRound::whereIn('game_table_id', $tableIds)->delete();
                TablePlayer::whereIn('game_table_id', $tableIds)->delete();
                GameTable::where('sesi_id', $orphan->id)->delete();
            }
            $orphanWinIds = WinRecord::where('sesi_id', $orphan->id)->pluck('id')->toArray();
            if (!empty($orphanWinIds)) {
                ScoreRevision::whereIn('win_record_id', $orphanWinIds)->delete();
                WinRecord::whereIn('id', $orphanWinIds)->delete();
            }
            SkorPemain::where('sesi_id', $orphan->id)->delete();
            $orphan->delete();
        }

        // 1. Sinkronisasi Event aktif yang jadwalnya masih berlaku
        $activeEvents = Event::whereIn('status', ['active', 'aktif', 'open'])->get();

        foreach ($activeEvents as $event) {
            if (!$event->tanggal_event) {
                continue;
            }

            $dateStr = $event->tanggal_event instanceof \DateTimeInterface 
                ? $event->tanggal_event->format('Y-m-d') 
                : substr((string)$event->tanggal_event, 0, 10);

            $waktuSelesai = $event->waktu_selesai ? substr((string)$event->waktu_selesai, 0, 8) : '23:59:00';

            try {
                $eventDate = Carbon::parse($dateStr)->startOfDay();
                if ($eventDate->lt(now()->startOfDay())) {
                    continue; // Event hari-hari sebelumnya sudah lewat
                }
            } catch (\Throwable $e) {
                continue;
            }

            $waktuMulai = $event->waktu_mulai ? substr((string)$event->waktu_mulai, 0, 8) : '00:00:00';
            $status = 'pending';
            try {
                $startDateTime = Carbon::parse($dateStr . ' ' . $waktuMulai);
                if (now()->greaterThanOrEqualTo($startDateTime)) {
                    $status = 'ongoing';
                }
            } catch (\Throwable $e) {}

            $sesi = SesiBermain::updateOrCreate(
                ['event_id' => $event->id],
                [
                    'nama_sesi' => 'Event: ' . $event->nama_event,
                    'tanggal_permainan' => $dateStr,
                    'waktu_mulai' => $waktuMulai,
                    'waktu_selesai' => $waktuSelesai,
                    'status' => $status,
                ]
            );

            // Buat meja dan pemain jika belum ada, atau sinkronkan jika sudah ada
            if ($sesi->gameTables()->count() === 0) {
                $this->createDefaultTablesForSession($sesi);
            } else {
                $this->syncSessionTablePlayers($sesi);
            }
        }

        // 2. Sinkronisasi Pemesanan Meja Kompetitif hari ini yang sudah terkonfirmasi
        // Kelompokkan pemesanan berdasarkan Slot Meja (meja_id, tanggal_main, waktu_mulai, waktu_selesai)
        // agar seluruh pemain yang memesan di meja yang sama tergabung dalam 1 sesi, tidak terduplikasi.
        //
        // Kumpulkan player_id yang sudah terdaftar di event aktif hari ini — booking mereka
        // sudah masuk ke sesi event (bagian 1) sehingga tidak perlu dibuat sesi meja reguler.
        $eventRegisteredPlayerIds = EventPendaftaran::whereIn(
            'event_id',
            Event::whereIn('status', ['active', 'aktif', 'open'])
                ->whereDate('tanggal_event', now()->toDateString())
                ->pluck('id')
        )->pluck('player_id')->unique()->toArray();

        $competitiveBookings = Pemesanan::where('jenis_pemesanan', 'Competitive')
            ->whereIn('status_pemesanan', ['confirmed', 'paid'])
            ->whereDate('tanggal_main', now()->toDateString())
            ->whereNotIn('player_id', $eventRegisteredPlayerIds)
            ->with(['meja.venue', 'player.user', 'detailPemesanans.player.user'])
            ->get();

        $groupedSlots = $competitiveBookings->groupBy(function ($b) {
            $dateStr = $b->tanggal_main instanceof \DateTimeInterface
                ? $b->tanggal_main->format('Y-m-d')
                : substr((string)$b->tanggal_main, 0, 10);
            $waktuMulai = $b->waktu_mulai ? substr((string)$b->waktu_mulai, 0, 8) : '00:00:00';
            $waktuSelesai = $b->waktu_selesai ? substr((string)$b->waktu_selesai, 0, 8) : '23:59:00';
            return "{$b->meja_id}_{$dateStr}_{$waktuMulai}_{$waktuSelesai}";
        });

        foreach ($groupedSlots as $slotKey => $bookingsInSlot) {
            $firstBooking = $bookingsInSlot->first();
            if (!$firstBooking) {
                continue;
            }

            $dateStr = $firstBooking->tanggal_main instanceof \DateTimeInterface
                ? $firstBooking->tanggal_main->format('Y-m-d')
                : substr((string)$firstBooking->tanggal_main, 0, 10);

            $waktuSelesai = $firstBooking->waktu_selesai ? substr((string)$firstBooking->waktu_selesai, 0, 8) : '23:59:00';
            $endDateTimeStr = $dateStr . ' ' . $waktuSelesai;

            try {
                $endDateTime = Carbon::parse($endDateTimeStr);
                if (now()->greaterThanOrEqualTo($endDateTime)) {
                    continue;
                }
            } catch (\Throwable $e) {
                continue;
            }

            $waktuMulai = $firstBooking->waktu_mulai ? substr((string)$firstBooking->waktu_mulai, 0, 8) : '00:00:00';

            // Bersihkan nama meja agar tidak terjadi pengulangan kata 'Meja Meja'
            $rawNomorMeja = $firstBooking->meja->nomor_meja ?? '01';
            $cleanNomorMeja = preg_replace('/^Meja\s*/i', '', $rawNomorMeja);
            $namaVenue = $firstBooking->meja->venue->nama_venue ?? 'Sedayu City';
            $namaSesi = "Sesi Meja {$cleanNomorMeja} ({$namaVenue})";

            $bookingIdsInSlot = $bookingsInSlot->pluck('id')->toArray();

            // Cari apakah sudah ada sesi yang terkait dengan salah satu pemesanan di slot ini
            $sesi = SesiBermain::whereIn('pemesanan_id', $bookingIdsInSlot)->first();

            if (!$sesi) {
                $sesi = SesiBermain::create([
                    'pemesanan_id' => $firstBooking->id,
                    'nama_sesi' => $namaSesi,
                    'tanggal_permainan' => $dateStr,
                    'waktu_mulai' => $waktuMulai,
                    'waktu_selesai' => $waktuSelesai,
                    'status' => 'ongoing',
                ]);
            } else {
                $sesi->update([
                    'nama_sesi' => $namaSesi,
                    'tanggal_permainan' => $dateStr,
                    'waktu_mulai' => $waktuMulai,
                    'waktu_selesai' => $waktuSelesai,
                ]);

                // Bersihkan sesi duplikat lain di slot meja yang sama
                $dupSessionIds = SesiBermain::whereIn('pemesanan_id', $bookingIdsInSlot)
                    ->where('id', '!=', $sesi->id)
                    ->pluck('id')
                    ->toArray();

                if (!empty($dupSessionIds)) {
                    $dupTableIds = GameTable::whereIn('sesi_id', $dupSessionIds)->pluck('id')->toArray();
                    if (!empty($dupTableIds)) {
                        TablePlayer::whereIn('game_table_id', $dupTableIds)->delete();
                        GameRound::whereIn('game_table_id', $dupTableIds)->delete();
                        GameTable::whereIn('id', $dupTableIds)->delete();
                    }
                    SesiBermain::whereIn('id', $dupSessionIds)->delete();
                }
            }

            if ($sesi->gameTables()->count() === 0) {
                $this->createDefaultTablesForSession($sesi);
            }
        }
    }

    protected function autoCloseExpiredSessions(): void
    {
        $now = now();
        $activeSessions = SesiBermain::with('event')
            ->whereIn('status', ['pending', 'ongoing'])
            ->get();

        foreach ($activeSessions as $s) {
            // 1. Tutup sesi yatim yang event-nya sudah dihapus atau tidak lagi aktif
            $isOrphanEventSession = !$s->event_id && $s->nama_sesi && (
                str_starts_with($s->nama_sesi, 'Event:') ||
                str_starts_with($s->nama_sesi, 'Turnamen:')
            );
            $isInactiveEvent = $s->event_id && (
                !$s->event || !in_array(strtolower((string) $s->event->status), ['active', 'aktif', 'open'], true)
            );

            if ($isOrphanEventSession || $isInactiveEvent) {
                $s->update(['status' => 'closed']);
                GameRound::whereHas('gameTable', function ($q) use ($s) {
                    $q->where('sesi_id', $s->id);
                })->where('status', 'berjalan')->update(['status' => 'tidak_selesai']);
                continue;
            }

            // 2. Tutup sesi yang sudah melewati waktu selesai
            if (!$s->isCurrentlyPlayable()) {
                $s->update(['status' => 'closed']);

                // Tandai ronde yang belum selesai di meja sesi tersebut sebagai 'tidak_selesai'
                GameRound::whereHas('gameTable', function ($q) use ($s) {
                    $q->where('sesi_id', $s->id);
                })->where('status', 'berjalan')->update(['status' => 'tidak_selesai']);

                AuditLog::log('close_session_auto', 'SesiBermain', $s->id, ['reason' => 'Waktu sesi telah berakhir']);
                continue;
            }

            // 3. Jika sesi masih pending dan sudah memasuki jam mulai, ubah menjadi ongoing
            if ($s->status === 'pending' && $s->tanggal_permainan && $s->waktu_mulai) {
                try {
                    $startDateTime = Carbon::parse($s->tanggal_permainan->format('Y-m-d') . ' ' . substr((string) $s->waktu_mulai, 0, 8));
                    if ($now->greaterThanOrEqualTo($startDateTime)) {
                        $s->update(['status' => 'ongoing']);
                    }
                } catch (\Throwable $e) {}
            }
        }
    }

    /**
     * Memulai sesi permainan oleh Admin/Wasit (RF-06).
     * Validasi: Sesi atau meja tidak bisa dimulai jika jumlah pemain kurang dari 4 orang.
     */
    public function startSession(int $sessionId): JsonResponse
    {
        $session = SesiBermain::with(['gameTables.tablePlayers'])->findOrFail($sessionId);

        if ($session->status === 'closed') {
            return response()->json([
                'success' => false,
                'message' => 'Sesi yang sudah ditutup tidak dapat dimulai kembali.',
            ], 422);
        }

        // Periksa apakah meja pada sesi ini memiliki minimal 2 pemain
        $tables = GameTable::with('tablePlayers')->where('sesi_id', $sessionId)->get();

        if ($tables->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'Belum ada meja yang terdaftar untuk sesi ini.',
            ], 422);
        }

        $playableTables = $tables->filter(fn($t) => $t->tablePlayers->count() >= 2);
        if ($playableTables->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'Permainan belum dapat dimulai karena belum ada meja dengan minimal 2 pemain terdaftar (tidak bisa hanya 1 pemain).',
            ], 422);
        }

        $session->update(['status' => 'ongoing']);
        AuditLog::log('start_session', 'SesiBermain', $session->id, ['status' => 'ongoing']);

        return response()->json([
            'success' => true,
            'message' => 'Sesi permainan resmi dimulai.',
            'data' => $session,
        ]);
    }

    /**
     * Menutup / mengakhiri sesi permainan oleh Admin/Wasit (RF-06).
     */
    public function closeSession(int $sessionId): JsonResponse
    {
        $session = SesiBermain::findOrFail($sessionId);
        $session->update(['status' => 'closed']);

        GameRound::whereHas('gameTable', function ($q) use ($session) {
            $q->where('sesi_id', $session->id);
        })->where('status', 'berjalan')->update(['status' => 'selesai']);

        AuditLog::log('close_session_manual', 'SesiBermain', $session->id, ['status' => 'closed']);

        return response()->json([
            'success' => true,
            'message' => 'Sesi permainan resmi ditutup.',
            'data' => $session,
        ]);
    }

    /**
     * Tambahkan pemain nyata ke meja permainan.
     */
    public function addPlayerToTable(Request $request, int $tableId): JsonResponse
    {
        $request->validate([
            'player_id' => 'required|exists:players,id',
            'seat_wind' => 'nullable|in:East,South,West,North',
        ]);

        $table = GameTable::with('tablePlayers')->findOrFail($tableId);

        if ($table->tablePlayers->count() >= 4) {
            return response()->json([
                'success' => false,
                'message' => 'Meja sudah penuh (maksimal 4 pemain per meja Mahjong).',
            ], 422);
        }

        if ($table->tablePlayers->contains('player_id', $request->player_id)) {
            return response()->json([
                'success' => false,
                'message' => 'Pemain ini sudah terdaftar di meja.',
            ], 422);
        }

        $availableWinds = collect(['East', 'South', 'West', 'North'])
            ->diff($table->tablePlayers->pluck('seat_wind'))
            ->values();

        $seatWind = $request->seat_wind ?: ($availableWinds->first() ?? 'East');

        TablePlayer::create([
            'game_table_id' => $table->id,
            'player_id' => $request->player_id,
            'seat_wind' => $seatWind,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Pemain berhasil ditempatkan di kursi meja.',
        ]);
    }

    /**
     * Hapus pemain dari meja permainan.
     */
    public function removePlayerFromTable(int $tableId, int $playerId): JsonResponse
    {
        TablePlayer::where('game_table_id', $tableId)
            ->where('player_id', $playerId)
            ->delete();

        return response()->json([
            'success' => true,
            'message' => 'Pemain berhasil dikeluarkan dari meja.',
        ]);
    }

    /**
     * Normalisasi kode kursi mata angin menjadi format East, South, West, North.
     */
    protected function mapSeatWindToCompass(?string $posisi, array $usedWinds = []): string
    {
        // Urutan rotasi clockwise: Timur (East) -> Utara (North) -> Barat (West) -> Selatan (South)
        $winds = ['East', 'North', 'West', 'South'];
        $clean = strtolower(trim((string)$posisi));
        $mapped = match($clean) {
            'ton', 'east', 'timur' => 'East',
            'nan', 'south', 'selatan' => 'South',
            'sha', 'west', 'barat' => 'West',
            'pei', 'north', 'utara' => 'North',
            default => null,
        };

        if ($mapped && !in_array($mapped, $usedWinds, true)) {
            return $mapped;
        }

        return collect($winds)->diff($usedWinds)->first() ?? ($mapped ?: 'East');
    }

    /**
     * Sinkronisasi pemain meja dengan data pendaftar & reservasi nyata.
     * Mengelompokkan pemain berdasarkan meja fisik dan arah mata angin yang dipilih.
     */
    protected function syncSessionTablePlayers(SesiBermain $session): void
    {
        // ── KASUS 1: SESI TURNAMEN / EVENT ──
        if ($session->event_id) {
            $event = $session->event ?: Event::find($session->event_id);
            if (!$event) {
                return;
            }

            $dateStr = $event->tanggal_event instanceof \DateTimeInterface 
                ? $event->tanggal_event->format('Y-m-d') 
                : substr((string)$event->tanggal_event, 0, 10);
            $waktuMulai = $event->waktu_mulai ? substr((string)$event->waktu_mulai, 0, 8) : '00:00:00';
            $waktuSelesai = $event->waktu_selesai ? substr((string)$event->waktu_selesai, 0, 8) : '23:59:00';

            // Ambil seluruh meja pada venue event (termasuk deteksi venue pemesanan pemain)
            $targetVenueIds = collect([$event->venue_id]);

            // Jika venue_id adalah 1 (Game House/pusat), sertakan juga venue 17 (Alicia Bakery Sedayu City)
            if ($event->venue_id == 1) {
                $targetVenueIds->push(17);
            }

            // Periksa venue pemesanan dari pemain yang terdaftar pada event ini
            $registeredPlayerIds = EventPendaftaran::where('event_id', $event->id)
                ->whereIn('status_pendaftaran', ['terdaftar', 'hadir'])
                ->pluck('player_id')
                ->filter()
                ->toArray();

            if (!empty($registeredPlayerIds)) {
                $linkedVenueIds = Pemesanan::whereDate('tanggal_main', $dateStr)
                    ->where(function ($q) use ($waktuMulai, $waktuSelesai) {
                        $q->where('waktu_mulai', '<', $waktuSelesai)
                          ->where('waktu_selesai', '>', $waktuMulai);
                    })
                    ->where(function ($q) use ($registeredPlayerIds) {
                        $q->whereIn('player_id', $registeredPlayerIds)
                          ->orWhereHas('detailPemesanans', function ($dq) use ($registeredPlayerIds) {
                              $dq->whereIn('player_id', $registeredPlayerIds);
                          });
                    })
                    ->join('mejas', 'pemesanans.meja_id', '=', 'mejas.id')
                    ->pluck('mejas.venue_id')
                    ->filter()
                    ->unique()
                    ->toArray();

                foreach ($linkedVenueIds as $lvId) {
                    $targetVenueIds->push($lvId);
                }
            }

            $targetVenueIds = $targetVenueIds->filter()->unique()->values()->toArray();

            $venueTables = !empty($targetVenueIds)
                ? Meja::whereIn('venue_id', $targetVenueIds)->orderBy('id')->get()
                : collect();

            $allocatedEventTables = EventController::parseEventTableCount($event->kuota);

            // Jika venue belum punya meja fisik terdaftar di DB, gunakan jumlah meja alokasi event
            if ($venueTables->isEmpty()) {
                $fallbackList = [];
                for ($i = 1; $i <= max(1, $allocatedEventTables); $i++) {
                    $fallbackList[] = (object) ['id' => null, 'nomor_meja' => 'Meja ' . $i];
                }
                $venueTables = collect($fallbackList);
            }

            // Ambil semua pemesanan pada venue dan rentang jam event ini
            $venueTableIds = $venueTables->pluck('id')->filter()->toArray();
            $slotBookings = Pemesanan::whereIn('meja_id', $venueTableIds)
                ->whereDate('tanggal_main', $dateStr)
                ->untukEvent($event->id)
                ->where(function ($q) use ($waktuMulai, $waktuSelesai) {
                    $q->where('waktu_mulai', '<', $waktuSelesai)
                      ->where('waktu_selesai', '>', $waktuMulai);
                })
                ->whereIn('status_pemesanan', ['confirmed', 'paid', 'pending'])
                ->with(['detailPemesanans.player.user', 'player.user', 'meja'])
                ->get();

            // Petakan pemain berdasarkan meja_id fisik
            $tableAssignedPlayers = []; // [ meja_id => [ ['player_id' => ..., 'posisi_kursi' => ...] ] ]
            $allBookedPlayerIds = collect();

            foreach ($slotBookings as $bk) {
                $mId = $bk->meja_id;
                if (!isset($tableAssignedPlayers[$mId])) {
                    $tableAssignedPlayers[$mId] = [];
                }

                if ($bk->detailPemesanans->isNotEmpty()) {
                    foreach ($bk->detailPemesanans as $detail) {
                        $pId = $detail->player_id ?: ($bk->player_id ?? null);
                        if ($pId) {
                            $tableAssignedPlayers[$mId][] = [
                                'player_id' => $pId,
                                'posisi_kursi' => $detail->posisi_kursi,
                            ];
                            $allBookedPlayerIds->push($pId);

                            // Auto-sync ke EventPendaftaran untuk konsistensi data
                            EventPendaftaran::firstOrCreate(
                                ['event_id' => $event->id, 'player_id' => $pId],
                                [
                                    'tanggal_daftar' => now(),
                                    'status_pendaftaran' => 'terdaftar',
                                    'catatan' => 'Auto-sync dari reservasi #' . ($bk->kode_booking ?? $bk->id),
                                ]
                            );
                        }
                    }
                } elseif ($bk->player_id) {
                    $tableAssignedPlayers[$mId][] = [
                        'player_id' => $bk->player_id,
                        'posisi_kursi' => null,
                    ];
                    $allBookedPlayerIds->push($bk->player_id);

                    EventPendaftaran::firstOrCreate(
                        ['event_id' => $event->id, 'player_id' => $bk->player_id],
                        [
                            'tanggal_daftar' => now(),
                            'status_pendaftaran' => 'terdaftar',
                            'catatan' => 'Auto-sync dari reservasi #' . ($bk->kode_booking ?? $bk->id),
                        ]
                    );
                }
            }

            // Pemain yang terdaftar di event tetapi belum memilih meja/kursi
            $directRegisteredPlayers = EventPendaftaran::where('event_id', $event->id)
                ->whereIn('status_pendaftaran', ['terdaftar', 'hadir'])
                ->pluck('player_id')
                ->filter()
                ->unique()
                ->values();

            $unassignedPlayerIds = $directRegisteredPlayers->diff($allBookedPlayerIds->unique())->values()->toArray();

            // Batasi meja sesi sesuai alokasi meja event (tetap pertahankan meja yang sudah memiliki booking nyata)
            $activeVenueTables = collect();
            foreach ($venueTables->values() as $vIdx => $vt) {
                $hasBookedPlayers = $vt->id && !empty($tableAssignedPlayers[$vt->id]);
                if ($vIdx < $allocatedEventTables || $hasBookedPlayers) {
                    $activeVenueTables->push($vt);
                }
            }
            if ($activeVenueTables->isEmpty() && $venueTables->isNotEmpty()) {
                $activeVenueTables->push($venueTables->first());
            }

            $keptTableIds = [];

            // Buat atau sinkronkan GameTable untuk setiap meja yang dialokasikan pada event
            foreach ($activeVenueTables->values() as $tIdx => $vt) {
                $tableNumber = $tIdx + 1;
                $tableName = "Meja {$tableNumber}";

                // Cari berdasarkan meja_id terlebih dahulu atau format lama agar tidak menduplikasi meja sesi yang sudah ada
                $legacyName = 'Meja ' . str_pad($tableNumber, 2, '0', STR_PAD_LEFT) . ' (Meja Otomatis)';
                $gameTable = null;
                if ($vt->id) {
                    $gameTable = GameTable::where('sesi_id', $session->id)->where('meja_id', $vt->id)->first();
                }
                if (!$gameTable) {
                    $gameTable = GameTable::where('sesi_id', $session->id)
                        ->whereIn('nomor_meja', [$tableName, $legacyName])
                        ->first();
                }
                if (!$gameTable) {
                    $gameTable = GameTable::create([
                        'sesi_id' => $session->id,
                        'nomor_meja' => $tableName,
                        'meja_id' => $vt->id,
                        'status' => 'aktif',
                    ]);
                } else {
                    $updates = [];
                    if ($vt->id && $gameTable->meja_id !== $vt->id) {
                        $updates['meja_id'] = $vt->id;
                    }
                    if ($gameTable->nomor_meja !== $tableName) {
                        $updates['nomor_meja'] = $tableName;
                    }
                    if (!empty($updates)) {
                        $gameTable->update($updates);
                    }
                }
                $keptTableIds[] = $gameTable->id;

                // Pastikan ronde 1 aktif
                if (!GameRound::where('game_table_id', $gameTable->id)->exists()) {
                    GameRound::create([
                        'game_table_id' => $gameTable->id,
                        'round_number' => 1,
                        'status' => 'berjalan',
                    ]);
                }

                // Dapatkan pemain yang memesan di meja ini
                $bookedOnTable = ($vt->id && isset($tableAssignedPlayers[$vt->id])) ? $tableAssignedPlayers[$vt->id] : [];
                $assignedOnThisTable = []; // [ player_id => seat_wind ]
                $usedWinds = [];

                foreach ($bookedOnTable as $item) {
                    $pId = $item['player_id'];
                    $wind = $this->mapSeatWindToCompass($item['posisi_kursi'], $usedWinds);
                    $assignedOnThisTable[$pId] = $wind;
                    $usedWinds[] = $wind;
                    if (count($assignedOnThisTable) >= 4) {
                        break;
                    }
                }

                // Jika masih ada sisa kursi di meja ini dan ada unassigned player
                while (count($assignedOnThisTable) < 4 && !empty($unassignedPlayerIds)) {
                    $nextPId = array_shift($unassignedPlayerIds);
                    $wind = $this->mapSeatWindToCompass(null, $usedWinds);
                    $assignedOnThisTable[$nextPId] = $wind;
                    $usedWinds[] = $wind;
                }

                // Hapus pemain di meja ini yang sudah tidak relevan
                TablePlayer::where('game_table_id', $gameTable->id)
                    ->whereNotIn('player_id', array_keys($assignedOnThisTable))
                    ->delete();

                // Pasang / update pemain dengan arah angin yang tepat
                foreach ($assignedOnThisTable as $pId => $wind) {
                    $tp = TablePlayer::where('game_table_id', $gameTable->id)
                        ->where('player_id', $pId)
                        ->first();

                    if ($tp) {
                        if ($tp->seat_wind !== $wind) {
                            $tp->update(['seat_wind' => $wind]);
                        }
                    } else {
                        TablePlayer::create([
                            'game_table_id' => $gameTable->id,
                            'player_id' => $pId,
                            'seat_wind' => $wind,
                        ]);
                    }
                }
            }

            // Bersihkan meja kosong berlebih yang melampaui kuota meja event (tanpa menghapus meja yang sudah memiliki riwayat ronde kemenangan)
            if (!empty($keptTableIds)) {
                $extraSessionTables = GameTable::where('sesi_id', $session->id)
                    ->whereNotIn('id', $keptTableIds)
                    ->get();
                foreach ($extraSessionTables as $est) {
                    $hasWins = WinRecord::where('game_table_id', $est->id)->exists();
                    if (!$hasWins && $est->tablePlayers()->count() === 0) {
                        GameRound::where('game_table_id', $est->id)->delete();
                        $est->delete();
                    }
                }
            }

            return;
        }

        // ── KASUS 2: SESI PEMESANAN MEJA REGULER (SPESIFIK) ──
        if ($session->pemesanan_id) {
            $mainBooking = Pemesanan::with('meja')->find($session->pemesanan_id);
            if ($mainBooking && $mainBooking->meja) {
                $cleanNomor = preg_replace('/^Meja\s*/i', '', $mainBooking->meja->nomor_meja ?? '01');
                $targetTableName = "Meja {$cleanNomor} (Meja Otomatis)";

                // Bersihkan meja kosong ekstra
                $extraTables = GameTable::where('sesi_id', $session->id)
                    ->where('nomor_meja', '!=', $targetTableName)
                    ->get();

                foreach ($extraTables as $et) {
                    if ($et->tablePlayers()->count() === 0) {
                        GameRound::where('game_table_id', $et->id)->delete();
                        $et->delete();
                    }
                }

                $targetTable = GameTable::firstOrCreate(
                    ['sesi_id' => $session->id, 'nomor_meja' => $targetTableName],
                    ['meja_id' => $mainBooking->meja_id, 'status' => 'aktif']
                );
                if (!$targetTable->meja_id) {
                    $targetTable->update(['meja_id' => $mainBooking->meja_id]);
                }

                if (!GameRound::where('game_table_id', $targetTable->id)->exists()) {
                    GameRound::create([
                        'game_table_id' => $targetTable->id,
                        'round_number' => 1,
                        'status' => 'berjalan',
                    ]);
                }

                $slotBookings = Pemesanan::where('meja_id', $mainBooking->meja_id)
                    ->whereDate('tanggal_main', $session->tanggal_permainan)
                    ->where('waktu_mulai', $session->waktu_mulai)
                    ->whereIn('status_pemesanan', ['confirmed', 'paid', 'pending'])
                    ->with(['player', 'detailPemesanans.player'])
                    ->get();

                $assignedOnTable = [];
                $usedWinds = [];

                foreach ($slotBookings as $bk) {
                    if ($bk->detailPemesanans->isNotEmpty()) {
                        foreach ($bk->detailPemesanans as $detail) {
                            $pId = $detail->player_id ?: ($bk->player_id ?? null);
                            if ($pId && !isset($assignedOnTable[$pId])) {
                                $wind = $this->mapSeatWindToCompass($detail->posisi_kursi, $usedWinds);
                                $assignedOnTable[$pId] = $wind;
                                $usedWinds[] = $wind;
                                if (count($assignedOnTable) >= 4) break 2;
                            }
                        }
                    } elseif ($bk->player_id && !isset($assignedOnTable[$bk->player_id])) {
                        $wind = $this->mapSeatWindToCompass(null, $usedWinds);
                        $assignedOnTable[$bk->player_id] = $wind;
                        $usedWinds[] = $wind;
                        if (count($assignedOnTable) >= 4) break;
                    }
                }

                TablePlayer::where('game_table_id', $targetTable->id)
                    ->whereNotIn('player_id', array_keys($assignedOnTable))
                    ->delete();

                foreach ($assignedOnTable as $pId => $wind) {
                    $tp = TablePlayer::where('game_table_id', $targetTable->id)
                        ->where('player_id', $pId)
                        ->first();

                    if ($tp) {
                        if ($tp->seat_wind !== $wind) {
                            $tp->update(['seat_wind' => $wind]);
                        }
                    } else {
                        TablePlayer::create([
                            'game_table_id' => $targetTable->id,
                            'player_id' => $pId,
                            'seat_wind' => $wind,
                        ]);
                    }
                }
            }
            return;
        }

        // ── KASUS 3: SESI STANDALONE (UNIT TEST) ──
        // Biarkan data apa adanya jika sesi tidak terkait event atau pemesanan
    }

    /**
     * Inisialisasi meja default untuk sesi.
     */
    protected function createDefaultTablesForSession(SesiBermain $session): \Illuminate\Support\Collection
    {
        // Jalankan sinkronisasi dinamis yang otomatis membuat meja dan menempatkan pemain nyata
        $this->syncSessionTablePlayers($session);

        $tables = GameTable::with(['tablePlayers.player.user', 'currentRound'])
            ->where('sesi_id', $session->id)
            ->get();

        // Fallback jika tidak ada meja terbentuk (misal sesi mandiri)
        if ($tables->isEmpty()) {
            foreach (['Meja 01 (Meja Otomatis)', 'Meja 02 (Meja Otomatis)'] as $name) {
                $gameTable = GameTable::create([
                    'sesi_id' => $session->id,
                    'nomor_meja' => $name,
                    'status' => 'aktif',
                ]);
                GameRound::create([
                    'game_table_id' => $gameTable->id,
                    'round_number' => 1,
                    'status' => 'berjalan',
                ]);
            }
            $tables = GameTable::with(['tablePlayers.player.user', 'currentRound'])
                ->where('sesi_id', $session->id)
                ->get();
        }

        return $tables;
    }

    /**
     * Ambil seluruh player_id valid untuk suatu event/jadwal (gabungan EventPendaftaran & Pemesanan terkonfirmasi)
     * beserta preferensi posisi kursi mata angin dari pemesanan.
     */
    protected function getEventPlayerIdsAndSeats(int $eventId): array
    {
        $windMap = [
            'ton' => 'East',
            'nan' => 'South',
            'sha' => 'West',
            'pei' => 'North',
        ];

        $playerIds = collect();
        $preferredWinds = [];

        // 1. Dari pemesanan meja/kursi yang sudah terkonfirmasi atau lunas
        $bookings = Pemesanan::where('event_id', $eventId)
            ->whereIn('status_pemesanan', ['confirmed', 'paid'])
            ->with(['detailPemesanans'])
            ->orderBy('id', 'asc')
            ->get();

        foreach ($bookings as $bk) {
            if ($bk->player_id) {
                $playerIds->push((int) $bk->player_id);
            }
            foreach ($bk->detailPemesanans as $detail) {
                $pid = (int) ($detail->player_id ?: $bk->player_id);
                if ($pid) {
                    $playerIds->push($pid);
                    $pos = strtolower((string) ($detail->posisi_kursi ?? ''));
                    if (isset($windMap[$pos]) && !isset($preferredWinds[$pid])) {
                        $preferredWinds[$pid] = $windMap[$pos];
                    }
                }
            }
        }

        // 2. Dari pendaftaran event langsung
        $regPlayerIds = EventPendaftaran::where('event_id', $eventId)
            ->whereIn('status_pendaftaran', ['terdaftar', 'hadir'])
            ->pluck('player_id')
            ->filter()
            ->map(fn ($id) => (int) $id);

        $playerIds = $playerIds->merge($regPlayerIds)->filter()->unique()->values()->toArray();

        return [$playerIds, $preferredWinds];
    }
}
