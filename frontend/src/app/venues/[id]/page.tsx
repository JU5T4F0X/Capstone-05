'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import {
  MapPin,
  Clock,
  ShieldCheck,
  Navigation,
  Sparkles,
  CheckCircle,
  ExternalLink,
  Calendar,
  AlertTriangle,
  RefreshCw,
  ArrowLeft,
  Layers,
} from 'lucide-react';
import LandingNavbar from '@/components/landing/LandingNavbar';
import ApiClient, { ApiVenue } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import '@/components/landing/landing.css';
import '../../events-venues/events-venues.css';

function computeOperatingStatus(jamBuka = '07:30', jamTutup = '21:30') {
  try {
    const now = new Date();
    const wibString = now.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
    const [curH, curM] = wibString.split(':').map(Number);
    const curTotal = curH * 60 + curM;

    const [openH, openM] = jamBuka.split(':').map(Number);
    const openTotal = openH * 60 + openM;

    const [closeH, closeM] = jamTutup.split(':').map(Number);
    const closeTotal = closeH * 60 + closeM;

    if (curTotal >= openTotal && curTotal < closeTotal) {
      return { isOpen: true, label: 'Sedang Buka Sekarang', color: '#16A34A', bg: '#ECFDF5', border: '#A7F3D0' };
    }
    return {
      isOpen: false,
      label: `Tutup • Buka Pukul ${jamBuka.replace(':', '.')} WIB`,
      color: '#D97706',
      bg: '#FFFBEB',
      border: '#FDE68A',
    };
  } catch {
    return { isOpen: true, label: 'Sedang Buka Sekarang', color: '#16A34A', bg: '#ECFDF5', border: '#A7F3D0' };
  }
}

export default function VenueDetailPage() {
  const params = useParams();
  const id = params?.id ? String(params.id) : '1';
  const { user } = useAuth();

  const [venue, setVenue] = useState<ApiVenue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchVenueDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ApiClient.getVenueById(id);
      if (res.success && res.data) {
        setVenue(res.data);
      } else {
        // Fallback: cari dari daftar semua venue jika endpoint detail gagal
        const listRes = await ApiClient.getVenues();
        if (listRes.success && Array.isArray(listRes.data)) {
          const matched = listRes.data.find((v) => String(v.id) === id);
          if (matched) {
            setVenue(matched);
          } else {
            setError('Lokasi venue tidak ditemukan di sistem.');
          }
        } else {
          setError('Gagal memuat detail lokasi venue.');
        }
      }
    } catch {
      setError('Gagal terhubung ke server untuk memuat detail lokasi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVenueDetail();
  }, [id]);

  const operatingStatus = useMemo(() => {
    if (!venue) return computeOperatingStatus('07:30', '21:30');
    return computeOperatingStatus(venue.jam_buka_raw || '07:30', venue.jam_tutup_raw || '21:30');
  }, [venue]);

  const mapsSearchUrl = useMemo(() => {
    if (venue?.maps_url) return venue.maps_url;
    if (venue?.alamat) {
      return `https://maps.google.com/?q=${encodeURIComponent(`${venue.nama_venue}, ${venue.alamat}`)}`;
    }
    return 'https://maps.google.com/?q=Jakarta';
  }, [venue]);

  const mapsEmbedUrl = useMemo(() => {
    if (venue?.latitude && venue?.longitude) {
      return `https://maps.google.com/maps?q=${venue.latitude},${venue.longitude}&t=&z=16&ie=UTF8&iwloc=&output=embed`;
    }
    const q = venue?.alamat
      ? encodeURIComponent(`${venue.nama_venue}, ${venue.alamat}`)
      : encodeURIComponent('Jakarta');
    return `https://maps.google.com/maps?q=${q}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  }, [venue]);

  const tableCount = venue?.jumlah_meja ?? venue?.mejas?.length ?? 0;

  return (
    <div className="ev-page-wrapper" style={{ backgroundColor: '#FAF8F5', minHeight: '100vh' }}>
      <LandingNavbar />

      {/* Hero Header */}
      <section className="ev-hero-section">
        <div className="ev-container">
          <nav aria-label="Breadcrumb" className="ev-breadcrumbs">
            <Link href={user ? '/dashboard' : '/'}>Beranda</Link>
            <span className="separator">/</span>
            <Link href="/events">Event &amp; Turnamen</Link>
            <span className="separator">/</span>
            <span className="current">{venue?.nama_venue || 'Profil Lokasi Venue'}</span>
          </nav>

          <h1 className="ev-hero-title">{venue?.nama_venue || 'Informasi Lokasi Venue'}</h1>
          <p className="ev-hero-subtitle">
            {venue?.deskripsi || 'Profil lengkap lokasi mitra resmi MahjongYuks beserta jadwal operasional, ketersediaan meja, dan petunjuk arah.'}
          </p>
        </div>
      </section>

      <main className="ev-container" style={{ flex: 1, padding: '32px 0 64px 0' }}>
        {loading && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="ev-skeleton" style={{ height: '320px', borderRadius: '16px' }} />
            <div className="ev-skeleton" style={{ height: '240px', borderRadius: '16px' }} />
          </div>
        )}

        {!loading && error && (
          <div className="ev-empty-box">
            <AlertTriangle size={40} color="#DC2626" style={{ margin: '0 auto 12px' }} />
            <h3 className="ev-empty-title">Informasi Lokasi Tidak Tersedia</h3>
            <p className="ev-empty-desc">{error}</p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '14px' }}>
              <button type="button" onClick={fetchVenueDetail} className="ev-empty-reset-btn">
                <RefreshCw size={15} />
                <span>Coba Lagi</span>
              </button>
              <Link href="/events" className="ev-btn-detail">
                <ArrowLeft size={15} />
                <span>Kembali ke Event</span>
              </Link>
            </div>
          </div>
        )}

        {!loading && !error && venue && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
            {/* Top Overview Card */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E4E0D8',
              overflow: 'hidden',
              boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            }}>
              {/* Foto Venue */}
              <div style={{ position: 'relative', minHeight: '300px', backgroundColor: '#183629' }}>
                <Image
                  src={venue.foto || (venue.nama_venue.toLowerCase().includes('senopati') ? '/assets/venue_senopati.jpg' : '/assets/mahjong_parlor_players.jpg')}
                  alt={venue.nama_venue}
                  fill
                  style={{ objectFit: 'cover' }}
                />
              </div>

              {/* Informasi Utama Lokasi */}
              <div style={{ padding: '28px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '20px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                    <span style={{
                      fontSize: '11.5px',
                      fontWeight: 700,
                      padding: '4px 10px',
                      borderRadius: '6px',
                      backgroundColor: operatingStatus.bg,
                      color: operatingStatus.color,
                      border: `1px solid ${operatingStatus.border}`,
                    }}>
                      ● {operatingStatus.label}
                    </span>
                    <span style={{
                      fontSize: '11.5px',
                      fontWeight: 700,
                      padding: '4px 10px',
                      borderRadius: '6px',
                      backgroundColor: '#EBF6EE',
                      color: '#004F27',
                      border: '1px solid #B5D4C2',
                    }}>
                      Venue Resmi MahjongYuks
                    </span>
                  </div>

                  <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#111E18', margin: '0 0 12px 0' }}>
                    {venue.nama_venue}
                  </h2>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13.5px', color: '#374151' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                      <MapPin size={18} color="#004F27" style={{ marginTop: '2px', flexShrink: 0 }} />
                      <div>
                        <div style={{ fontWeight: 700, color: '#111E18' }}>Alamat Lengkap</div>
                        <div>{venue.alamat}</div>
                        {venue.kota_kecamatan && (
                          <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '2px' }}>{venue.kota_kecamatan}</div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                      <Clock size={18} color="#004F27" style={{ marginTop: '2px', flexShrink: 0 }} />
                      <div>
                        <div style={{ fontWeight: 700, color: '#111E18' }}>Jam Operasional</div>
                        <div>{venue.jam_buka || '07.30 - 21.30 WIB (Setiap Hari)'}</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                      <Layers size={18} color="#004F27" style={{ marginTop: '2px', flexShrink: 0 }} />
                      <div>
                        <div style={{ fontWeight: 700, color: '#111E18' }}>Kapasitas Meja</div>
                        <div>{tableCount} Meja Aktif (Maks. 4 Pemain per Meja)</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', paddingTop: '14px', borderTop: '1px solid #F0ECE4' }}>
                  <Link
                    href={`/pemesanan?venue_id=${venue.id}&venue=${encodeURIComponent(venue.nama_venue)}`}
                    className="ev-btn-detail"
                    style={{ backgroundColor: '#183629', color: '#FAF8F5', padding: '10px 18px', fontSize: '13.5px' }}
                  >
                    <Calendar size={15} />
                    <span>Pesan Meja di Lokasi Ini</span>
                  </Link>
                  <a
                    href={mapsSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ev-empty-reset-btn"
                    style={{ padding: '10px 16px', fontSize: '13.5px', textDecoration: 'none' }}
                  >
                    <Navigation size={15} />
                    <span>Buka di Google Maps</span>
                    <ExternalLink size={13} />
                  </a>
                </div>
              </div>
            </div>

            {/* Fasilitas Venue */}
            {venue.fasilitas && venue.fasilitas.length > 0 && (
              <section style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E4E0D8', padding: '28px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#B8860B', marginBottom: '6px' }}>
                  <Sparkles size={14} />
                  <span>FASILITAS VENUE</span>
                </div>
                <h3 style={{ fontSize: '19px', fontWeight: 800, color: '#111E18', margin: '0 0 16px 0' }}>
                  Fasilitas di {venue.nama_venue}
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                  {venue.fasilitas.map((fas, idx) => (
                    <div key={idx} style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      backgroundColor: '#FAF8F5',
                      border: '1px solid #E8E3D9',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: '#183629',
                    }}>
                      <CheckCircle size={16} color="#16A34A" style={{ flexShrink: 0 }} />
                      <span>{fas}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Peta Lokasi Google Maps */}
            <section style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E4E0D8', padding: '28px' }}>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#111E18', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={18} color="#004F27" />
                <span>Peta Lokasi {venue.nama_venue}</span>
              </h3>
              <div style={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid #D7E6DB', height: '340px' }}>
                <iframe
                  title={`Google Maps ${venue.nama_venue}`}
                  src={mapsEmbedUrl}
                  width="100%"
                  height="100%"
                  style={{ border: 0 }}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
