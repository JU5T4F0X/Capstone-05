<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ScoreRevision extends Model
{
    use HasFactory;

    protected $table = 'score_revisions';

    protected $fillable = [
        'win_record_id',
        'admin_id',
        'previous_winner_id',
        'new_winner_id',
        'previous_win_method',
        'new_win_method',
        'previous_discarder_id',
        'new_discarder_id',
        'previous_hand_codes',
        'new_hand_codes',
        'previous_fan',
        'new_fan',
        'previous_points',
        'new_points',
        'alasan_revisi',
    ];

    protected $casts = [
        'previous_hand_codes' => 'array',
        'new_hand_codes' => 'array',
        'previous_fan' => 'integer',
        'new_fan' => 'integer',
        'previous_points' => 'integer',
        'new_points' => 'integer',
    ];

    public function winRecord(): BelongsTo
    {
        return $this->belongsTo(WinRecord::class, 'win_record_id');
    }

    public function admin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'admin_id');
    }

    public function previousWinner(): BelongsTo
    {
        return $this->belongsTo(Player::class, 'previous_winner_id');
    }

    public function newWinner(): BelongsTo
    {
        return $this->belongsTo(Player::class, 'new_winner_id');
    }

    public function previousDiscarder(): BelongsTo
    {
        return $this->belongsTo(Player::class, 'previous_discarder_id');
    }

    public function newDiscarder(): BelongsTo
    {
        return $this->belongsTo(Player::class, 'new_discarder_id');
    }
}
