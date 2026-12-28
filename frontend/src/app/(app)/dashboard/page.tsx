'use client';

import React, { useState, useEffect } from 'react';
import ApiClient from '@/lib/api';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import PlayerPromoShowcase from '@/components/dashboard/PlayerPromoShowcase';
import {
  History,
  Ticket,
  TrendingUp,
  Award,
  ShieldCheck,
  CheckCircle,
  X,
  BookOpen,
  Building2,
  Trophy,
  Calendar,
  Info,
  Check
} from 'lucide-react';
import '@/components/landing/landing.css';
import './dashboard.css';
import { normalizeKemahiran, KEMAHIRAN_MAP } from '@/lib/kemahiran';

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useAuth();

  // Proteksi Route Pemain: Jika role adalah Admin, arahkan langsung ke Admin Dashboard
  useEffect(() => {
    const savedUser = ApiClient.getUser();
    if (savedUser && savedUser.role === 'admin') {
      router.push('/admin/dashboard');
    }
  }, [router]);

  const [activeNav, setActiveNav] = useState('dashboard');
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showRulebookModal, setShowRulebookModal] = useState(false);
  const [showPartnershipModal, setShowPartnershipModal] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [selectedVenue, setSelectedVenue] = useState<string>('Mahjong Lounge Senopati');

  // ── LEADERBOARD, BOOKINGS & RECENT ACTIVITIES ──
  const [liveLeaderboard, setLiveLeaderboard] = useState<any[]>([]);
  const [recentActivities, setRecentActivities] = useState<any[]>([]);
  const [activeBookingsCount, setActiveBookingsCount] = useState<number>(0);

  useEffect(() => {
    ApiClient.getLeaderboard({ limit: 5 }).then((res) => {
      if (res.success && res.data && res.data.length > 0) {
        setLiveLeaderboard(res.data);
      }
    }).catch(() => {});

    ApiClient.getMyGameHistory().then((res) => {
      if (res.success && res.data && res.data.history) {
        setRecentActivities(res.data.history.slice(0, 4));
      }
    }).catch(() => {});

    ApiClient.getMyBookings().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        const active = res.data.filter(
          (b) => b.status_pemesanan !== 'cancelled' && b.status_pemesanan !== 'dibatalkan'
        ).length;
        setActiveBookingsCount(active);
      }
    }).catch(() => {});
  }, []);

  const currentUserEntry = liveLeaderboard.find((p) => p.user_id === user?.id);
  const userPoints = currentUserEntry ? (currentUserEntry.eloRating ?? 0) : (user?.points ?? 0);

  const userName = user?.nama || 'Pemain';
  const kemahiranLevel = normalizeKemahiran(user?.kemahiran || user?.dan_rank);
  const kemahiranDetail = KEMAHIRAN_MAP[kemahiranLevel];

  const handleOpenBooking = () => {
    setShowBookingModal(true);
  };

  const handleScrollToLeaderboard = () => {
    const el = document.getElementById('leaderboard-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const confirmBooking = () => {
    setBookingSuccess(true);
    setTimeout(() => {
      setBookingSuccess(false);
      setShowBookingModal(false);
    }, 1500);
  };

  return (
    <div className="db-root">
      {/* ── MAIN DASHBOARD CONTENT ── */}
      <main className="db-page-content">
        <div className="db-container">
          <div className="db-content-stack">
            
            {/* ── A. Welcome Section & Informasi Profil Singkat (Hero Profile Card) ── */}
            <section className="db-hero-card" aria-labelledby="db-hero-heading">
              {/* Garis Aksen Emas Gradasi di Tepi Atas */}
              <div className="db-hero-top-accent" aria-hidden="true" />

              {/* Sisi Kiri: Identitas (Avatar, Label ID, Sapaan, Deskripsi, Badge Kemahiran) */}
              <div className="db-hero-identity">
                <div
                  className="db-hero-avatar-ring"
                  role="img"
                  aria-label={`Avatar profil ${userName}`}
                >
                  <div className="db-hero-avatar">
                    {user?.avatar_url && !user.avatar_url.includes('avatar_kevin') ? (
                      <img
                        src={user.avatar_url}
                        alt={userName}
                        className="db-hero-avatar-img"
                      />
                    ) : (
                      <span className="db-hero-avatar-initial" aria-hidden="true">
                        {(user?.handle || userName || 'P').replace(/^@/, '').trim().charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="db-hero-text-wrap">
                  <div className="db-hero-eyebrow">
                    <span>ID PEMAIN #{user?.id || '2'}</span>
                    <span className="db-hero-eyebrow-dot" aria-hidden="true">•</span>
                    <span>ATLET RESMI MAHJONGYUKS</span>
                  </div>

                  <h1 id="db-hero-heading" className="db-hero-title">
                    <span className="db-hero-name" title={userName}>
                      Halo, {userName.split(' ')[0]}!
                    </span>
                  </h1>

                  <p className="db-hero-desc">
                    Selamat datang di pusat ringkasan akun Anda. Pantau informasi profil, status keanggotaan, kemahiran bermain, dan riwayat aktivitas akun.
                  </p>

                  {/* Badge Kemahiran di Bawah Deskripsi */}
                  <div className="db-hero-badge-wrap">
                    <div className="db-hero-kemahiran-badge">
                      <Award size={15} className="db-hero-kemahiran-icon" aria-hidden="true" />
                      <span className="db-hero-kemahiran-text">
                        Kemahiran: {kemahiranDetail.level}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sisi Kanan: Dekorasi Bersih (CSS/SVG Lingkaran Konsentris & Watermark) */}
              <div className="db-hero-decor" aria-hidden="true">
                <div className="db-hero-circle db-hero-circle-1" />
                <div className="db-hero-circle db-hero-circle-2" />
                <div className="db-hero-circle db-hero-circle-3" />
                <div className="db-hero-glow" />
                <svg className="db-hero-mahjong-watermark" viewBox="0 0 72 96" fill="none" stroke="currentColor">
                  <rect x="2" y="2" width="68" height="92" rx="10" strokeWidth="2" strokeDasharray="4 4" />
                  <rect x="8" y="8" width="56" height="80" rx="6" strokeWidth="1.5" />
                  <path d="M36 20 V76 M20 34 H52 M20 54 H52" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </div>
            </section>

            {/* ── B. Ringkasan Statistik (4 Kartu Berdasarkan Data Nyata) ── */}
            <div className="db-metrics-grid">
              
              {/* Card 1: Status Akun */}
              <div className="db-metric-card">
                <div className="db-metric-top">
                  <span className="db-metric-label">Status Akun</span>
                  <div className="db-metric-icon">
                    <ShieldCheck size={16} />
                  </div>
                </div>
                <div className="db-metric-val-row">
                  <span className="db-metric-num" style={{ fontSize: '18px' }}>
                    {user?.role === 'player' ? 'Pemain Aktif' : 'Aktif'}
                  </span>
                </div>
                <div className="db-metric-footer">
                  <span className="db-metric-tag" style={{ color: '#2D6A4F' }}>
                    ● Anggota Terverifikasi
                  </span>
                  <span>Akun Resmi</span>
                </div>
              </div>

              {/* Card 2: Tingkat Kemahiran (Hanya 3 Kategori Resmi) */}
              <div className="db-metric-card">
                <div className="db-metric-top">
                  <span className="db-metric-label">Tingkat Kemahiran</span>
                  <div className="db-metric-icon db-metric-icon-gold">
                    <Award size={16} />
                  </div>
                </div>
                <div className="db-metric-val-row">
                  <span className="db-metric-num">{kemahiranDetail.level}</span>
                </div>
                <div className="db-metric-footer" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}>
                  <span style={{ fontSize: '11px', color: '#5A675E', lineHeight: '1.35' }}>
                    {kemahiranDetail.deskripsi}
                  </span>
                </div>
              </div>

              {/* Card 3: Total Poin Rating */}
              <div className="db-metric-card">
                <div className="db-metric-top">
                  <span className="db-metric-label">Total Poin Rating</span>
                  <div className="db-metric-icon">
                    <TrendingUp size={16} />
                  </div>
                </div>
                <div className="db-metric-val-row">
                  <span className="db-metric-num">
                    {userPoints.toLocaleString()}
                  </span>
                  <span className="db-metric-unit" style={{ color: '#183629', fontWeight: 700 }}>PTS</span>
                </div>
                <div className="db-metric-footer">
                  <span className="db-metric-tag">
                    Rating Turnamen
                  </span>
                  <span style={{ color: '#15803D', fontWeight: 600 }}>
                    Resmi MahjongYuks
                  </span>
                </div>
              </div>

              {/* Card 4: Pemesanan Meja */}
              <div className="db-metric-card">
                <div className="db-metric-top">
                  <span className="db-metric-label">Pemesanan Meja</span>
                  <div className="db-metric-icon">
                    <Ticket size={16} />
                  </div>
                </div>
                <div className="db-metric-val-row">
                  <span className="db-metric-num" style={{ fontSize: '18px' }}>
                    {activeBookingsCount} Sesi
                  </span>
                  <span className="db-metric-unit">Aktif</span>
                </div>
                <div className="db-metric-footer">
                  <span className="db-metric-tag">Sesi Bermain</span>
                  <span style={{ color: activeBookingsCount > 0 ? '#15803D' : '#5A675E', fontWeight: activeBookingsCount > 0 ? 600 : 500 }}>
                    {activeBookingsCount > 0 ? 'Reservasi Terdaftar' : 'Belum Ada Reservasi'}
                  </span>
                </div>
              </div>

            </div>

            {/* ── B2. Menu & Etalase Iklan Promosi Penjualan MahjongYuks ── */}
            <PlayerPromoShowcase />

            {/* ── C. Aktivitas Terbaru (Log Aktivitas & Riwayat) ── */}
            <section>
              <div className="db-section-header">
                <div>
                  <div className="db-section-subtitle">Log Aktivitas</div>
                  <h2 className="db-section-title">Aktivitas Terbaru</h2>
                </div>
                <Link href="/game-history" className="db-panel-link">
                  Riwayat Saya ›
                </Link>
              </div>

              <div className="db-activity-card" style={{ padding: recentActivities.length > 0 ? '16px' : undefined }}>
                {recentActivities.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {recentActivities.map((act) => (
                      <div
                        key={act.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '12px 16px',
                          borderRadius: '8px',
                          backgroundColor: '#F8FAF8',
                          border: '1px solid #E6ECE8',
                          gap: '12px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '8px',
                            backgroundColor: act.peringkat === 1 ? '#FEF3C7' : '#EBF4F0',
                            border: act.peringkat === 1 ? '1px solid #FDE68A' : '1px solid #D7E6DB',
                            color: act.peringkat === 1 ? '#B45309' : '#183629',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '13px',
                            fontWeight: 800,
                            flexShrink: 0,
                          }}>
                            {act.peringkat === 1 ? (
                              <Trophy size={16} color="#B45309" strokeWidth={2.4} />
                            ) : (
                              `#${act.peringkat}`
                            )}
                          </div>
                          <div>
                            <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#141A17' }}>
                              {act.match_name}
                            </div>
                            <div style={{ fontSize: '11.5px', color: '#5A675E', marginTop: '2px' }}>
                              {act.catatan_wasit || act.event_name || 'Pertandingan Selesai'}
                            </div>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{
                            fontSize: '13.5px',
                            fontWeight: 800,
                            color: act.skor > 0 ? '#16A34A' : '#5A675E',
                          }}>
                            {act.skor > 0 ? `+${act.skor} PTS` : `${act.skor} PTS`}
                          </div>
                          <div style={{ fontSize: '10.5px', color: '#78807B', marginTop: '2px' }}>
                            {new Date(act.tanggal).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="db-empty-state">
                    <div className="db-empty-icon-wrap">
                      <History size={26} />
                    </div>
                    <h4 className="db-empty-title">Belum Ada Riwayat Aktivitas</h4>
                    <p className="db-empty-desc">
                      Anda belum memiliki reservasi meja aktif atau riwayat pertandingan baru. Seluruh aktivitas pemesanan meja dan riwayat sesi bermain Anda akan tercatat secara otomatis di sini.
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* ── D. Klasemen Komunitas (Leaderboard Section) ── */}
            <div id="leaderboard-section" className="db-panel-card">
              <div className="db-panel-header">
                <div>
                  <div className="db-section-subtitle">Musim Gugur (Autumn 2025)</div>
                  <h2 className="db-panel-title">Top 5 Leaderboard Komunitas</h2>
                </div>
                <Link
                  href="/leaderboard"
                  className="db-panel-link"
                >
                  Seluruh Klasemen ›
                </Link>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {liveLeaderboard.length > 0 ? (
                  liveLeaderboard.map((player, idx) => {
                    const rank = idx + 1;
                    const isCurrentUser = player.user_id === user?.id;
                    const rankColors: Record<number, string> = { 1: 'gold', 2: 'silver', 3: 'bronze' };
                    return (
                      <div key={player.id || rank} className={`db-rank-row${isCurrentUser ? ' current-user' : ''}`}>
                        <div className="db-rank-left">
                          <div className={`db-rank-num${rank === 1 ? ' gold' : ''}`}>{rank}</div>
                          <div
                            className="db-rank-avatar"
                            style={{
                              backgroundColor: isCurrentUser ? '#0F231B' : '#183629',
                              border: isCurrentUser ? '1.5px solid #E2BC55' : '1px solid rgba(226, 188, 85, 0.4)',
                              color: '#E2BC55',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '13px',
                              fontWeight: 800,
                            }}
                          >
                            {player.initials || (player.name || player.nama || 'P').trim().charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="db-rank-player-name">
                              {player.name || player.nama || 'Unknown'}{isCurrentUser ? ' (Anda) ' : ' '}
                              <span style={{ fontSize: '10.5px', color: isCurrentUser ? '#A3E6C5' : '#78807B', textTransform: 'capitalize', fontWeight: 600 }}>
                                • {player.tingkat_kemahiran || player.kemahiran || 'Intermediate'}
                              </span>
                            </div>
                            <div className="db-rank-sub">{player.totalMatches || 0} Sesi Bermain</div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className="db-rank-pts">{(player.eloRating || 0).toLocaleString()}</div>
                          <span style={{ fontSize: '9.5px', color: isCurrentUser ? '#D3DFD8' : '#78807B', fontWeight: 600 }}>PTS</span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <>
                    {/* Fallback: Rank 1 */}
                    <div className="db-rank-row">
                      <div className="db-rank-left">
                        <div className="db-rank-num gold">1</div>
                        <div className="db-rank-avatar">
                          <Image src="/assets/avatar_budi.png" alt="Budi" fill style={{ objectFit: 'cover' }} />
                        </div>
                        <div>
                          <div className="db-rank-player-name">Budi Pratama <span style={{ fontSize: '10px', color: '#78807B' }}>Advance</span></div>
                          <div className="db-rank-sub">Win Rate 0.0% • 0 Hanchan</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="db-rank-pts">0</div>
                        <span style={{ fontSize: '9.5px', color: '#78807B', fontWeight: 600 }}>PTS</span>
                      </div>
                    </div>

                    {/* Fallback: Rank 2 */}
                    <div className="db-rank-row">
                      <div className="db-rank-left">
                        <div className="db-rank-num">2</div>
                        <div className="db-rank-avatar">
                          <Image src="/assets/avatar_amanda.png" alt="Amanda" fill style={{ objectFit: 'cover' }} />
                        </div>
                        <div>
                          <div className="db-rank-player-name">Amanda Wijaya <span style={{ fontSize: '10px', color: '#78807B' }}>Advance</span></div>
                          <div className="db-rank-sub">Win Rate 0.0% • 0 Hanchan</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="db-rank-pts">0</div>
                        <span style={{ fontSize: '9.5px', color: '#78807B', fontWeight: 600 }}>PTS</span>
                      </div>
                    </div>

                    {/* Fallback: Rank 3 */}
                    <div className="db-rank-row">
                      <div className="db-rank-left">
                        <div className="db-rank-num">3</div>
                        <div className="db-rank-avatar">
                          <Image src="/assets/avatar_rendy.png" alt="Rendy" fill style={{ objectFit: 'cover' }} />
                        </div>
                        <div>
                          <div className="db-rank-player-name">Rendy Tanaka <span style={{ fontSize: '10px', color: '#78807B' }}>Advance</span></div>
                          <div className="db-rank-sub">Win Rate 0.0% • 0 Hanchan</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="db-rank-pts">0</div>
                        <span style={{ fontSize: '9.5px', color: '#78807B', fontWeight: 600 }}>PTS</span>
                      </div>
                    </div>

                    {/* Fallback: Rank 4 Current User */}
                    <div className="db-rank-row current-user">
                      <div className="db-rank-left">
                        <div className="db-rank-num">4</div>
                        <div
                          className="db-rank-avatar"
                          style={{
                            backgroundColor: '#0F231B',
                            border: '1.5px solid #E2BC55',
                            color: '#E2BC55',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '13px',
                            fontWeight: 800,
                          }}
                        >
                          {(user?.handle || userName || 'P').replace(/^@/, '').trim().charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="db-rank-player-name">{userName} (Anda) <span style={{ fontSize: '10px', color: '#A3E6C5' }}>{kemahiranDetail.level}</span></div>
                          <div className="db-rank-sub">Poin Musim Ini</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="db-rank-pts">{userPoints.toLocaleString()}</div>
                        <span style={{ fontSize: '9.5px', color: '#D3DFD8', fontWeight: 600 }}>PTS</span>
                      </div>
                    </div>

                    {/* Fallback: Rank 5 */}
                    <div className="db-rank-row">
                      <div className="db-rank-left">
                        <div className="db-rank-num">5</div>
                        <div className="db-rank-avatar">
                          <Image src="/assets/avatar_felicia.png" alt="Felicia" fill style={{ objectFit: 'cover' }} />
                        </div>
                        <div>
                          <div className="db-rank-player-name">Felicia Zhang <span style={{ fontSize: '10px', color: '#78807B' }}>Intermediate</span></div>
                          <div className="db-rank-sub">Win Rate 0.0% • 0 Hanchan</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="db-rank-pts">0</div>
                        <span style={{ fontSize: '9.5px', color: '#78807B', fontWeight: 600 }}>PTS</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

          </div>
        </div>
      </main>


      {/* ── 4. MODAL: PEMESANAN MEJA (DIPICU DARI HEADER MENU PEMESANAN) ── */}
      {showBookingModal && (
        <div className="db-modal-overlay">
          <div className="db-modal-box">
            <button
              type="button"
              onClick={() => setShowBookingModal(false)}
              className="db-modal-close"
              aria-label="Tutup modal"
            >
              <X size={18} />
            </button>

            {bookingSuccess ? (
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <CheckCircle size={52} color="#15803D" style={{ margin: '0 auto 12px' }} />
                <h3 style={{ fontSize: '19px', fontWeight: 800, color: '#141A17' }}>
                  Reservasi Meja Berhasil!
                </h3>
                <p style={{ fontSize: '13px', color: '#5A675E', marginTop: '6px' }}>
                  Tiket dan nomor kursi telah diterbitkan untuk venue {selectedVenue}.
                </p>
              </div>
            ) : (
              <div>
                <span className="landing-eyebrow" style={{ marginBottom: '8px', fontSize: '10px', padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Calendar size={12} strokeWidth={2.2} /> RESERVASI MEJA
                </span>

                <h3 style={{ fontSize: '19px', fontWeight: 800, color: '#141A17', marginTop: '6px' }}>
                  Pemesanan Sesi Bermain
                </h3>
                <p style={{ fontSize: '12.5px', color: '#5A675E', marginTop: '3px', marginBottom: '16px' }}>
                  Maksimal 4 pemain per meja berstandar Hong Kong Mahjong.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#4A524D', marginBottom: '6px' }}>
                      Pilih Venue
                    </label>
                    <select
                      value={selectedVenue}
                      onChange={(e) => setSelectedVenue(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #E4E0D8',
                        backgroundColor: '#FAF8F5',
                        fontSize: '13px',
                        outline: 'none'
                      }}
                    >
                      <option value="Mahjong Lounge Senopati">Mahjong Lounge Senopati (12 Meja Otomatis)</option>
                      <option value="Green Bamboo Club PIK">Green Bamboo Club PIK (16 Meja Standar)</option>
                      <option value="Bandung Tile Hub">Bandung Tile Hub (8 Meja)</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#4A524D', marginBottom: '6px' }}>
                      Pilih Meja Tersedia
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                      {['Meja 01', 'Meja 02', 'Meja 03', 'Meja 04'].map((table, i) => (
                        <div
                          key={table}
                          style={{
                            padding: '8px 4px',
                            textAlign: 'center',
                            borderRadius: '6px',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            backgroundColor: i === 2 ? '#183629' : '#FAF8F5',
                            color: i === 2 ? '#FFFFFF' : '#141A17',
                            border: i === 2 ? '1px solid #183629' : '1px solid #E4E0D8',
                            cursor: 'pointer'
                          }}
                        >
                          {table}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{
                    backgroundColor: '#FDF6E2',
                    border: '1px solid #F0E0AA',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    color: '#785A00',
                    lineHeight: '1.45',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px'
                  }}>
                    <Info size={15} color="#B45309" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>Status tagihan reservasi akan tercatat sebagai <strong>Pending</strong> untuk verifikasi kasir venue saat kedatangan.</span>
                  </div>

                  <button
                    type="button"
                    onClick={confirmBooking}
                    className="db-btn-primary"
                    style={{ width: '100%', justifyContent: 'center', marginTop: '6px' }}
                  >
                    Konfirmasi Pemesanan
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 5. MODAL: ATURAN RESMI WRC ── */}
      {showRulebookModal && (
        <div className="db-modal-overlay">
          <div className="db-modal-box">
            <button
              type="button"
              onClick={() => setShowRulebookModal(false)}
              className="db-modal-close"
              aria-label="Tutup modal"
            >
              <X size={18} />
            </button>
            <div style={{ textAlign: 'left' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#183629', marginBottom: '8px' }}>
                <BookOpen size={20} />
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#141A17', margin: 0 }}>
                  Ringkasan Aturan WRC 2025
                </h3>
              </div>
              <p style={{ fontSize: '12.5px', color: '#5A675E', marginBottom: '14px', lineHeight: 1.5 }}>
                Seluruh pertandingan resmi Mahjongyuks mengacu pada standar resmi Hong Kong Mahjong Style (HKOS).
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px', color: '#2B3830' }}>
                <div style={{ padding: '8px 12px', backgroundColor: '#FAF8F5', borderRadius: '6px', border: '1px solid #E4E0D8' }}>
                  <strong>Syarat Kemenangan (Hu):</strong> Minimal 3 Fan untuk sah menyatakan menang. Tangan di bawah 3 Fan tidak dapat menang.
                </div>
                <div style={{ padding: '8px 12px', backgroundColor: '#FAF8F5', borderRadius: '6px', border: '1px solid #E4E0D8' }}>
                  <strong>Batas Maksimum (Cap):</strong> Limit maksimal 10 Fan per kemenangan tangan.
                </div>
                <div style={{ padding: '8px 12px', backgroundColor: '#FAF8F5', borderRadius: '6px', border: '1px solid #E4E0D8' }}>
                  <strong>Tarik Sendiri (Zi Mo):</strong> Mengambil ubin kemenangan sendiri memberikan bonus +1 Fan.
                </div>
                <div style={{ padding: '8px 12px', backgroundColor: '#FAF8F5', borderRadius: '6px', border: '1px solid #E4E0D8' }}>
                  <strong>Struktur Tangan (13 Tiles):</strong> Setiap atlet memegang 13 keping kartu di tangan dan menang (Hu) saat melengkapinya menjadi 14 keping (4 set kombinasi + 1 pasang mata).
                </div>
                <div style={{ padding: '8px 12px', backgroundColor: '#FAF8F5', borderRadius: '6px', border: '1px solid #E4E0D8' }}>
                  <strong>Akumulasi Leaderboard:</strong> Poin mengacu pada tabel resmi Hong Kong Style (Half-Spicy / 半辣) yang langsung terakumulasi pada Klasemen Prestasi Atlet.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRulebookModal(false)}
                className="db-btn-primary"
                style={{ width: '100%', justifyContent: 'center', marginTop: '18px' }}
              >
                Tutup Panduan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 6. MODAL: PROGRAM KEMITRAAN VENUE ── */}
      {showPartnershipModal && (
        <div className="db-modal-overlay">
          <div className="db-modal-box">
            <button
              type="button"
              onClick={() => setShowPartnershipModal(false)}
              className="db-modal-close"
              aria-label="Tutup modal"
            >
              <X size={18} />
            </button>
            <div style={{ textAlign: 'left' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#183629', marginBottom: '8px' }}>
                <Building2 size={20} />
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#141A17', margin: 0 }}>
                  Kemitraan Venue &amp; Arena
                </h3>
              </div>
              <p style={{ fontSize: '12.5px', color: '#5A675E', marginBottom: '14px', lineHeight: 1.5 }}>
                Bergabunglah bersama jaringan venue Mahjong resmi terbesar di Indonesia dengan dukungan sistem otomatis modern.
              </p>
              <div style={{ padding: '12px', backgroundColor: '#FAF8F5', borderRadius: '6px', border: '1px solid #E4E0D8', fontSize: '12px', color: '#2B3830', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Check size={13} color="#183629" strokeWidth={2.5} />
                  <span>Integrasi POS &amp; Reservasi Realtime</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Check size={13} color="#183629" strokeWidth={2.5} />
                  <span>Pelatihan Wasit Berlisensi WRC</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Check size={13} color="#183629" strokeWidth={2.5} />
                  <span>Pasokan Meja Otomatis &amp; Sparepart Resmi</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Check size={13} color="#183629" strokeWidth={2.5} />
                  <span>Exposure Promosi ke Seluruh Atlet Komunitas</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPartnershipModal(false)}
                className="db-btn-primary"
                style={{ width: '100%', justifyContent: 'center', marginTop: '18px' }}
              >
                Hubungi Tim Partnership
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
