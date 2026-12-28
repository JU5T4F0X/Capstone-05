<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Buat tabel promosis untuk manajemen iklan & promosi MahjongYuks.
     */
    public function up(): void
    {
        if (Schema::hasTable('promosis')) {
            return;
        }

        Schema::create('promosis', function (Blueprint $table) {
            $table->id();
            $table->string('judul', 255);
            $table->string('mitra', 255)->nullable();
            $table->string('kategori', 100)->default('Kolaborasi F&B');
            $table->text('deskripsi')->nullable();
            $table->string('benefit_voucher', 255)->nullable();
            $table->string('harga_promo', 120)->nullable();
            $table->string('jadwal_promo', 180)->nullable();
            $table->string('lokasi', 255)->nullable();
            $table->string('kontak_rsvp', 100)->nullable();
            $table->string('cta_label', 80)->default('Reservasi Sekarang');
            $table->string('cta_url', 500)->nullable();
            $table->string('poster', 500)->nullable();
            $table->unsignedInteger('urutan')->default(1);
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
        });
    }

    /**
     * Rollback migration tabel promosis.
     */
    public function down(): void
    {
        Schema::dropIfExists('promosis');
    }
};
