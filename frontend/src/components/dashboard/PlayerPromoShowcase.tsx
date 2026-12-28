'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Megaphone,
  Ticket,
  Calendar,
  MapPin,
  Phone,
  RotateCcw,
  AlertTriangle,
  Eye,
  X,
} from 'lucide-react';
import { ApiPromosi } from '@/lib/api';
import { usePromotions } from '@/hooks/usePromotions';

export default function PlayerPromoShowcase() {
  const { promotions, loading, error, reload } = usePromotions({
    includeInactive: false,
  });

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPromo, setSelectedPromo] = useState<ApiPromosi | null>(null);

  useEffect(() => {
    if (!selectedPromo) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedPromo(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedPromo]);

  const availableCategories = useMemo(() => {
    return Array.from(
      new Set(promotions.map((p) => p.kategori).filter(Boolean))
    );
  }, [promotions]);

  const visiblePromotions = useMemo(() => {
    if (selectedCategory === 'all') {
      return promotions;
    }
    return promotions.filter((p) => p.kategori === selectedCategory);
  }, [promotions, selectedCategory]);

  const featuredPromo = visiblePromotions[0] ?? null;
  const companionPromos = visiblePromotions.slice(1);

  return (
    <section
      id="iklan-promosi-section"
      className="db-promo-section"
      aria-labelledby="db-promo-heading"
    >
      {/* Header Section di Dashboard Pemain */}
      <div className="db-section-header db-promo-header-row">
        <div>
          <div className="db-section-subtitle">Penawaran Resmi &amp; Kolaborasi Mitra</div>
          <h2 id="db-promo-heading" className="db-section-title">
            Iklan &amp; Promosi Spesial
          </h2>
        </div>

        <button
          type="button"
          onClick={reload}
          disabled={loading}
          className="db-btn-secondary db-promo-refresh-btn"
        >
          <RotateCcw size={14} aria-hidden="true" />
          <span>{loading ? 'Memuat...' : 'Segarkan Promo'}</span>
        </button>
      </div>

      {/* Filter Kategori Langsung di Dashboard */}
      {availableCategories.length > 1 && (
        <div
          className="db-promo-filter-row"
          role="tablist"
          aria-label="Filter kategori promosi"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
            className={`db-promo-filter-tab ${selectedCategory === 'all' ? 'active' : ''}`}
          >
            Semua Penawaran ({promotions.length})
          </button>
          {availableCategories.map((cat) => {
            const count = promotions.filter((p) => p.kategori === cat).length;
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedCategory(cat)}
                className={`db-promo-filter-tab ${isSelected ? 'active' : ''}`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* State 1: Loading */}
      {loading ? (
        <div className="db-promo-state-box" role="status" aria-live="polite">
          <div className="db-promo-state-title">
            Memuat program promosi &amp; kolaborasi resmi MahjongYuks...
          </div>
          <p className="db-promo-state-desc">
            Menyinkronkan poster penawaran aktif dan kuota voucher mitra F&amp;B.
          </p>
        </div>
      ) : error ? (
        /* State 2: Error */
        <div className="db-promo-state-box db-promo-state-error" role="alert">
          <AlertTriangle size={26} color="#B91C1C" aria-hidden="true" />
          <div className="db-promo-state-title">
            Daftar Promosi Belum Dapat Dimuat
          </div>
          <p className="db-promo-state-desc">
            {error} Silakan muat ulang untuk mencoba kembali.
          </p>
          <button
            type="button"
            onClick={reload}
            className="db-btn-primary db-promo-cta-btn"
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Muat Ulang Penawaran</span>
          </button>
        </div>
      ) : !featuredPromo ? (
        /* State 3: Empty */
        <div className="db-promo-state-box">
          <div className="db-empty-icon-wrap">
            <Megaphone size={24} aria-hidden="true" />
          </div>
          <div className="db-promo-state-title">
            {selectedCategory !== 'all'
              ? `Belum Ada Promo Aktif pada Kategori ${selectedCategory}`
              : 'Belum Ada Program Promosi Aktif Saat Ini'}
          </div>
          <p className="db-promo-state-desc">
            {selectedCategory !== 'all'
              ? 'Pilih tab Semua Penawaran untuk melihat kolaborasi mitra lainnya.'
              : 'Seluruh promo bundling F&B dan sesi spesial berikutnya akan tampil di sini segera setelah dijadwalkan oleh tim MahjongYuks.'}
          </p>
          {selectedCategory !== 'all' ? (
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="db-btn-secondary db-promo-cta-btn"
            >
              Tampilkan Semua Penawaran
            </button>
          ) : (
            <Link href="/jadwal" className="db-btn-primary db-promo-cta-btn">
              Lihat Jadwal Sesi Reguler
            </Link>
          )}
        </div>
      ) : (
        <div className="db-promo-layout">
          {/* 1. FEATURED SPOTLIGHT BANNER (Promosi Prioritas Utama #1) */}
          <article className="db-promo-spotlight">
            <button
              type="button"
              onClick={() => setSelectedPromo(featuredPromo)}
              className="db-promo-spotlight-poster-btn"
              aria-label={`Perbesar poster promosi ${featuredPromo.judul}`}
            >
              <img
                src={featuredPromo.poster}
                alt={`Poster ${featuredPromo.judul}`}
                width={400}
                height={500}
                fetchPriority="high"
                className="db-promo-poster-img"
              />
              <span className="db-promo-zoom-chip">
                <Eye size={13} aria-hidden="true" />
                <span>Lihat Poster Penuh</span>
              </span>
            </button>

            <div className="db-promo-spotlight-content">
              <div className="db-promo-meta-top">
                <span className="db-promo-cat-tag">{featuredPromo.kategori}</span>
                {featuredPromo.mitra && (
                  <span className="db-promo-partner-text">
                    Kolaborasi: {featuredPromo.mitra}
                  </span>
                )}
              </div>

              <h3 className="db-promo-spotlight-title">{featuredPromo.judul}</h3>

              {featuredPromo.harga_promo && (
                <div className="db-promo-spotlight-price">
                  {featuredPromo.harga_promo}
                </div>
              )}

              {featuredPromo.benefit_voucher && (
                <div className="db-promo-voucher-box">
                  <Ticket size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span>{featuredPromo.benefit_voucher}</span>
                </div>
              )}

              {featuredPromo.deskripsi && (
                <p className="db-promo-spotlight-desc">{featuredPromo.deskripsi}</p>
              )}

              <div className="db-promo-details-list">
                {featuredPromo.jadwal_promo && (
                  <div className="db-promo-detail-item">
                    <Calendar size={15} aria-hidden="true" />
                    <span>{featuredPromo.jadwal_promo}</span>
                  </div>
                )}
                {featuredPromo.lokasi && (
                  <div className="db-promo-detail-item">
                    <MapPin size={15} aria-hidden="true" />
                    <span>{featuredPromo.lokasi}</span>
                  </div>
                )}
                {featuredPromo.kontak_rsvp && (
                  <div className="db-promo-detail-item">
                    <Phone size={15} aria-hidden="true" />
                    <span>RSVP Resmi: {featuredPromo.kontak_rsvp}</span>
                  </div>
                )}
              </div>

              <div className="db-promo-actions-row">
                <Link
                  href={featuredPromo.cta_url || '/pemesanan'}
                  className="db-promo-btn-gold"
                >
                  {featuredPromo.cta_label || 'Reservasi Sekarang'}
                </Link>

                {featuredPromo.whatsapp_url && (
                  <a
                    href={featuredPromo.whatsapp_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="db-promo-btn-outline-light"
                  >
                    <Phone size={14} aria-hidden="true" />
                    <span>RSVP via WhatsApp</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedPromo(featuredPromo)}
                  className="db-promo-btn-outline-light"
                >
                  <Eye size={14} aria-hidden="true" />
                  <span>Detail Poster</span>
                </button>
              </div>
            </div>
          </article>

          {/* 2. COMPANION SHOWCASE GRID (Promosi Pendamping #2, #3, dst.) */}
          {companionPromos.length > 0 && (
            <div className="db-promo-companion-grid">
              {companionPromos.map((promo) => (
                <article key={promo.id} className="db-promo-card">
                  <button
                    type="button"
                    onClick={() => setSelectedPromo(promo)}
                    className="db-promo-card-poster-btn"
                    aria-label={`Perbesar poster promosi ${promo.judul}`}
                  >
                    <img
                      src={promo.poster}
                      alt={`Poster ${promo.judul}`}
                      width={320}
                      height={400}
                      loading="lazy"
                      className="db-promo-poster-img"
                    />
                  </button>

                  <div className="db-promo-card-body">
                    <div className="db-promo-card-top">
                      <span className="db-promo-card-cat">{promo.kategori}</span>
                      {promo.harga_promo && (
                        <span className="db-promo-card-price">{promo.harga_promo}</span>
                      )}
                    </div>

                    <h3 className="db-promo-card-title">{promo.judul}</h3>

                    {promo.mitra && (
                      <div className="db-promo-card-partner">{promo.mitra}</div>
                    )}

                    {promo.benefit_voucher && (
                      <div className="db-promo-card-voucher">
                        <Ticket size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                        <span>{promo.benefit_voucher}</span>
                      </div>
                    )}

                    <div className="db-promo-card-meta">
                      {promo.jadwal_promo && (
                        <div className="db-promo-card-meta-row">
                          <Calendar size={13} aria-hidden="true" />
                          <span>{promo.jadwal_promo}</span>
                        </div>
                      )}
                      {promo.lokasi && (
                        <div className="db-promo-card-meta-row">
                          <MapPin size={13} aria-hidden="true" />
                          <span>{promo.lokasi}</span>
                        </div>
                      )}
                    </div>

                    <div className="db-promo-card-actions">
                      <Link
                        href={promo.cta_url || '/pemesanan'}
                        className="db-btn-primary db-promo-cta-btn"
                      >
                        {promo.cta_label || 'Reservasi Sekarang'}
                      </Link>

                      {promo.whatsapp_url ? (
                        <a
                          href={promo.whatsapp_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="db-btn-secondary db-promo-cta-btn"
                        >
                          <Phone size={13} aria-hidden="true" />
                          <span>RSVP</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedPromo(promo)}
                          className="db-btn-secondary db-promo-cta-btn"
                        >
                          <Eye size={13} aria-hidden="true" />
                          <span>Poster</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* LIGHTBOX DETAIL MODAL (Dapat ditutup dengan tombol Escape atau Klik Luar) */}
      {selectedPromo && (
        <div
          className="db-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="db-promo-lightbox-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedPromo(null);
            }
          }}
        >
          <div className="db-modal-box db-promo-lightbox-box">
            <button
              type="button"
              onClick={() => setSelectedPromo(null)}
              className="db-modal-close"
              aria-label="Tutup detail promosi"
            >
              <X size={18} aria-hidden="true" />
            </button>

            <div className="db-promo-lightbox-grid">
              <div className="db-promo-lightbox-poster-wrap">
                <img
                  src={selectedPromo.poster}
                  alt={`Poster lengkap ${selectedPromo.judul}`}
                  width={440}
                  height={550}
                  className="db-promo-lightbox-img"
                />
              </div>

              <div className="db-promo-lightbox-info">
                <span className="db-promo-card-cat">{selectedPromo.kategori}</span>

                <h3 id="db-promo-lightbox-title" className="db-promo-lightbox-title">
                  {selectedPromo.judul}
                </h3>

                {selectedPromo.mitra && (
                  <div className="db-promo-card-partner">
                    Mitra Kolaborasi: {selectedPromo.mitra}
                  </div>
                )}

                {selectedPromo.harga_promo && (
                  <div className="db-promo-lightbox-price">
                    {selectedPromo.harga_promo}
                  </div>
                )}

                {selectedPromo.benefit_voucher && (
                  <div className="db-promo-card-voucher">
                    <Ticket size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                    <span>{selectedPromo.benefit_voucher}</span>
                  </div>
                )}

                {selectedPromo.deskripsi && (
                  <p className="db-promo-lightbox-desc">{selectedPromo.deskripsi}</p>
                )}

                <div className="db-promo-card-meta">
                  {selectedPromo.jadwal_promo && (
                    <div className="db-promo-card-meta-row">
                      <Calendar size={14} aria-hidden="true" />
                      <span>{selectedPromo.jadwal_promo}</span>
                    </div>
                  )}
                  {selectedPromo.lokasi && (
                    <div className="db-promo-card-meta-row">
                      <MapPin size={14} aria-hidden="true" />
                      <span>{selectedPromo.lokasi}</span>
                    </div>
                  )}
                  {selectedPromo.kontak_rsvp && (
                    <div className="db-promo-card-meta-row">
                      <Phone size={14} aria-hidden="true" />
                      <span>Kontak RSVP: {selectedPromo.kontak_rsvp}</span>
                    </div>
                  )}
                </div>

                <div className="db-promo-lightbox-actions">
                  <Link
                    href={selectedPromo.cta_url || '/pemesanan'}
                    onClick={() => setSelectedPromo(null)}
                    className="db-btn-primary db-promo-cta-btn"
                  >
                    {selectedPromo.cta_label || 'Reservasi Sekarang'}
                  </Link>

                  {selectedPromo.whatsapp_url && (
                    <a
                      href={selectedPromo.whatsapp_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="db-btn-secondary db-promo-cta-btn"
                    >
                      <Phone size={14} aria-hidden="true" />
                      <span>Hubungi RSVP WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
