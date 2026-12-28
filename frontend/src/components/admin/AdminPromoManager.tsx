'use client';

import '@/app/admin/admin.css';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Megaphone,
  Plus,
  Search,
  RotateCcw,
  Edit2,
  Trash2,
  Eye,
  Calendar,
  MapPin,
  Ticket,
  Phone,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  X,
  Upload,
  ExternalLink,
} from 'lucide-react';
import ApiClient, { ApiPromosi } from '@/lib/api';
import { usePromotions } from '@/hooks/usePromotions';

const PRESET_PROMO_POSTERS = [
  {
    label: 'Toast & Tiles (Ya Kun x Amboja)',
    url: '/assets/promosi/promo_toast_and_tiles.jpg',
  },
  {
    label: 'Mahjong Afternoon (Aprez Locale)',
    url: '/assets/promosi/promo_mahjong_afternoon.jpg',
  },
  {
    label: 'Social Play (Citadines Cafe)',
    url: '/assets/promosi/promo_citadines_social.jpg',
  },
];

const PROMO_CATEGORIES = [
  'Kolaborasi F&B',
  'Social Play & F&B',
  'Paket Bundling',
  'Promo Venue',
];

const CTA_PRESET_DESTINATIONS = [
  { label: 'Halaman Daftar Event (/events)', value: '/events' },
  { label: 'Halaman Pemesanan Meja (/pemesanan)', value: '/pemesanan' },
  { label: 'Halaman Jadwal Sesi (/jadwal)', value: '/jadwal' },
];

interface PromoFormState {
  judul: string;
  mitra: string;
  kategori: string;
  deskripsi: string;
  benefit_voucher: string;
  harga_promo: string;
  jadwal_promo: string;
  lokasi: string;
  kontak_rsvp: string;
  cta_label: string;
  cta_url: string;
  poster_preset: string;
  urutan: number;
  is_active: boolean;
}

const INITIAL_FORM_STATE: PromoFormState = {
  judul: '',
  mitra: '',
  kategori: 'Kolaborasi F&B',
  deskripsi: '',
  benefit_voucher: '',
  harga_promo: '',
  jadwal_promo: '',
  lokasi: '',
  kontak_rsvp: '0819-9615-4635',
  cta_label: 'Reservasi Sekarang',
  cta_url: '/pemesanan',
  poster_preset: '/assets/promosi/promo_toast_and_tiles.jpg',
  urutan: 1,
  is_active: true,
};

export default function AdminPromoManager() {
  const { promotions, loading, error, reload } = usePromotions({ includeInactive: true });

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [formModalMode, setFormModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingPromo, setEditingPromo] = useState<ApiPromosi | null>(null);
  const [formState, setFormState] = useState<PromoFormState>(INITIAL_FORM_STATE);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreview, setPosterPreview] = useState<string>(INITIAL_FORM_STATE.poster_preset);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [previewPromo, setPreviewPromo] = useState<ApiPromosi | null>(null);
  const [deletingPromo, setDeletingPromo] = useState<ApiPromosi | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (deletingPromo && !isDeleting) {
        setDeletingPromo(null);
      } else if (previewPromo) {
        setPreviewPromo(null);
      } else if (formModalMode && !submitting) {
        setFormModalMode(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deletingPromo, isDeleting, previewPromo, formModalMode, submitting]);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedbackBanner({ type, text });
    window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const activeCount = useMemo(
    () => promotions.filter((item) => item.is_active).length,
    [promotions]
  );
  const inactiveCount = promotions.length - activeCount;

  const filteredPromotions = useMemo(() => {
    return promotions.filter((item) => {
      if (statusFilter === 'active' && !item.is_active) return false;
      if (statusFilter === 'inactive' && item.is_active) return false;
      if (categoryFilter !== 'all' && item.kategori !== categoryFilter) return false;

      if (searchQuery.trim() !== '') {
        const keyword = searchQuery.toLowerCase();
        const haystack = [
          item.judul,
          item.mitra || '',
          item.kategori || '',
          item.benefit_voucher || '',
          item.lokasi || '',
          item.harga_promo || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
  }, [promotions, statusFilter, categoryFilter, searchQuery]);

  const handleOpenCreate = () => {
    const nextOrder = promotions.length > 0
      ? Math.max(...promotions.map((p) => p.urutan || 1)) + 1
      : 1;
    setEditingPromo(null);
    setFormState({
      ...INITIAL_FORM_STATE,
      urutan: nextOrder,
    });
    setPosterFile(null);
    setPosterPreview(INITIAL_FORM_STATE.poster_preset);
    setFormError(null);
    setFormModalMode('create');
  };

  const handleOpenEdit = (promo: ApiPromosi) => {
    setEditingPromo(promo);
    setFormState({
      judul: promo.judul,
      mitra: promo.mitra || '',
      kategori: promo.kategori || 'Kolaborasi F&B',
      deskripsi: promo.deskripsi || '',
      benefit_voucher: promo.benefit_voucher || '',
      harga_promo: promo.harga_promo || '',
      jadwal_promo: promo.jadwal_promo || '',
      lokasi: promo.lokasi || '',
      kontak_rsvp: promo.kontak_rsvp || '',
      cta_label: promo.cta_label || 'Reservasi Sekarang',
      cta_url: promo.cta_url || '/pemesanan',
      poster_preset: promo.poster || '/assets/promosi/promo_toast_and_tiles.jpg',
      urutan: promo.urutan || 1,
      is_active: promo.is_active,
    });
    setPosterFile(null);
    setPosterPreview(promo.poster || '/assets/promosi/promo_toast_and_tiles.jpg');
    setFormError(null);
    setFormModalMode('edit');
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Ukuran file poster melebihi batas maksimal 5MB.');
      return;
    }
    setFormError(null);
    setPosterFile(file);
    setPosterPreview(URL.createObjectURL(file));
  };

  const handleSubmitForm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!formState.judul.trim()) {
      setFormError('Judul promosi wajib diisi.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      const payload = new FormData();
      payload.append('judul', formState.judul.trim());
      payload.append('mitra', formState.mitra.trim());
      payload.append('kategori', formState.kategori);
      payload.append('deskripsi', formState.deskripsi.trim());
      payload.append('benefit_voucher', formState.benefit_voucher.trim());
      payload.append('harga_promo', formState.harga_promo.trim());
      payload.append('jadwal_promo', formState.jadwal_promo.trim());
      payload.append('lokasi', formState.lokasi.trim());
      payload.append('kontak_rsvp', formState.kontak_rsvp.trim());
      payload.append('cta_label', formState.cta_label.trim() || 'Reservasi Sekarang');
      payload.append('cta_url', formState.cta_url.trim() || '/pemesanan');
      payload.append('urutan', String(Math.max(1, Number(formState.urutan) || 1)));
      payload.append('is_active', formState.is_active ? '1' : '0');

      if (posterFile) {
        payload.append('poster', posterFile);
      } else if (formState.poster_preset) {
        payload.append('poster', formState.poster_preset);
      }

      const response =
        formModalMode === 'edit' && editingPromo
          ? await ApiClient.updatePromosi(editingPromo.id, payload)
          : await ApiClient.createPromosi(payload);

      if (response.success) {
        showFeedback(
          'success',
          response.message ||
            (formModalMode === 'edit'
              ? 'Materi promosi berhasil diperbarui.'
              : 'Materi promosi baru berhasil ditambahkan.')
        );
        setFormModalMode(null);
        await reload();
      } else {
        const firstFieldError = response.errors
          ? Object.values(response.errors)[0]?.[0]
          : null;
        setFormError(firstFieldError || response.message || 'Gagal menyimpan data promosi.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan koneksi ke server.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (promo: ApiPromosi) => {
    setTogglingId(promo.id);
    try {
      const response = await ApiClient.togglePromosiStatus(promo.id);
      if (response.success) {
        showFeedback(
          'success',
          response.message || 'Status penayangan promosi berhasil diperbarui.'
        );
        await reload();
      } else {
        showFeedback('error', response.message || 'Gagal mengubah status promosi.');
      }
    } catch {
      showFeedback('error', 'Tidak dapat menghubungi server saat mengubah status tayang.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingPromo) return;
    setIsDeleting(true);
    try {
      const response = await ApiClient.deletePromosi(deletingPromo.id);
      if (response.success) {
        showFeedback('success', response.message || 'Promosi berhasil dihapus.');
        setDeletingPromo(null);
        await reload();
      } else {
        showFeedback('error', response.message || 'Gagal menghapus data promosi.');
      }
    } catch {
      showFeedback('error', 'Gagal menghapus promosi karena kendala jaringan.');
    } finally {
      setIsDeleting(false);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Modul Kelola Promosi */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '14px',
          padding: '22px 24px',
          border: '1px solid #D7E6DB',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
        }}
      >
        <div>
          <h2
            style={{
              fontSize: '20px',
              fontWeight: 800,
              color: '#111E18',
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <Megaphone size={22} color="#004F27" aria-hidden="true" />
            <span>Manajemen Iklan &amp; Promosi Penjualan</span>
          </h2>
          <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#5A675E', maxWidth: '680px' }}>
            Kelola poster kolaborasi F&amp;B, paket bundling, dan penawaran sesi komunitas yang tampil langsung pada Dashboard Pemain MahjongYuks.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={reload}
            className="adm-btn-refresh"
            disabled={loading}
            style={{ cursor: loading ? 'not-allowed' : 'pointer', minHeight: '44px' }}
          >
            <RotateCcw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{loading ? 'Memuat...' : 'Segarkan'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="adm-btn-primary"
            style={{ cursor: 'pointer', minHeight: '44px' }}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Tambah Promosi Baru</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor: feedbackBanner.type === 'success' ? '#EBF6EE' : '#FEF2F2',
            border:
              feedbackBanner.type === 'success'
                ? '1px solid #A3D9B1'
                : '1px solid #FECACA',
            color: feedbackBanner.type === 'success' ? '#004F27' : '#B91C1C',
            fontSize: '13px',
            fontWeight: 700,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 size={17} aria-hidden="true" />
            ) : (
              <AlertCircle size={17} aria-hidden="true" />
            )}
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Tutup pesan status"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              padding: '4px',
            }}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 3 Ringkasan Data Nyata */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '14px',
        }}
      >
        <div className="adm-stat-card">
          <div className="adm-stat-card-header">
            <span className="adm-stat-label">Total Materi Promosi</span>
            <div className="adm-stat-icon-wrap">
              <Megaphone size={17} aria-hidden="true" />
            </div>
          </div>
          <div className="adm-stat-number">
            {loading ? '...' : promotions.length}{' '}
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#5A675E' }}>Poster</span>
          </div>
          <div className="adm-stat-meta">
            <span>Tersimpan di database sistem</span>
          </div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-card-header">
            <span className="adm-stat-label">Tayang di Dashboard Pemain</span>
            <div className="adm-stat-icon-wrap" style={{ backgroundColor: '#EBF6EE', color: '#004F27' }}>
              <CheckCircle2 size={17} aria-hidden="true" />
            </div>
          </div>
          <div className="adm-stat-number" style={{ color: '#004F27' }}>
            {loading ? '...' : activeCount}{' '}
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#5A675E' }}>Aktif</span>
          </div>
          <div className="adm-stat-meta">
            <span className="adm-stat-pill adm-stat-pill-green">Tampil Publik &amp; Pemain</span>
          </div>
        </div>

        <div className="adm-stat-card">
          <div className="adm-stat-card-header">
            <span className="adm-stat-label">Disembunyikan / Nonaktif</span>
            <div className="adm-stat-icon-wrap" style={{ backgroundColor: '#F3F4F6', color: '#4B5563' }}>
              <Eye size={17} aria-hidden="true" />
            </div>
          </div>
          <div className="adm-stat-number">
            {loading ? '...' : inactiveCount}{' '}
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#5A675E' }}>Arsip</span>
          </div>
          <div className="adm-stat-meta">
            <span>Dapat diaktifkan kembali kapan saja</span>
          </div>
        </div>
      </div>

      {/* Bar Pencarian & Filter */}
      <div className="adm-filter-bar">
        <div className="adm-search-wrap">
          <Search size={15} color="#78807B" aria-hidden="true" />
          <input
            type="text"
            aria-label="Cari judul promosi, mitra kolaborasi, atau lokasi"
            placeholder="Cari judul promosi, mitra kolaborasi (Ya Kun, Citadines), atau lokasi..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="adm-search-input"
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <select
            aria-label="Filter status penayangan promosi"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="adm-select"
            style={{ cursor: 'pointer', minHeight: '42px' }}
          >
            <option value="all">Semua Status Tayang</option>
            <option value="active">Tayang Aktif ({activeCount})</option>
            <option value="inactive">Nonaktif ({inactiveCount})</option>
          </select>

          <select
            aria-label="Filter kategori promosi"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="adm-select"
            style={{ cursor: 'pointer', minHeight: '42px' }}
          >
            <option value="all">Semua Kategori</option>
            {PROMO_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {(searchQuery || statusFilter !== 'all' || categoryFilter !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="adm-btn-refresh"
              style={{ cursor: 'pointer', minHeight: '42px' }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>
      </div>

      {/* Konten Utama: Loading, Error, Empty, atau Daftar Promosi */}
      {loading ? (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '14px',
            border: '1px solid #D7E6DB',
            padding: '48px 24px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#183629' }}>
            Memuat daftar materi promosi MahjongYuks dari database...
          </div>
          <p style={{ fontSize: '13px', color: '#5A675E', marginTop: '6px' }}>
            Mohon tunggu sebentar sementara sistem menyinkronkan poster dan status penayangan.
          </p>
        </div>
      ) : error ? (
        <div
          role="alert"
          style={{
            backgroundColor: '#FEF2F2',
            borderRadius: '14px',
            border: '1px solid #FECACA',
            padding: '32px 24px',
            textAlign: 'center',
          }}
        >
          <AlertTriangle size={28} color="#DC2626" style={{ margin: '0 auto 10px' }} aria-hidden="true" />
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#991B1B' }}>
            Gagal Memuat Data Promosi
          </div>
          <p style={{ fontSize: '13px', color: '#7F1D1D', margin: '6px auto 16px', maxWidth: '480px' }}>
            {error} Pastikan layanan backend API Laravel sedang berjalan lalu coba muat ulang.
          </p>
          <button
            type="button"
            onClick={reload}
            className="adm-btn-primary"
            style={{ cursor: 'pointer', minHeight: '44px' }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Coba Muat Ulang</span>
          </button>
        </div>
      ) : filteredPromotions.length === 0 ? (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '14px',
            border: '1px solid #D7E6DB',
            padding: '48px 24px',
            textAlign: 'center',
          }}
        >
          <Megaphone size={30} color="#5A675E" style={{ margin: '0 auto 10px' }} aria-hidden="true" />
          <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#111E18', margin: 0 }}>
            {promotions.length === 0
              ? 'Belum Ada Materi Promosi Terdaftar'
              : 'Tidak Ada Promosi yang Cocok dengan Filter'}
          </h3>
          <p style={{ fontSize: '13px', color: '#5A675E', margin: '8px auto 18px', maxWidth: '460px' }}>
            {promotions.length === 0
              ? 'Tambahkan poster kolaborasi F&B atau promo pendaftaran sesi pertama agar langsung tampil di Dashboard Pemain.'
              : 'Ubah kata kunci pencarian atau tekan tombol di bawah untuk kembali menampilkan seluruh daftar promosi.'}
          </p>
          {promotions.length === 0 ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="adm-btn-primary"
              style={{ cursor: 'pointer', minHeight: '44px' }}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Tambah Promosi Pertama</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={resetFilters}
              className="adm-btn-secondary"
              style={{ cursor: 'pointer', minHeight: '44px' }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Tampilkan Semua Promosi</span>
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: '18px',
          }}
        >
          {filteredPromotions.map((promo) => {
            const isToggling = togglingId === promo.id;
            return (
              <article
                key={promo.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '14px',
                  border: promo.is_active ? '1px solid #C5D9CC' : '1px solid #E5E7EB',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  opacity: promo.is_active ? 1 : 0.82,
                }}
              >
                {/* Poster Header & Quick Preview */}
                <div
                  style={{
                    display: 'flex',
                    gap: '14px',
                    padding: '16px',
                    backgroundColor: '#FAF8F5',
                    borderBottom: '1px solid #ECE8DF',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setPreviewPromo(promo)}
                    aria-label={`Pratinjau ukuran penuh poster ${promo.judul}`}
                    style={{
                      padding: 0,
                      border: '1px solid #DFD9CE',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      width: '96px',
                      height: '120px',
                      flexShrink: 0,
                      cursor: 'pointer',
                      backgroundColor: '#183629',
                      position: 'relative',
                    }}
                  >
                    <img
                      src={promo.poster}
                      alt={`Poster promosi ${promo.judul}`}
                      width={96}
                      height={120}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  </button>

                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#183629',
                          backgroundColor: '#EBF4F0',
                          border: '1px solid #C8DFD2',
                          padding: '2px 8px',
                          borderRadius: '4px',
                        }}
                      >
                        {promo.kategori}
                      </span>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#5A675E' }}>
                        Prioritas #{promo.urutan}
                      </span>
                    </div>

                    <h3
                      style={{
                        fontSize: '15px',
                        fontWeight: 800,
                        color: '#141A17',
                        margin: 0,
                        lineHeight: 1.35,
                      }}
                    >
                      {promo.judul}
                    </h3>

                    {promo.mitra && (
                      <div style={{ fontSize: '12px', fontWeight: 600, color: '#584300' }}>
                        Mitra: {promo.mitra}
                      </div>
                    )}

                    {promo.harga_promo && (
                      <div style={{ fontSize: '14px', fontWeight: 800, color: '#004F27', marginTop: 'auto' }}>
                        {promo.harga_promo}
                      </div>
                    )}
                  </div>
                </div>

                {/* Detail Body */}
                <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                  {promo.benefit_voucher && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '6px',
                        backgroundColor: '#FAF0D7',
                        border: '1px solid #E8D08C',
                        color: '#584300',
                        fontSize: '12px',
                        fontWeight: 700,
                      }}
                    >
                      <Ticket size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                      <span>{promo.benefit_voucher}</span>
                    </div>
                  )}

                  {promo.jadwal_promo && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', fontSize: '12px', color: '#2B3830' }}>
                      <Calendar size={14} color="#004F27" aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>{promo.jadwal_promo}</span>
                    </div>
                  )}

                  {promo.lokasi && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', fontSize: '12px', color: '#5A675E' }}>
                      <MapPin size={14} color="#004F27" aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>{promo.lokasi}</span>
                    </div>
                  )}

                  {promo.kontak_rsvp && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: '#5A675E' }}>
                      <Phone size={13} color="#004F27" aria-hidden="true" style={{ flexShrink: 0 }} />
                      <span>RSVP: {promo.kontak_rsvp}</span>
                    </div>
                  )}
                </div>

                {/* Footer Kontrol Tayang & Aksi CRUD */}
                <div
                  style={{
                    padding: '12px 16px',
                    borderTop: '1px solid #EEF2EF',
                    backgroundColor: '#FCFDFC',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <button
                    type="button"
                    role="switch"
                    aria-checked={promo.is_active}
                    disabled={isToggling}
                    onClick={() => handleToggleStatus(promo)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      minHeight: '38px',
                      borderRadius: '6px',
                      border: promo.is_active ? '1px solid #A3D9B1' : '1px solid #D1D5DB',
                      backgroundColor: promo.is_active ? '#EBF6EE' : '#F3F4F6',
                      color: promo.is_active ? '#004F27' : '#374151',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: isToggling ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        backgroundColor: promo.is_active ? '#15803D' : '#6B7280',
                      }}
                    />
                    <span>
                      {isToggling
                        ? 'Menyimpan...'
                        : promo.is_active
                        ? 'Tayang Aktif'
                        : 'Nonaktif'}
                    </span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setPreviewPromo(promo)}
                      className="adm-btn-detail"
                      aria-label={`Lihat poster ${promo.judul}`}
                      style={{ minHeight: '38px', padding: '0 10px', cursor: 'pointer' }}
                    >
                      <Eye size={14} aria-hidden="true" />
                      <span>Poster</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(promo)}
                      className="adm-btn-secondary"
                      aria-label={`Ubah promosi ${promo.judul}`}
                      style={{ minHeight: '38px', padding: '0 12px', fontSize: '12px', cursor: 'pointer' }}
                    >
                      <Edit2 size={13} aria-hidden="true" />
                      <span>Ubah</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingPromo(promo)}
                      className="adm-btn-reject"
                      aria-label={`Hapus promosi ${promo.judul}`}
                      style={{ minHeight: '38px', padding: '0 10px', cursor: 'pointer' }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL TAMBAH / UBAH PROMOSI */}
      {formModalMode && (
        <div
          className="adm-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="promo-form-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setFormModalMode(null);
            }
          }}
        >
          <div
            className="adm-modal-card"
            style={{ maxWidth: '720px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="adm-modal-header">
              <div>
                <h3 id="promo-form-modal-title" style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#111E18' }}>
                  {formModalMode === 'edit' ? 'Ubah Materi Promosi' : 'Tambah Materi Promosi Baru'}
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: '#5A675E' }}>
                  Perubahan akan langsung tersinkronisasi dengan menu Iklan &amp; Promosi pada Dashboard Pemain.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setFormModalMode(null)}
                aria-label="Tutup formulir promosi"
                className="adm-modal-close"
                style={{ cursor: 'pointer' }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm}>
              <div className="adm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {formError && (
                  <div
                    role="alert"
                    style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FECACA',
                      color: '#B91C1C',
                      fontSize: '12.5px',
                      fontWeight: 700,
                    }}
                  >
                    {formError}
                  </div>
                )}

                {/* Unggah / Pilih Poster */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '132px 1fr',
                    gap: '16px',
                    padding: '14px',
                    borderRadius: '10px',
                    backgroundColor: '#FAF8F5',
                    border: '1px solid #E4E0D8',
                    alignItems: 'start',
                  }}
                >
                  <div
                    style={{
                      width: '132px',
                      height: '165px',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      border: '1px solid #D5CFC4',
                      backgroundColor: '#183629',
                    }}
                  >
                    <img
                      src={posterPreview}
                      alt="Pratinjau poster promosi"
                      width={132}
                      height={165}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div>
                      <label
                        htmlFor="promo-poster-upload"
                        style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#141A17', marginBottom: '6px' }}
                      >
                        Poster Visual Promosi (Rasio 4:5, Maks. 5MB)
                      </label>
                      <input
                        ref={fileInputRef}
                        id="promo-poster-upload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="adm-btn-secondary"
                        style={{ cursor: 'pointer', minHeight: '40px', fontSize: '12.5px' }}
                      >
                        <Upload size={14} aria-hidden="true" />
                        <span>{posterFile ? `File: ${posterFile.name}` : 'Unggah Poster dari Komputer'}</span>
                      </button>
                    </div>

                    <div>
                      <span style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#5A675E', marginBottom: '6px' }}>
                        Atau gunakan poster resmi MahjongYuks:
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {PRESET_PROMO_POSTERS.map((preset) => {
                          const selected = !posterFile && formState.poster_preset === preset.url;
                          return (
                            <button
                              key={preset.url}
                              type="button"
                              onClick={() => {
                                setPosterFile(null);
                                setFormState((prev) => ({ ...prev, poster_preset: preset.url }));
                                setPosterPreview(preset.url);
                              }}
                              style={{
                                padding: '6px 10px',
                                borderRadius: '6px',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                border: selected ? '1.5px solid #004F27' : '1px solid #D7E6DB',
                                backgroundColor: selected ? '#EBF6EE' : '#FFFFFF',
                                color: selected ? '#004F27' : '#2B3830',
                                cursor: 'pointer',
                              }}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Judul & Mitra */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                  <div>
                    <label htmlFor="promo-judul" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Judul Program Promosi *
                    </label>
                    <input
                      id="promo-judul"
                      type="text"
                      required
                      placeholder="Contoh: Toast & Tiles Session"
                      value={formState.judul}
                      onChange={(e) => setFormState({ ...formState, judul: e.target.value })}
                      className="adm-input"
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label htmlFor="promo-mitra" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Mitra Kolaborasi / Venue
                    </label>
                    <input
                      id="promo-mitra"
                      type="text"
                      placeholder="Contoh: Ya Kun Kaya Toast x The Amboja"
                      value={formState.mitra}
                      onChange={(e) => setFormState({ ...formState, mitra: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                {/* Kategori, Harga, Prioritas Urutan */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
                  <div>
                    <label htmlFor="promo-kategori" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Kategori Promosi
                    </label>
                    <select
                      id="promo-kategori"
                      value={formState.kategori}
                      onChange={(e) => setFormState({ ...formState, kategori: e.target.value })}
                      className="adm-select"
                      style={{ width: '100%', minHeight: '40px', cursor: 'pointer' }}
                    >
                      {PROMO_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="promo-harga" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Harga Paket / Penawaran
                    </label>
                    <input
                      id="promo-harga"
                      type="text"
                      placeholder="Contoh: Rp 125.000 / Pax"
                      value={formState.harga_promo}
                      onChange={(e) => setFormState({ ...formState, harga_promo: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label htmlFor="promo-urutan" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Urutan Prioritas (1 = Utama)
                    </label>
                    <input
                      id="promo-urutan"
                      type="number"
                      min={1}
                      max={99}
                      value={formState.urutan}
                      onChange={(e) => setFormState({ ...formState, urutan: Number(e.target.value) || 1 })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                {/* Benefit Voucher */}
                <div>
                  <label htmlFor="promo-benefit" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                    Benefit Voucher / Keuntungan Paket
                  </label>
                  <input
                    id="promo-benefit"
                    type="text"
                    placeholder="Contoh: 2 Jam Sesi Bermain + Voucher F&B Rp 50.000"
                    value={formState.benefit_voucher}
                    onChange={(e) => setFormState({ ...formState, benefit_voucher: e.target.value })}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Jadwal & Lokasi */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                  <div>
                    <label htmlFor="promo-jadwal" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Jadwal / Periode Berlaku
                    </label>
                    <input
                      id="promo-jadwal"
                      type="text"
                      placeholder="Contoh: Minggu, 13 Des 2026 | 14.00 - 16.00 WIB"
                      value={formState.jadwal_promo}
                      onChange={(e) => setFormState({ ...formState, jadwal_promo: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label htmlFor="promo-lokasi" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Lokasi Pelaksanaan
                    </label>
                    <input
                      id="promo-lokasi"
                      type="text"
                      placeholder="Contoh: Citadines Cafe Gatot Subroto Jakarta"
                      value={formState.lokasi}
                      onChange={(e) => setFormState({ ...formState, lokasi: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                {/* Kontak RSVP & Tombol Aksi */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
                  <div>
                    <label htmlFor="promo-rsvp" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Nomor Kontak / WhatsApp RSVP
                    </label>
                    <input
                      id="promo-rsvp"
                      type="text"
                      placeholder="Contoh: 0819-9615-4635"
                      value={formState.kontak_rsvp}
                      onChange={(e) => setFormState({ ...formState, kontak_rsvp: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label htmlFor="promo-cta-label" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Teks Tombol Aksi Utama
                    </label>
                    <input
                      id="promo-cta-label"
                      type="text"
                      placeholder="Contoh: Reservasi Meja"
                      value={formState.cta_label}
                      onChange={(e) => setFormState({ ...formState, cta_label: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #D7E6DB', fontSize: '13px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label htmlFor="promo-cta-url" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                      Halaman Tujuan Tombol
                    </label>
                    <select
                      id="promo-cta-url"
                      value={
                        CTA_PRESET_DESTINATIONS.some((d) => d.value === formState.cta_url)
                          ? formState.cta_url
                          : '/pemesanan'
                      }
                      onChange={(e) => setFormState({ ...formState, cta_url: e.target.value })}
                      className="adm-select"
                      style={{ width: '100%', minHeight: '40px', cursor: 'pointer' }}
                    >
                      {CTA_PRESET_DESTINATIONS.map((dest) => (
                        <option key={dest.value} value={dest.value}>
                          {dest.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Deskripsi */}
                <div>
                  <label htmlFor="promo-deskripsi" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                    Deskripsi Penawaran
                  </label>
                  <textarea
                    id="promo-deskripsi"
                    rows={3}
                    placeholder="Tuliskan ringkasan acara, fasilitas yang termasuk dalam tiket, atau ketentuan promo..."
                    value={formState.deskripsi}
                    onChange={(e) => setFormState({ ...formState, deskripsi: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #D7E6DB',
                      fontSize: '13px',
                      fontFamily: 'inherit',
                      resize: 'vertical',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {/* Status Tayang */}
                <label
                  htmlFor="promo-is-active"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    backgroundColor: formState.is_active ? '#EBF6EE' : '#F3F4F6',
                    border: formState.is_active ? '1px solid #A3D9B1' : '1px solid #D1D5DB',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    id="promo-is-active"
                    type="checkbox"
                    checked={formState.is_active}
                    onChange={(e) => setFormState({ ...formState, is_active: e.target.checked })}
                    style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#004F27' }}
                  />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#111E18' }}>
                      Tayangkan langsung pada Dashboard Pemain
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#5A675E' }}>
                      Jika dimatikan, promosi tetap tersimpan sebagai arsip admin dan tidak terlihat oleh pemain.
                    </div>
                  </div>
                </label>
              </div>

              <div className="adm-modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setFormModalMode(null)}
                  className="adm-btn-secondary"
                  style={{ cursor: submitting ? 'not-allowed' : 'pointer', minHeight: '42px' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="adm-btn-primary"
                  style={{ cursor: submitting ? 'not-allowed' : 'pointer', minHeight: '42px' }}
                >
                  {submitting
                    ? 'Menyimpan...'
                    : formModalMode === 'edit'
                    ? 'Simpan Perubahan'
                    : 'Simpan & Tayangkan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU POSTER */}
      {previewPromo && (
        <div
          className="adm-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="promo-preview-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewPromo(null);
          }}
        >
          <div className="adm-modal-card" style={{ maxWidth: '520px', width: '100%' }}>
            <div className="adm-modal-header">
              <h3 id="promo-preview-title" style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#111E18' }}>
                {previewPromo.judul}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewPromo(null)}
                aria-label="Tutup pratinjau poster"
                className="adm-modal-close"
                style={{ cursor: 'pointer' }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="adm-modal-body" style={{ textAlign: 'center' }}>
              <img
                src={previewPromo.poster}
                alt={`Poster penuh ${previewPromo.judul}`}
                width={440}
                height={550}
                style={{
                  width: '100%',
                  maxWidth: '420px',
                  height: 'auto',
                  aspectRatio: '4 / 5',
                  objectFit: 'contain',
                  borderRadius: '10px',
                  backgroundColor: '#183629',
                  margin: '0 auto',
                  display: 'block',
                }}
              />
            </div>
            <div className="adm-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
              {previewPromo.whatsapp_url ? (
                <a
                  href={previewPromo.whatsapp_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="adm-btn-secondary"
                  style={{ textDecoration: 'none', minHeight: '40px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>Uji Tautan RSVP WhatsApp</span>
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setPreviewPromo(null)}
                className="adm-btn-primary"
                style={{ cursor: 'pointer', minHeight: '40px' }}
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS */}
      {deletingPromo && (
        <div
          className="adm-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="promo-delete-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeleting) setDeletingPromo(null);
          }}
        >
          <div className="adm-modal-card" style={{ maxWidth: '440px', width: '100%' }}>
            <div className="adm-modal-header">
              <h3 id="promo-delete-title" style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#991B1B' }}>
                Hapus Materi Promosi?
              </h3>
              <button
                type="button"
                onClick={() => !isDeleting && setDeletingPromo(null)}
                aria-label="Batal hapus promosi"
                className="adm-modal-close"
                style={{ cursor: 'pointer' }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="adm-modal-body">
              <p style={{ margin: 0, fontSize: '13.5px', color: '#2B3830', lineHeight: 1.55 }}>
                Anda akan menghapus promosi <strong>{deletingPromo.judul}</strong> secara permanen. Materi ini juga akan langsung hilang dari Dashboard Pemain.
              </p>
            </div>
            <div className="adm-modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingPromo(null)}
                className="adm-btn-secondary"
                style={{ cursor: isDeleting ? 'not-allowed' : 'pointer', minHeight: '40px' }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="adm-btn-reject"
                style={{
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  minHeight: '40px',
                  padding: '0 16px',
                  fontWeight: 700,
                }}
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
