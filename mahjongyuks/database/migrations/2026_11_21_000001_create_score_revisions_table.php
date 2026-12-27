<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Tambah kolom pelacak revisi pada tabel win_records
        Schema::table('win_records', function (Blueprint $table) {
            $table->boolean('is_revised')->default(false)->after('active_flag');
            $table->unsignedInteger('revision_count')->default(0)->after('is_revised');
            $table->timestamp('last_revised_at')->nullable()->after('revision_count');
        });

        // 2. Buat tabel score_revisions untuk audit trail perubahan skor 24 jam
        Schema::create('score_revisions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('win_record_id')->constrained('win_records')->cascadeOnDelete();
            $table->foreignId('admin_id')->nullable()->constrained('users')->nullOnDelete();

            // Pemenang sebelum dan sesudah
            $table->foreignId('previous_winner_id')->constrained('players')->cascadeOnDelete();
            $table->foreignId('new_winner_id')->constrained('players')->cascadeOnDelete();

            // Cara menang
            $table->string('previous_win_method', 30);
            $table->string('new_win_method', 30);

            // Discarder
            $table->foreignId('previous_discarder_id')->nullable()->constrained('players')->nullOnDelete();
            $table->foreignId('new_discarder_id')->nullable()->constrained('players')->nullOnDelete();

            // Pola kartu (JSON)
            $table->json('previous_hand_codes');
            $table->json('new_hand_codes');

            // Fan & Poin
            $table->unsignedInteger('previous_fan');
            $table->unsignedInteger('new_fan');
            $table->integer('previous_points');
            $table->integer('new_points');

            // Alasan resmi revisi (Audit requirement)
            $table->text('alasan_revisi');

            $table->timestamps();

            $table->index(['win_record_id', 'created_at']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('score_revisions');

        Schema::table('win_records', function (Blueprint $table) {
            $table->dropColumn(['is_revised', 'revision_count', 'last_revised_at']);
        });
    }
};
