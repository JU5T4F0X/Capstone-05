<?php

namespace Database\Seeders;

use App\Models\DetailPemesanan;
use App\Models\Event;
use App\Models\Meja;
use App\Models\Pembayaran;
use App\Models\Pemesanan;
use App\Models\Player;
use App\Models\SesiBermain;
use App\Models\SkorPemain;
use App\Models\User;
use App\Models\Venue;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // 1. Admin Operator (Sedayu City Ops)
        $adminUser = User::updateOrCreate(
            ['email' => 'adm-jkt-042@mahjongyuks.id'],
            [
                'nama' => 'Staf Operasional Sedayu',
                'password' => Hash::make('password123'),
                'no_telepon' => '081987654321',
                'role' => 'admin',
            ]
        );

        // General admin backup
        User::updateOrCreate(
            ['email' => 'admin@mahjongyuks.id'],
            [
                'nama' => 'Administrator Utama',
                'password' => Hash::make('password123'),
                'no_telepon' => '08111222333',
                'role' => 'admin',
            ]
        );

        // Operator OP-049 (Sesuai Figma Desktop Widescreen)
        User::updateOrCreate(
            ['email' => 'op-049@mahjongyuks.id'],
            [
                'nama' => 'Operator Sedayu (OP-049)',
                'password' => Hash::make('password123'),
                'no_telepon' => '081987654322',
                'role' => 'admin',
            ]
        );

        // 2. Pemain Utama (Kevin Sanjaya - Sesuai Figma Dashboard)
        $playerUser = User::updateOrCreate(
            ['email' => 'kevin.sanjaya@mahjongyuks.id'],
            [
                'nama' => 'Kevin Sanjaya',
                'password' => Hash::make('password123'),
                'no_telepon' => '081234567890',
                'role' => 'player',
            ]
        );

        Player::updateOrCreate(
            ['user_id' => $playerUser->id],
            [
                'tanggal_daftar' => now()->subMonths(6),
                'tingkat_kemahiran' => 'intermediate',
                'status' => 'active',
            ]
        );

        // Pemain Lainnya (Leaderboard: Budi, Amanda, Rendy, Felicia, Denis)
        $athletes = [
            ['nama' => 'Budi Pratama', 'email' => 'budi.pratama@mahjongyuks.id', 'kemahiran' => 'advance'],
            ['nama' => 'Amanda Wijaya', 'email' => 'amanda.wijaya@mahjongyuks.id', 'kemahiran' => 'advance'],
            ['nama' => 'Rendy Tanaka', 'email' => 'rendy.tanaka@mahjongyuks.id', 'kemahiran' => 'advance'],
            ['nama' => 'Denis Hendri', 'email' => 'denis.hendri@mahjongyuks.id', 'kemahiran' => 'intermediate'],
            ['nama' => 'Felicia Zhang', 'email' => 'felicia.zhang@mahjongyuks.id', 'kemahiran' => 'intermediate'],
        ];

        foreach ($athletes as $athlete) {
            $u = User::updateOrCreate(
                ['email' => $athlete['email']],
                [
                    'nama' => $athlete['nama'],
                    'password' => Hash::make('password123'),
                    'no_telepon' => '0812' . rand(10000000, 99999999),
                    'role' => 'player',
                ]
            );

            Player::updateOrCreate(
                ['user_id' => $u->id],
                [
                    'tanggal_daftar' => now()->subMonths( rand(1, 12) ),
                    'tingkat_kemahiran' => $athlete['kemahiran'],
                    'status' => 'active',
                ]
            );
        }

        // 3. Venues (Sesuai Figma)
        $venueSedayu = Venue::updateOrCreate(
            ['nama_venue' => 'Alicia Bakery Sedayu City'],
            [
                'alamat' => 'Sedayu City Kelapa Gading, Jakarta Utara',
                'deskripsi' => 'Homebase resmi & hub penyelenggaraan event luar ruang Mahjongyuks.',
                'status' => 'active',
            ]
        );

        $venueSenopati = Venue::updateOrCreate(
            ['nama_venue' => 'Mahjong Lounge Senopati'],
            [
                'alamat' => 'Jl. Senopati No. 42, Jakarta Selatan',
                'deskripsi' => 'Official Partner Parlor. Full AC, 12 meja otomatis, dan VIP Room.',
                'status' => 'active',
            ]
        );

        $venuePik = Venue::updateOrCreate(
            ['nama_venue' => 'Green Bamboo Club PIK'],
            [
                'alamat' => 'Ruko Crown Golf Boulevard, PIK, Jakarta Utara',
                'deskripsi' => 'Arena terbuka santai dengan 16 meja standar/mat dan dimsum bar.',
                'status' => 'active',
            ]
        );

        $venueGameHouse = Venue::updateOrCreate(
            ['nama_venue' => 'Game House'],
            [
                'alamat' => 'Komplek Permainan Ruko Boulevard Barat Blok B-12',
                'deskripsi' => 'Game House multi-venue MahjongYuks dengan set mahjong manual & mat standar.',
                'status' => 'active',
            ]
        );

        // 4. Mejas (Kapasitas maks 4 pemain)
        for ($i = 1; $i <= 3; $i++) {
            Meja::updateOrCreate(
                [
                    'venue_id' => $venueGameHouse->id,
                    'nomor_meja' => sprintf('Meja %02d (Game House)', $i),
                ],
                [
                    'kapasitas' => 4,
                    'status' => 'tersedia',
                ]
            );
        }

        for ($i = 1; $i <= 6; $i++) {
            Meja::updateOrCreate(
                [
                    'venue_id' => $venueSedayu->id,
                    'nomor_meja' => sprintf('Meja %02d (Sedayu)', $i),
                ],
                [
                    'kapasitas' => 4,
                    'status' => 'tersedia',
                ]
            );
        }

        for ($i = 1; $i <= 12; $i++) {
            Meja::updateOrCreate(
                [
                    'venue_id' => $venueSenopati->id,
                    'nomor_meja' => sprintf('Meja %02d (Senopati)', $i),
                ],
                [
                    'kapasitas' => 4,
                    'status' => 'tersedia',
                ]
            );
        }

        for ($i = 1; $i <= 16; $i++) {
            Meja::updateOrCreate(
                [
                    'venue_id' => $venuePik->id,
                    'nomor_meja' => sprintf('Meja %02d (PIK)', $i),
                ],
                [
                    'kapasitas' => 4,
                    'status' => 'tersedia',
                ]
            );
        }

        // 5. Events (Sesuai Figma)
        Event::updateOrCreate(
            ['nama_event' => 'Hong Kong Mahjong Open 2026'],
            [
                'deskripsi' => 'Babak kompetisi bergengsi tingkat nasional standar Hong Kong Mahjong di Sedayu City.',
                'tanggal_event' => now()->toDateString(),
                'waktu_mulai' => '19:00:00',
                'waktu_selesai' => '22:30:00',
                'status' => 'active',
            ]
        );

        Event::updateOrCreate(
            ['nama_event' => 'Hong Kong Style Autumn Masters 2026'],
            [
                'deskripsi' => 'Event kompetisi 4 putaran mata angin dengan sistem penilaian Hong Kong Style (3–10 Fan). Wasit terlisensi.',
                'tanggal_event' => now()->addDays(2)->toDateString(),
                'waktu_mulai' => '14:00:00',
                'waktu_selesai' => '18:00:00',
                'status' => 'active',
            ]
        );

        Event::updateOrCreate(
            ['nama_event' => 'Friday Night Casual Mahjong & Dimsum'],
            [
                'deskripsi' => 'Sesi santai tanpa tekanan rating, cocok untuk kumpul komunitas akhir pekan.',
                'tanggal_event' => now()->addDays(1)->toDateString(),
                'waktu_mulai' => '19:00:00',
                'waktu_selesai' => '22:00:00',
                'status' => 'active',
            ]
        );

        // 6. Sesi Bermain Aktif (Hong Kong Mahjong)
        $sesi1 = SesiBermain::updateOrCreate(
            ['nama_sesi' => 'HK Championship 2026 — Sesi Siang (Sedayu City)'],
            [
                'tanggal_permainan' => now()->toDateString(),
                'waktu_mulai' => '10:00:00',
                'waktu_selesai' => '23:59:00',
                'status' => 'ongoing',
            ]
        );

        $sesi2 = SesiBermain::updateOrCreate(
            ['nama_sesi' => 'Liga Komunitas Hong Kong Style — Sesi Malam'],
            [
                'tanggal_permainan' => now()->toDateString(),
                'waktu_mulai' => '19:00:00',
                'waktu_selesai' => '23:59:00',
                'status' => 'pending',
            ]
        );

        // 7. Event 17 ("Test case" di Game House untuk Uji Coba Alokasi Meja)
        $eventTestCase = Event::firstOrNew(['id' => 17]);
        $eventTestCase->id = 17;
        $eventTestCase->nama_event = 'Test case';
        $eventTestCase->deskripsi = 'Sesi Pertandingan Khusus Event Komunitas Standar Hong Kong Style.';
        $eventTestCase->tanggal_event = '2026-11-23';
        $eventTestCase->waktu_mulai = '13:00:00';
        $eventTestCase->waktu_selesai = '18:00:00';
        $eventTestCase->status = 'active';
        $eventTestCase->venue_id = $venueGameHouse->id;
        $eventTestCase->jenis_event = 'Event';
        $eventTestCase->biaya = 150000;
        $eventTestCase->kuota = 12;
        $eventTestCase->save();

        // Meja 01 Game House untuk Event 17
        $meja1GameHouse = Meja::where('venue_id', $venueGameHouse->id)
            ->where('nomor_meja', 'like', '%01%')
            ->first();

        // Cari Player Amanda, Denis, Rendy
        $amandaPlayer = Player::whereHas('user', fn($q) => $q->where('email', 'amanda.wijaya@mahjongyuks.id'))->first();
        $denisPlayer = Player::whereHas('user', fn($q) => $q->where('email', 'denis.hendri@mahjongyuks.id'))->first();
        $rendyPlayer = Player::whereHas('user', fn($q) => $q->where('email', 'rendy.tanaka@mahjongyuks.id'))->first();

        if ($meja1GameHouse && $amandaPlayer && $denisPlayer && $rendyPlayer) {
            // Reservasi Meja 01: Amanda (Pei/Utara), Denis (Sha/Barat), Rendy (Ton/Timur)
            // Meninggalkan Nan (Selatan) kosong untuk Kevin Sanjaya (terisi 3 dari 4 pemain)
            $bookingsData = [
                ['player' => $amandaPlayer, 'kursi' => 'pei', 'kode' => 'MJY-NOV-881'],
                ['player' => $denisPlayer, 'kursi' => 'sha', 'kode' => 'MJY-NOV-882'],
                ['player' => $rendyPlayer, 'kursi' => 'ton', 'kode' => 'MJY-NOV-883'],
            ];

            foreach ($bookingsData as $bData) {
                $pemesanan = Pemesanan::updateOrCreate(
                    ['kode_booking' => $bData['kode']],
                    [
                        'player_id' => $bData['player']->id,
                        'meja_id' => $meja1GameHouse->id,
                        'tanggal_pemesanan' => '2026-11-23',
                        'tanggal_main' => '2026-11-23',
                        'waktu_mulai' => '13:00:00',
                        'waktu_selesai' => '18:00:00',
                        'jumlah_pemain' => 1,
                        'durasi_jam' => 5,
                        'jenis_pemesanan' => 'Competitive',
                        'status_pemesanan' => 'confirmed',
                    ]
                );

                DetailPemesanan::updateOrCreate(
                    [
                        'pemesanan_id' => $pemesanan->id,
                        'player_id' => $bData['player']->id,
                    ],
                    [
                        'posisi_kursi' => $bData['kursi'],
                        'status_kehadiran' => 'hadir',
                    ]
                );

                Pembayaran::updateOrCreate(
                    ['pemesanan_id' => $pemesanan->id],
                    [
                        'tanggal_pembayaran' => '2026-11-23',
                        'jumlah' => 150000,
                        'metode_pembayaran' => 'bank_transfer',
                        'status' => 'paid',
                    ]
                );
            }
        }

        // 8. Materi Promosi & Kolaborasi Resmi MahjongYuks
        $this->call(PromosiSeeder::class);
    }
}
