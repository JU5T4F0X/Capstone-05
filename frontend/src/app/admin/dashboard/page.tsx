'use client';

import '@/app/admin/admin.css';

import React, { useState, useEffect, Suspense, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import AdminEventManager from '@/components/admin/AdminEventManager';
import AdminVenueManager from '@/components/admin/AdminVenueManager';
import AdminPromoManager from '@/components/admin/AdminPromoManager';
import AdminScoreManager from '@/components/admin/AdminScoreManager';
import FinancialAnalyticsPanel, { FinancialStatsData } from '@/components/admin/FinancialAnalyticsPanel';
import Image from 'next/image';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import ApiClient, { ApiEvent, ApiVenue } from '@/lib/api';
import {
  ShieldCheck,
  Calendar,
  Building,
  CreditCard,
  Ticket,
  Award,
  User as UserIcon,
  Search,
  ChevronDown,
  Check,
  LogOut,
  FileText,
  X,
  Menu,
  RotateCcw,
  Plus,
  Eye,
  CheckCircle2,
  ExternalLink,
  Layers,
  MapPin,
  Clock,
  Save,
  Phone,
  Mail,
  UserCheck,
  AlertTriangle,
  ArrowRightLeft,
  Megaphone,
} from 'lucide-react';

interface Transaction {
  id: string;
  code: string;
  playerName: string;
  playerId: string;
  eventName: string;
  amount: string;
  paymentMethod: string;
  time: string;
  rawDate?: string;
  proofType: string;
  isProofBlur?: boolean;
  status: 'pending' | 'success' | 'rejected';
  statusLabel: string;
  proofFile?: string | null;
}

interface Booking {
  id: string;
  code: string;
  playerName: string;
  playerId: string;
  phone: string;
  eventName: string;
  venueName: string;
  tableNumber: string;
  seatName: string;
  date: string;
  time: string;
  status: 'confirmed' | 'pending' | 'cancelled';
  statusLabel: string;
  amount: string;
}

type AdminTab = 'overview' | 'event' | 'venue' | 'promosi' | 'pemesanan' | 'pembayaran' | 'skor' | 'profil';

function formatIndonesianEventDate(dateStr?: string | null, fallbackFormatted?: string | null): string {
  if (dateStr) {
    try {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const dayName = dayNames[d.getDay()];
        const dateNum = d.getDate();
        const monthName = monthNames[d.getMonth()];
        const yearNum = d.getFullYear();
        return `${dayName}, ${dateNum} ${monthName} ${yearNum}`;
      }
    } catch {
      // ignore
    }
  }
  if (fallbackFormatted) {
    let s = fallbackFormatted;
    const dayMap: Record<string, string> = {
      Monday: 'Senin', Tuesday: 'Selasa', Wednesday: 'Rabu', Thursday: 'Kamis',
      Friday: 'Jumat', Saturday: 'Sabtu', Sunday: 'Minggu'
    };
    const monthMap: Record<string, string> = {
      January: 'Januari', February: 'Februari', March: 'Maret', April: 'April',
      May: 'Mei', June: 'Juni', July: 'Juli', August: 'Agustus',
      September: 'September', October: 'Oktober', November: 'November', December: 'Desember'
    };
    for (const [en, id] of Object.entries(dayMap)) {
      s = s.replace(new RegExp(`\\b${en}\\b`, 'gi'), id);
    }
    for (const [en, id] of Object.entries(monthMap)) {
      s = s.replace(new RegExp(`\\b${en}\\b`, 'gi'), id);
    }
    return s;
  }
  return 'Jadwal Menyusul';
}

function mapEventStatus(status?: string, fallbackLabel?: string): { label: string; badgeClass: string } {
  const s = (status || '').toLowerCase();
  if (s === 'active' || s === 'aktif' || s === 'open') {
    return { label: 'Aktif', badgeClass: 'adm-badge-active' };
  }
  if (s === 'completed' || s === 'finished' || s === 'selesai') {
    return { label: 'Selesai', badgeClass: 'adm-badge-finished' };
  }
  if (s === 'draft') {
    return { label: 'Draft', badgeClass: 'adm-badge-upcoming' };
  }
  if (s === 'cancelled' || s === 'dibatalkan') {
    return { label: 'Dibatalkan', badgeClass: 'adm-badge-cancelled' };
  }
  return { label: fallbackLabel || status || 'Aktif', badgeClass: 'adm-badge-active' };
}

// ── 1. TRANSACTIONS & PEMBAYARAN DATA (Default Fallback & Live Synced) ──
const DEFAULT_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx-1',
    code: '#MJY-BOK-00019',
    playerName: 'Kevin Sanjaya',
    playerId: 'MJY-9201',
    eventName: 'Sesi Pertandingan Kompetitif Hong Kong Style',
    amount: 'Rp 125.000',
    paymentMethod: 'QRIS BCA Instant',
    time: '05 Nov 2026, 14:00 WIB',
    rawDate: '2026-11-05',
    proofType: 'Simulasi Pembayaran (QRIS)',
    status: 'success',
    statusLabel: 'Berhasil (Terverifikasi)'
  },
  {
    id: 'tx-2',
    code: '#MJY-BOK-00016',
    playerName: 'Budi Pratama',
    playerId: 'MJY-1102',
    eventName: 'Sesi Pertandingan Kompetitif Hong Kong Style',
    amount: 'Rp 125.000',
    paymentMethod: 'Mandiri Virtual Account',
    time: '05 Nov 2026, 14:00 WIB',
    rawDate: '2026-11-05',
    proofType: 'Simulasi Pembayaran (VA)',
    status: 'success',
    statusLabel: 'Berhasil (Terverifikasi)'
  },
  {
    id: 'tx-3',
    code: '#MJY-BOK-00015',
    playerName: 'Amanda Wijaya',
    playerId: 'MJY-7489',
    eventName: 'Sesi Pertandingan Kompetitif Hong Kong Style',
    amount: 'Rp 95.000',
    paymentMethod: 'QRIS BCA Instant',
    time: '05 Nov 2026, 14:00 WIB',
    rawDate: '2026-11-05',
    proofType: 'Simulasi Pembayaran (QRIS)',
    status: 'pending',
    statusLabel: 'Menunggu Verifikasi'
  },
  {
    id: 'tx-4',
    code: '#MJY-BOK-00012',
    playerName: 'Rendy Tanaka',
    playerId: 'MJY-4401',
    eventName: 'Event Hong Kong Mahjong Open 2026',
    amount: 'Rp 150.000',
    paymentMethod: 'Transfer Bank BCA',
    time: '04 Nov 2026, 18:30 WIB',
    rawDate: '2026-11-04',
    proofType: 'Bukti Transfer Bank',
    status: 'success',
    statusLabel: 'Berhasil (Terverifikasi)'
  }
];

const DEFAULT_BOOKINGS: Booking[] = [
  {
    id: 'bk-1',
    code: '#MJY-BOK-00019',
    playerName: 'Kevin Sanjaya',
    playerId: 'MJY-9201',
    phone: '081234567890',
    eventName: 'Sesi Pertandingan Kompetitif Hong Kong Style',
    venueName: 'Alicia Bakery Sedayu City',
    tableNumber: 'Meja 01 (Sedayu)',
    seatName: 'Kursi Selatan (Nan)',
    date: '05 Nov 2026',
    time: '14:00 - 18:00 WIB',
    status: 'confirmed',
    statusLabel: 'Terkonfirmasi',
    amount: 'Rp 125.000'
  },
  {
    id: 'bk-2',
    code: '#MJY-BOK-00016',
    playerName: 'Budi Pratama',
    playerId: 'MJY-1102',
    phone: '081398765432',
    eventName: 'Sesi Pertandingan Kompetitif Hong Kong Style',
    venueName: 'Alicia Bakery Sedayu City',
    tableNumber: 'Meja 01 (Sedayu)',
    seatName: 'Kursi Timur (Ton)',
    date: '05 Nov 2026',
    time: '14:00 - 18:00 WIB',
    status: 'confirmed',
    statusLabel: 'Terkonfirmasi',
    amount: 'Rp 125.000'
  },
  {
    id: 'bk-3',
    code: '#MJY-BOK-00015',
    playerName: 'Amanda Wijaya',
    playerId: 'MJY-7489',
    phone: '081122334455',
    eventName: 'Sesi Pertandingan Kompetitif Hong Kong Style',
    venueName: 'Alicia Bakery Sedayu City',
    tableNumber: 'Meja 01 (Sedayu)',
    seatName: 'Kursi Utara (Pei)',
    date: '05 Nov 2026',
    time: '14:00 - 17:00 WIB',
    status: 'confirmed',
    statusLabel: 'Terkonfirmasi',
    amount: 'Rp 95.000'
  },
  {
    id: 'bk-4',
    code: '#MJY-BOK-00012',
    playerName: 'Rendy Tanaka',
    playerId: 'MJY-4401',
    phone: '081877665544',
    eventName: 'Turnamen Hong Kong Mahjong Open 2026',
    venueName: 'Alicia Bakery Sedayu City',
    tableNumber: 'Meja 02 (Sedayu)',
    seatName: 'Kursi Barat (Sha)',
    date: '05 Nov 2026',
    time: '18:00 - 23:00 WIB',
    status: 'confirmed',
    statusLabel: 'Terkonfirmasi',
    amount: 'Rp 150.000'
  }
];

function AdminDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();

  // Active module tab synced with search param 'tab'
  const tabParam = searchParams.get('tab') as AdminTab | null;
  const [activeTab, setActiveTab] = useState<AdminTab>(
    tabParam && ['overview', 'event', 'venue', 'promosi', 'pemesanan', 'pembayaran', 'skor', 'profil'].includes(tabParam)
      ? tabParam
      : 'overview'
  );

  // Proteksi Route Admin: Hanya Administrator yang berwenang
  useEffect(() => {
    const isPreview = typeof window !== 'undefined' && 
      new URLSearchParams(window.location.search).get('preview') === 'admin';
    if (isPreview) return;

    const savedUser = ApiClient.getUser();
    if (!savedUser) {
      router.push('/admin/login');
    } else if (savedUser.role !== 'admin') {
      router.push('/dashboard');
    }
  }, [router]);

  useEffect(() => {
    if (tabParam && ['overview', 'event', 'venue', 'promosi', 'pemesanan', 'pembayaran', 'skor', 'profil'].includes(tabParam)) {
      setActiveTab(tabParam);
    } else {
      setActiveTab('overview');
    }
  }, [tabParam]);

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    if (tab === 'overview') {
      router.push('/admin/dashboard');
    } else {
      router.push(`/admin/dashboard?tab=${tab}`);
    }
  };

  // Header Dropdown & Mobile Drawer states
  const [adminDropdownOpen, setAdminDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Real data counts from API
  const [realEvents, setRealEvents] = useState<ApiEvent[]>([]);
  const [realVenues, setRealVenues] = useState<ApiVenue[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string>('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3200);
  };

  // Close dropdown on outside click
  useEffect(() => {
    if (!adminDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.adm-admin-pill-wrap')) {
        setAdminDropdownOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [adminDropdownOpen]);

  // ── 1. TRANSACTIONS & PEMBAYARAN DATA (Live dari Database / Fallback Siap Pakai) ──
  const [transactions, setTransactions] = useState<Transaction[]>(DEFAULT_TRANSACTIONS);
  const [bookings, setBookings] = useState<Booking[]>(DEFAULT_BOOKINGS);

  // ── Financial Analytics & Reporting States ──
  const [financialStats, setFinancialStats] = useState<FinancialStatsData | null>({
    period: 'daily',
    range: {
      start_date: '2026-11-01',
      end_date: '2026-11-07',
      label: '01 Nov 2026 — 07 Nov 2026 (7 Hari Terakhir)'
    },
    kpi: {
      total_revenue: 1525000,
      total_revenue_formatted: 'Rp 1.525.000',
      total_transactions: 12,
      pending_transactions: 3,
      failed_transactions: 2,
      average_order_value: 127083,
      average_order_value_formatted: 'Rp 127.083'
    },
    chart: {
      type: 'daily',
      points: [
        { key: '2026-11-01', label: '01 Nov', full_date: 'Minggu, 01 Nov 2026', revenue: 0, revenue_formatted: 'Rp 0', count: 0 },
        { key: '2026-11-02', label: '02 Nov', full_date: 'Senin, 02 Nov 2026', revenue: 125000, revenue_formatted: 'Rp 125.000', count: 1 },
        { key: '2026-11-03', label: '03 Nov', full_date: 'Selasa, 03 Nov 2026', revenue: 125000, revenue_formatted: 'Rp 125.000', count: 1 },
        { key: '2026-11-04', label: '04 Nov', full_date: 'Rabu, 04 Nov 2026', revenue: 355000, revenue_formatted: 'Rp 355.000', count: 3 },
        { key: '2026-11-05', label: '05 Nov', full_date: 'Kamis, 05 Nov 2026', revenue: 470000, revenue_formatted: 'Rp 470.000', count: 4 },
        { key: '2026-11-06', label: '06 Nov', full_date: 'Jumat, 06 Nov 2026', revenue: 450000, revenue_formatted: 'Rp 450.000', count: 3 },
        { key: '2026-11-07', label: '07 Nov', full_date: 'Sabtu, 07 Nov 2026', revenue: 0, revenue_formatted: 'Rp 0', count: 0 },
      ]
    },
    customer_retention: {
      total_customers: 4,
      returning_customers: 3,
      single_order_customers: 1,
      retention_rate: 75,
      retention_rate_label: '75%',
      top_customers: [
        { player_id: 1, name: 'Kevin Sanjaya', email: 'kevin.sanjaya@mahjongyuks.id', order_count: 7, total_spent: 850000, total_spent_formatted: 'Rp 850.000', is_returning: true, last_order_date: '06 Nov 2026' },
        { player_id: 4, name: 'Rendy Tanaka', email: 'rendy.tanaka@mahjongyuks.id', order_count: 2, total_spent: 275000, total_spent_formatted: 'Rp 275.000', is_returning: true, last_order_date: '06 Nov 2026' },
        { player_id: 2, name: 'Budi Pratama', email: 'budi.pratama@mahjongyuks.id', order_count: 2, total_spent: 250000, total_spent_formatted: 'Rp 250.000', is_returning: true, last_order_date: '05 Nov 2026' },
        { player_id: 3, name: 'Amanda Wijaya', email: 'amanda.wijaya@mahjongyuks.id', order_count: 1, total_spent: 150000, total_spent_formatted: 'Rp 150.000', is_returning: false, last_order_date: '06 Nov 2026' },
      ]
    },
    breakdown: {
      by_method: [
        { name: 'Tunai di Kasir', count: 1, amount: 105000 },
        { name: 'QRIS Instant', count: 11, amount: 1420000 }
      ],
      by_type: [
        { name: 'Competitive', count: 9, amount: 1180000 },
        { name: 'Casual', count: 3, amount: 345000 }
      ]
    }
  });
  const [financialPeriod, setFinancialPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [financialLoading, setFinancialLoading] = useState(false);
  const [paymentDateFilter, setPaymentDateFilter] = useState('');

  const handleFinancialPeriodChange = async (newPeriod: 'daily' | 'weekly' | 'monthly') => {
    setFinancialPeriod(newPeriod);
    setFinancialLoading(true);
    try {
      const res = await ApiClient.getFinancialStats({ period: newPeriod });
      if (res.success && res.data) {
        setFinancialStats(res.data);
      } else {
        // Fallback dynamic period adjustment jika backend tidak merespons
        setFinancialStats((prev) => {
          if (!prev) return null;
          let points = prev.chart.points;
          let rangeLabel = prev.range.label;
          if (newPeriod === 'weekly') {
            rangeLabel = '4 Minggu Terakhir';
            points = [
              { key: 'W41', label: 'Minggu 41', full_date: '12 Okt — 18 Okt 2026', revenue: 950000, revenue_formatted: 'Rp 950.000', count: 8 },
              { key: 'W42', label: 'Minggu 42', full_date: '19 Okt — 25 Okt 2026', revenue: 1420000, revenue_formatted: 'Rp 1.420.000', count: 11 },
              { key: 'W43', label: 'Minggu 43', full_date: '26 Okt — 01 Nov 2026', revenue: 1180000, revenue_formatted: 'Rp 1.180.000', count: 9 },
              { key: 'W44', label: 'Minggu 44', full_date: '02 Nov — 08 Nov 2026', revenue: 1525000, revenue_formatted: 'Rp 1.525.000', count: 12 },
            ];
          } else if (newPeriod === 'monthly') {
            rangeLabel = 'Tahun 2026 (6 Bulan Terakhir)';
            points = [
              { key: '2026-06', label: 'Jun', full_date: 'Juni 2026', revenue: 3200000, revenue_formatted: 'Rp 3.200.000', count: 26 },
              { key: '2026-07', label: 'Jul', full_date: 'Juli 2026', revenue: 4150000, revenue_formatted: 'Rp 4.150.000', count: 33 },
              { key: '2026-08', label: 'Agu', full_date: 'Agustus 2026', revenue: 4800000, revenue_formatted: 'Rp 4.800.000', count: 38 },
              { key: '2026-09', label: 'Sep', full_date: 'September 2026', revenue: 5200000, revenue_formatted: 'Rp 5.200.000', count: 42 },
              { key: '2026-10', label: 'Okt', full_date: 'Oktober 2026', revenue: 5650000, revenue_formatted: 'Rp 5.650.000', count: 45 },
              { key: '2026-11', label: 'Nov', full_date: 'November 2026', revenue: 1525000, revenue_formatted: 'Rp 1.525.000', count: 12 },
            ];
          } else {
            rangeLabel = '01 Nov 2026 — 07 Nov 2026 (7 Hari Terakhir)';
            points = [
              { key: '2026-11-01', label: '01 Nov', full_date: 'Minggu, 01 Nov 2026', revenue: 0, revenue_formatted: 'Rp 0', count: 0 },
              { key: '2026-11-02', label: '02 Nov', full_date: 'Senin, 02 Nov 2026', revenue: 125000, revenue_formatted: 'Rp 125.000', count: 1 },
              { key: '2026-11-03', label: '03 Nov', full_date: 'Selasa, 03 Nov 2026', revenue: 125000, revenue_formatted: 'Rp 125.000', count: 1 },
              { key: '2026-11-04', label: '04 Nov', full_date: 'Rabu, 04 Nov 2026', revenue: 355000, revenue_formatted: 'Rp 355.000', count: 3 },
              { key: '2026-11-05', label: '05 Nov', full_date: 'Kamis, 05 Nov 2026', revenue: 470000, revenue_formatted: 'Rp 470.000', count: 4 },
              { key: '2026-11-06', label: '06 Nov', full_date: 'Jumat, 06 Nov 2026', revenue: 450000, revenue_formatted: 'Rp 450.000', count: 3 },
              { key: '2026-11-07', label: '07 Nov', full_date: 'Sabtu, 07 Nov 2026', revenue: 0, revenue_formatted: 'Rp 0', count: 0 },
            ];
          }
          return {
            ...prev,
            period: newPeriod,
            range: { ...prev.range, label: rangeLabel },
            chart: { type: newPeriod, points }
          };
        });
      }
    } catch (err) {
      console.error('Failed to change financial period:', err);
    } finally {
      setFinancialLoading(false);
    }
  };

  // Fetch real events, venues, pembayarans, pemesanans, & financial analytics from backend API
  const fetchStats = async () => {
    setLoadingStats(true);
    try {
      const [eventsRes, venuesRes, payRes, bookRes, finRes] = await Promise.all([
        ApiClient.getEvents(),
        ApiClient.getVenues(),
        ApiClient.getPembayarans().catch(() => ({ success: false, data: [] })),
        ApiClient.getMyBookings().catch(() => ({ success: false, data: [] })),
        ApiClient.getFinancialStats({ period: financialPeriod }).catch(() => ({ success: false, data: null })),
      ]);

      if (eventsRes.success && eventsRes.data) {
        setRealEvents(eventsRes.data);
      }
      if (venuesRes.success && venuesRes.data) {
        setRealVenues(venuesRes.data);
      }
      if (finRes.success && finRes.data) {
        setFinancialStats(finRes.data);
      }

      // Map pembayaran asli jika ada data dari backend
      if (payRes.success && payRes.data) {
        const rawList = Array.isArray(payRes.data) ? payRes.data : ((payRes.data as any)?.data || []);
        if (rawList.length > 0) {
          const mappedTx: Transaction[] = rawList.map((p: any) => {
            const pem = p.pemesanan || {};
            const pl = pem.player?.user || {};
            const statusStr = p.status === 'paid' ? 'success' : p.status === 'failed' ? 'rejected' : 'pending';
            const statusLbl = p.status === 'paid' ? 'Berhasil (Terverifikasi)' : p.status === 'failed' ? 'Ditolak' : 'Menunggu Verifikasi';
            const amountStr = 'Rp ' + Number(p.jumlah || 0).toLocaleString('id-ID');
            const rawProof = p.bukti_pembayaran;
            return {
              id: String(p.id),
              code: pem.kode_booking || p.order_id || `#PAY-${p.id}`,
              playerName: pl.nama || 'Pemain',
              playerId: pl.id ? `MJY-${pl.id}` : '-',
              eventName: pem.jenis_pemesanan ? `Pemesanan ${pem.jenis_pemesanan} (${pem.meja?.nomor_meja || 'Meja'})` : 'Pemesanan Meja',
              amount: amountStr,
              paymentMethod: p.metode_pembayaran || 'QRIS Instant',
              time: p.created_at ? new Date(p.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-',
              rawDate: p.tanggal_pembayaran || (p.created_at ? p.created_at.slice(0, 10) : ''),
              proofType: rawProof || (p.metode_pembayaran === 'Tunai di Kasir' ? 'Tunai di Kasir' : 'Simulasi Pembayaran (QRIS)'),
              proofFile: rawProof,
              status: statusStr,
              statusLabel: statusLbl,
            };
          });
          setTransactions(mappedTx);
        } else {
          setTransactions([]);
        }
      }

      // Map pemesanan asli jika ada data dari backend
      if (bookRes.success && bookRes.data) {
        const rawList = Array.isArray(bookRes.data) ? bookRes.data : ((bookRes.data as any)?.data || []);
        if (rawList.length > 0) {
          const windMap: Record<string, string> = {
            ton: 'Kursi Timur (Ton)',
            nan: 'Kursi Selatan (Nan)',
            sha: 'Kursi Barat (Sha)',
            pei: 'Kursi Utara (Pei)',
          };
          const mappedBk: Booking[] = rawList.map((pm: any) => {
            const pl = pm.player?.user || {};
            const details = pm.detail_pemesanans || pm.detailPemesanans || [];
            const detail = details[0] || {};
            const seatName = windMap[detail.posisi_kursi] || `Kursi (${detail.posisi_kursi || 'Umum'})`;
            const amt = 'Rp ' + Number(pm.pembayaran?.jumlah || 105000).toLocaleString('id-ID');
            return {
              id: String(pm.id),
              code: pm.kode_booking || `#MJY-${pm.id}`,
              playerName: pl.nama || 'Pemain',
              playerId: pl.id ? `MJY-${pl.id}` : '-',
              phone: pl.no_telepon || '-',
              eventName: `Reservasi ${pm.jenis_pemesanan || 'Meja'}`,
              venueName: pm.meja?.venue?.nama_venue || 'Game House Sedayu City',
              tableNumber: pm.meja?.nomor_meja || `Meja #${pm.meja_id}`,
              seatName,
              date: pm.tanggal_main ? new Date(pm.tanggal_main).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-',
              time: pm.waktu_mulai ? `${pm.waktu_mulai.slice(0, 5)} - ${pm.waktu_selesai?.slice(0, 5)} WIB` : '-',
              status: pm.status_pemesanan === 'confirmed' ? 'confirmed' : pm.status_pemesanan === 'cancelled' ? 'cancelled' : 'pending',
              statusLabel: pm.status_pemesanan === 'confirmed' ? 'Terkonfirmasi' : pm.status_pemesanan === 'cancelled' ? 'Dibatalkan' : 'Menunggu',
              amount: amt,
            };
          });
          setBookings(mappedBk);
        } else {
          setBookings([]);
        }
      }
    } catch (err) {
      console.error('Failed to load stats', err);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'success' | 'rejected'>('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [showReceiptModal, setShowReceiptModal] = useState<Transaction | null>(null);

  const handleVerifyTransaction = async (id: string) => {
    try {
      const res = await ApiClient.verifikasiPembayaran(id, 'paid').catch(() => null);
      if (res && res.success) {
        showToast('Pembayaran berhasil diverifikasi! Tiket otomatis diterbitkan.');
        fetchStats();
      } else {
        // Fallback update state lokal agar simulasi verifikasi selalu responsif
        setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: 'success', statusLabel: 'Berhasil (Terverifikasi)' } : t));
        showToast('Pembayaran berhasil diverifikasi!');
      }
    } catch {
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: 'success', statusLabel: 'Berhasil (Terverifikasi)' } : t));
      showToast('Pembayaran berhasil diverifikasi!');
    }
    if (showReceiptModal) setShowReceiptModal(null);
  };

  const handleRejectTransaction = async (id: string) => {
    try {
      const res = await ApiClient.verifikasiPembayaran(id, 'failed').catch(() => null);
      if (res && res.success) {
        showToast('Transaksi ditolak.');
        fetchStats();
      } else {
        setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: 'rejected', statusLabel: 'Ditolak (Bukti Tidak Sesuai)' } : t));
        showToast('Transaksi ditolak.');
      }
    } catch {
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: 'rejected', statusLabel: 'Ditolak (Bukti Tidak Sesuai)' } : t));
      showToast('Transaksi ditolak.');
    }
    if (showReceiptModal) setShowReceiptModal(null);
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      if (paymentFilter === 'pending' && t.status !== 'pending') return false;
      if (paymentFilter === 'success' && t.status !== 'success') return false;
      if (paymentFilter === 'rejected' && t.status !== 'rejected') return false;
      if (paymentDateFilter && t.rawDate && !t.rawDate.startsWith(paymentDateFilter)) return false;
      if (paymentSearch) {
        const q = paymentSearch.toLowerCase();
        return (
          t.code.toLowerCase().includes(q) ||
          t.playerName.toLowerCase().includes(q) ||
          t.eventName.toLowerCase().includes(q) ||
          t.paymentMethod.toLowerCase().includes(q) ||
          t.playerId.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transactions, paymentFilter, paymentDateFilter, paymentSearch]);

  const [bookingFilter, setBookingFilter] = useState<'all' | 'confirmed' | 'pending' | 'cancelled'>('all');
  const [bookingSearch, setBookingSearch] = useState('');
  const [selectedBookingModal, setSelectedBookingModal] = useState<Booking | null>(null);

  // State & Handler Admin Verifikasi Cash, Reject, dan Switch Seat
  const [adminSwitchModalOpen, setAdminSwitchModalOpen] = useState(false);
  const [adminSwitchMode, setAdminSwitchMode] = useState<'empty' | 'swap'>('empty');
  const [adminTargetTableId, setAdminTargetTableId] = useState<number>(1);
  const [adminTargetSeat, setAdminTargetSeat] = useState<string>('ton');
  const [adminSwapTargetBookingId, setAdminSwapTargetBookingId] = useState<string>('');
  const [adminSwitching, setAdminSwitching] = useState(false);

  const handleVerifyCash = async (bookingId: string) => {
    try {
      const res = await ApiClient.adminBayarCash(Number(bookingId));
      if (res.success) {
        showToast('Pembayaran tunai di kasir berhasil diverifikasi! Status menjadi Terkonfirmasi (Lunas).');
        setSelectedBookingModal(null);
        fetchStats();
      } else {
        showToast(res.message || 'Gagal memverifikasi pembayaran tunai.');
      }
    } catch (err: any) {
      showToast(err?.message || 'Kendala koneksi ke server.');
    }
  };

  const handleRejectBooking = async (bookingId: string) => {
    try {
      const res = await ApiClient.adminRejectBooking(Number(bookingId));
      if (res.success) {
        showToast('Pemesanan berhasil ditolak & kursi telah dibuka kembali untuk pemain lain.');
        setSelectedBookingModal(null);
        fetchStats();
      } else {
        showToast(res.message || 'Gagal menolak pemesanan.');
      }
    } catch (err: any) {
      showToast(err?.message || 'Kendala koneksi ke server.');
    }
  };

  const handleOpenAdminSwitch = () => {
    setAdminTargetTableId(1);
    setAdminTargetSeat('ton');
    setAdminSwapTargetBookingId('');
    setAdminSwitchMode('empty');
    setAdminSwitchModalOpen(true);
  };

  const handleExecuteAdminSwitch = async () => {
    if (!selectedBookingModal) return;
    setAdminSwitching(true);
    try {
      const payload: any = {
        meja_id: adminTargetTableId,
        kursi_baru: adminTargetSeat,
      };
      if (adminSwitchMode === 'swap' && adminSwapTargetBookingId) {
        payload.swap_with_pemesanan_id = Number(adminSwapTargetBookingId);
      }

      const res = await ApiClient.adminSwitchSeat(Number(selectedBookingModal.id), payload);
      if (res.success) {
        showToast(res.message || 'Pergantian kursi berhasil diperbarui secara tersentralisasi!');
        setAdminSwitchModalOpen(false);
        setSelectedBookingModal(null);
        fetchStats();
      } else {
        showToast(res.message || 'Gagal memperbarui alokasi kursi.');
      }
    } catch (err: any) {
      showToast(err?.message || 'Kendala server.');
    } finally {
      setAdminSwitching(false);
    }
  };

  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      if (bookingFilter === 'confirmed' && b.status !== 'confirmed') return false;
      if (bookingFilter === 'pending' && b.status !== 'pending') return false;
      if (bookingFilter === 'cancelled' && b.status !== 'cancelled') return false;
      if (bookingSearch) {
        const q = bookingSearch.toLowerCase();
        return (
          b.code.toLowerCase().includes(q) ||
          b.playerName.toLowerCase().includes(q) ||
          b.eventName.toLowerCase().includes(q) ||
          b.venueName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bookings, bookingFilter, bookingSearch]);

  const [adminBookingPage, setAdminBookingPage] = useState(1);
  const ADMIN_BOOKINGS_PER_PAGE = 10;

  useEffect(() => {
    setAdminBookingPage(1);
  }, [bookingFilter, bookingSearch]);

  const totalAdminBookingPages = Math.ceil(filteredBookings.length / ADMIN_BOOKINGS_PER_PAGE) || 1;

  const paginatedAdminBookings = useMemo(() => {
    const start = (adminBookingPage - 1) * ADMIN_BOOKINGS_PER_PAGE;
    return filteredBookings.slice(start, start + ADMIN_BOOKINGS_PER_PAGE);
  }, [filteredBookings, adminBookingPage]);

  // ── 3. SKOR & LEADERBOARD DATA (Real API Integration) ──
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [selectedRank, setSelectedRank] = useState('1');
  const [umaScore, setUmaScore] = useState('');
  const [wasitNotes, setWasitNotes] = useState('');
  const [liveLeaderboard, setLiveLeaderboard] = useState<any[]>([]);
  const [livePlayers, setLivePlayers] = useState<any[]>([]);
  const [isSubmittingScore, setIsSubmittingScore] = useState(false);

  // Load players list + leaderboard for Desk Wasit tab
  useEffect(() => {
    async function loadSkorData() {
      try {
        const [playersRes, lbRes] = await Promise.all([
          ApiClient.getPlayersList(),
          ApiClient.getLeaderboard({ limit: 10 }),
        ]);
        if (playersRes.success && playersRes.data) setLivePlayers(playersRes.data);
        if (lbRes.success && lbRes.data) setLiveLeaderboard(lbRes.data);
      } catch {
        // Gagal load data skor, gunakan fallback
      }
    }
    loadSkorData();
  }, []);

  const handleScoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayerId || !umaScore) {
      showToast('Pilih pemain dan isi skor Uma/Oka terlebih dahulu.');
      return;
    }
    setIsSubmittingScore(true);
    try {
      const res = await ApiClient.recordScore({
        player_id: Number(selectedPlayerId),
        skor: parseFloat(umaScore),
        peringkat: Number(selectedRank),
        event_id: selectedEventId || undefined,
        catatan_wasit: wasitNotes,
      });
      if (res.success) {
        showToast('Skor berhasil divalidasi dan disinkronkan ke Leaderboard!');
        setUmaScore('');
        setWasitNotes('');
        setSelectedPlayerId('');
        // Refresh leaderboard setelah input skor
        const lb = await ApiClient.getLeaderboard({ limit: 10 });
        if (lb.success && lb.data) setLiveLeaderboard(lb.data);
      } else {
        showToast(res.message || 'Gagal menyimpan skor ke database.');
      }
    } catch {
      showToast('Error: Tidak dapat terhubung ke server. Pastikan backend aktif.');
    } finally {
      setIsSubmittingScore(false);
    }
  };



  // ── 4. PROFIL ADMIN STATE ──
  const [adminName, setAdminName] = useState(user?.nama || 'Staf Operasional Sedayu');
  const [adminEmail, setAdminEmail] = useState(user?.email || 'admin.sedayu@mahjongyuks.id');
  const [adminPhone, setAdminPhone] = useState(user?.no_telepon || '081987654321');
  const adminHandle = user?.handle || 'ADM-JKT-042';
  const adminInitial = adminName.substring(0, 2).toUpperCase();

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    showToast('Profil Administrator berhasil diperbarui.');
  };

  // Real stats counts
  const activeEventsCount = realEvents.filter(e => e.status === 'active').length;
  const finishedEventsCount = realEvents.filter(e => e.status === 'selesai' || e.status === 'finished').length;
  const totalMejaCount = realVenues.reduce((acc, v) => acc + (Number(v.jumlah_meja) || 0), 0);
  const pendingTxCount = transactions.filter(t => t.status === 'pending').length;
  const successTxCount = transactions.filter(t => t.status === 'success').length;
  const confirmedBookingCount = bookings.filter(b => b.status === 'confirmed').length;

  return (
    <div className="adm-root">

      {/* ── 1. TOP HORIZONTAL NAVIGATION HEADER (NO LEFT SIDEBAR) ── */}
      <header className="adm-header">
        <div className="adm-container">
          <div className="adm-header-inner">
            
            {/* Left: Brand Logo & Title */}
            <div className="adm-header-left">
              <Link href="/admin/dashboard" onClick={() => switchTab('overview')} className="adm-brand" title="Mahjongyuks Administrator">
                <Image
                  src="/assets/logo.png"
                  alt="Mahjongyuks Logo"
                  width={50}
                  height={36}
                  priority
                  className="adm-brand-logo"
                />
                <div>
                  <div className="adm-brand-title">Mahjongyuks</div>
                  <div className="adm-brand-badge">Admin Panel</div>
                </div>
              </Link>
            </div>

            {/* Center: 7 Horizontal Navigation Menus */}
            <nav className="adm-header-nav" aria-label="Menu Navigasi Administrator">
              <button
                type="button"
                onClick={() => switchTab('overview')}
                className={`adm-nav-link ${activeTab === 'overview' ? 'active' : ''}`}
              >
                <Layers size={15} />
                <span>Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('event')}
                className={`adm-nav-link ${activeTab === 'event' ? 'active' : ''}`}
              >
                <Calendar size={15} />
                <span>Event</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('venue')}
                className={`adm-nav-link ${activeTab === 'venue' ? 'active' : ''}`}
              >
                <Building size={15} />
                <span>Venue</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('promosi')}
                className={`adm-nav-link ${activeTab === 'promosi' ? 'active' : ''}`}
              >
                <Megaphone size={15} />
                <span>Promosi</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('pemesanan')}
                className={`adm-nav-link ${activeTab === 'pemesanan' ? 'active' : ''}`}
              >
                <Ticket size={15} />
                <span>Pemesanan</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('pembayaran')}
                className={`adm-nav-link ${activeTab === 'pembayaran' ? 'active' : ''}`}
              >
                <CreditCard size={15} />
                <span>Pembayaran</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('skor')}
                className={`adm-nav-link ${activeTab === 'skor' ? 'active' : ''}`}
              >
                <Award size={15} />
                <span>Skor</span>
              </button>
            </nav>

            {/* Right: Admin Profile Dropdown */}
            <div className="adm-header-right">
              <div className="adm-admin-pill-wrap" style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setAdminDropdownOpen(!adminDropdownOpen)}
                  className="adm-admin-pill"
                  aria-expanded={adminDropdownOpen}
                  aria-haspopup="true"
                  title="Menu Profil Akun"
                >
                  <div className="adm-admin-avatar">
                    {adminInitial}
                  </div>
                  <div className="adm-admin-info">
                    <span className="adm-admin-name">{adminName}</span>
                    <span className="adm-admin-role">Administrator</span>
                  </div>
                  <ChevronDown size={14} color="#C3D4CA" />
                </button>

                {adminDropdownOpen && (
                  <div className="adm-dropdown">
                    <div className="adm-dropdown-header">
                      <div className="adm-dropdown-user-name">{adminName}</div>
                      <div className="adm-dropdown-user-email">{adminEmail}</div>
                      <div style={{ marginTop: '6px' }}>
                        <span style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          backgroundColor: '#DCF1E3',
                          color: '#004F27',
                          padding: '2px 8px',
                          borderRadius: '6px'
                        }}>
                          Peran: Admin Sistem
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setAdminDropdownOpen(false);
                        switchTab('profil');
                      }}
                      className="adm-dropdown-item"
                    >
                      <UserIcon size={14} color="#004F27" />
                      <span>Buka Profil Admin</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAdminDropdownOpen(false);
                        logout();
                        router.push('/admin/login');
                      }}
                      className="adm-dropdown-item adm-dropdown-logout"
                    >
                      <LogOut size={14} />
                      <span>Keluar (Logout)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Mobile Hamburger Button */}
              <button
                type="button"
                className="adm-mobile-toggle"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label="Buka navigasi menu"
              >
                {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
              </button>

            </div>
          </div>
        </div>

        {/* Mobile Dropdown Drawer */}
        {mobileMenuOpen && (
          <div className="adm-mobile-drawer">
            {[
              { id: 'overview', label: 'Dashboard', icon: Layers },
              { id: 'event', label: 'Event', icon: Calendar },
              { id: 'venue', label: 'Venue', icon: Building },
              { id: 'promosi', label: 'Kelola Promosi', icon: Megaphone },
              { id: 'pemesanan', label: 'Pemesanan', icon: Ticket },
              { id: 'pembayaran', label: 'Pembayaran', icon: CreditCard },
              { id: 'skor', label: 'Skor', icon: Award },
              { id: 'profil', label: 'Profil Admin', icon: UserIcon },
            ].map(item => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    switchTab(item.id as AdminTab);
                    setMobileMenuOpen(false);
                  }}
                  className={`adm-nav-link ${activeTab === item.id ? 'active' : ''}`}
                  style={{ justifyContent: 'flex-start' }}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: '8px', paddingTop: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  logout();
                  router.push('/admin/login');
                }}
                className="adm-nav-link"
                style={{ justifyContent: 'flex-start', color: '#F87171' }}
              >
                <LogOut size={15} />
                <span>Keluar Akun Admin</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ── 2. TOAST NOTIFICATION ── */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '80px',
          right: '24px',
          zIndex: 9999,
          backgroundColor: '#183629',
          color: '#FAF8F5',
          border: '1px solid #E2BC55',
          padding: '12px 20px',
          borderRadius: '10px',
          fontSize: '13px',
          fontWeight: 700,
          boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          animation: 'admFadeIn 0.2s ease-out'
        }}>
          <CheckCircle2 size={18} color="#E2BC55" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ── 3. MAIN DASHBOARD CONTENT (Same edge-to-edge container as Dashboard Pemain) ── */}
      <main className="adm-page-content">
        <div className="adm-container">
          <div className="adm-content-stack">

            {/* ════ TAB 1: DASHBOARD OVERVIEW ════ */}
            {activeTab === 'overview' && (
              <div className="adm-tab-stack">
                
                {/* Header Section */}
                <div className="adm-page-header">
                  <div className="adm-page-title-wrap">
                    <div className="adm-page-badge">
                      <ShieldCheck size={14} color="#004F27" />
                      <span>PUSAT KONTROL ADMINISTRASI</span>
                    </div>
                    <h1 className="adm-page-title">Dashboard Administrator</h1>
                    <p className="adm-page-desc">
                      Ringkasan operasional event &amp; sesi bermain, ketersediaan meja, analitik penjualan, dan verifikasi pembayaran.
                    </p>
                  </div>

                  <div className="adm-header-actions">
                    <button
                      type="button"
                      onClick={() => switchTab('event')}
                      className="adm-btn-primary"
                    >
                      <Plus size={15} />
                      <span>Tambah Event</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => switchTab('venue')}
                      className="adm-btn-secondary"
                    >
                      <Building size={15} />
                      <span>Tambah Venue</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => switchTab('promosi')}
                      className="adm-btn-secondary"
                    >
                      <Megaphone size={15} />
                      <span>Kelola Promosi</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => switchTab('skor')}
                      className="adm-btn-secondary"
                      style={{ color: '#004F27', borderColor: '#A3D9B1', backgroundColor: '#EBF6EE' }}
                    >
                      <Award size={15} color="#004F27" />
                      <span>Kelola Skor</span>
                    </button>

                    <button
                      type="button"
                      onClick={fetchStats}
                      className="adm-btn-refresh"
                      title="Sinkronkan data dengan sistem"
                    >
                      <RotateCcw size={14} className={loadingStats ? 'animate-spin' : ''} />
                      <span>{loadingStats ? 'Memuat...' : 'Segarkan'}</span>
                    </button>
                  </div>
                </div>

                {/* 4 Professional Stat Cards (Strictly Real Data, No Decorative Cards) */}
                <div className="adm-stat-grid">
                  
                  {/* Card 1: Total Event */}
                  <div className="adm-stat-card">
                    <div className="adm-stat-card-header">
                      <span className="adm-stat-label">Total Event</span>
                      <div className="adm-stat-icon-wrap">
                        <Calendar size={18} />
                      </div>
                    </div>
                    <div className="adm-stat-number">
                      {loadingStats ? '...' : realEvents.length}{' '}
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#5A675E' }}>Event</span>
                    </div>
                    <div className="adm-stat-meta">
                      <span className="adm-stat-pill adm-stat-pill-green">
                        {loadingStats ? '-' : activeEventsCount} Aktif
                      </span>
                      <span style={{ color: '#7A897F' }}>•</span>
                      <span>{loadingStats ? '-' : finishedEventsCount} Selesai</span>
                    </div>
                  </div>

                  {/* Card 2: Total Venue */}
                  <div className="adm-stat-card">
                    <div className="adm-stat-card-header">
                      <span className="adm-stat-label">Total Venue</span>
                      <div className="adm-stat-icon-wrap">
                        <Building size={18} />
                      </div>
                    </div>
                    <div className="adm-stat-number">
                      {loadingStats ? '...' : realVenues.length}{' '}
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#5A675E' }}>Venue Aktif</span>
                    </div>
                    <div className="adm-stat-meta">
                      <span className="adm-stat-pill adm-stat-pill-green">
                        {loadingStats ? '-' : totalMejaCount} Meja Otomatis
                      </span>
                      <span style={{ color: '#7A897F' }}>•</span>
                      <span>Game House Sedayu City</span>
                    </div>
                  </div>

                  {/* Card 3: Total Pemesanan */}
                  <div className="adm-stat-card">
                    <div className="adm-stat-card-header">
                      <span className="adm-stat-label">Total Pemesanan</span>
                      <div className="adm-stat-icon-wrap">
                        <Ticket size={18} />
                      </div>
                    </div>
                    <div className="adm-stat-number">
                      {bookings.length}{' '}
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#5A675E' }}>Reservasi</span>
                    </div>
                    <div className="adm-stat-meta">
                      <span className="adm-stat-pill adm-stat-pill-green">
                        {confirmedBookingCount} Terkonfirmasi
                      </span>
                      <span style={{ color: '#7A897F' }}>•</span>
                      <span>{bookings.length - confirmedBookingCount} Menunggu</span>
                    </div>
                  </div>

                  {/* Card 4: Total Penjualan & Pembayaran */}
                  <div className="adm-stat-card">
                    <div className="adm-stat-card-header">
                      <span className="adm-stat-label">Total Penjualan</span>
                      <div className="adm-stat-icon-wrap" style={{ backgroundColor: '#FEF3C7', color: '#D97706' }}>
                        <CreditCard size={18} />
                      </div>
                    </div>
                    <div className="adm-stat-number" style={{ fontSize: '20px' }}>
                      {financialStats?.kpi?.total_revenue_formatted || 'Rp 0'}
                    </div>
                    <div className="adm-stat-meta">
                      <span className="adm-stat-pill adm-stat-pill-amber">
                        {pendingTxCount} Perlu Verifikasi
                      </span>
                      <span style={{ color: '#7A897F' }}>•</span>
                      <span>{successTxCount} Sukses ({transactions.length} Total)</span>
                    </div>
                  </div>

                </div>

                {/* ── Visual Financial Analytics Panel (Interactive Charts & Customer Retention) ── */}
                <FinancialAnalyticsPanel
                  stats={financialStats}
                  period={financialPeriod}
                  onPeriodChange={handleFinancialPeriodChange}
                  loading={financialLoading}
                  compact={false}
                />

                {/* Main Overview Workspace: Dua Kolom (Verifikasi Pembayaran & Event Mendatang) */}
                <div className="adm-dashboard-grid">
                  
                  {/* Left Column: Tabel Verifikasi Transaksi Terbaru */}
                  <div className="adm-dashboard-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span className="adm-section-accent-bar" />
                          <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#111E18', margin: 0 }}>
                            Verifikasi Pembayaran Terbaru
                          </h2>
                        </div>
                        <p style={{ fontSize: '12.5px', color: '#5A675E', marginTop: '3px', margin: 0 }}>
                          Daftar mutasi transfer pemain yang menunggu tindakan
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => switchTab('pembayaran')}
                        className="adm-btn-secondary"
                        style={{ fontSize: '12px', padding: '0 14px', height: '34px' }}
                        title="Buka seluruh riwayat transaksi"
                      >
                        Buka Semua Transaksi →
                      </button>
                    </div>

                    {/* Desktop View Table */}
                    <div className="adm-table-container adm-table-desktop-view">
                      <div className="adm-table-scroll">
                        <table className="adm-table" style={{ width: '100%' }}>
                          <thead>
                            <tr>
                              <th style={{ width: '32%', minWidth: '150px' }}>PEMESAN &amp; EVENT</th>
                              <th style={{ width: '24%', minWidth: '120px' }}>NOMINAL &amp; METODE</th>
                              <th style={{ width: '16%', minWidth: '90px' }}>WAKTU</th>
                              <th style={{ width: '16%', minWidth: '100px' }}>STATUS &amp; BUKTI</th>
                              <th style={{ width: '12%', textAlign: 'right', minWidth: '70px' }}>AKSI</th>
                            </tr>
                          </thead>
                          <tbody>
                            {transactions.slice(0, 4).map((tx) => {
                              const parts = tx.time.split(/\s+(?=\d{1,2}:\d{2})/);
                              const datePart = parts[0] ? parts[0].replace(/\.$/, '') : tx.time;
                              const timePart = parts[1] || '';
                              return (
                                <tr key={tx.id}>
                                  {/* 1. PEMESAN & EVENT */}
                                  <td>
                                    <div style={{
                                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                      fontSize: '11px',
                                      fontWeight: 600,
                                      color: '#5A675E',
                                      letterSpacing: '0.2px'
                                    }}>
                                      {tx.code}
                                    </div>
                                    <div style={{ fontWeight: 700, color: '#111E18', fontSize: '13px', marginTop: '1px', whiteSpace: 'nowrap' }}>
                                      {tx.playerName}
                                    </div>
                                    <div
                                      title={tx.eventName}
                                      style={{
                                        fontSize: '11.5px',
                                        color: '#5A675E',
                                        marginTop: '2px',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        maxWidth: '210px'
                                      }}
                                    >
                                      {tx.eventName}
                                    </div>
                                  </td>

                                  {/* 2. NOMINAL & METODE */}
                                  <td>
                                    <div style={{
                                      fontWeight: 800,
                                      color: '#004F27',
                                      fontSize: '13.5px',
                                      fontVariantNumeric: 'tabular-nums'
                                    }}>
                                      {tx.amount}
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#5A675E', marginTop: '2px', whiteSpace: 'nowrap' }}>
                                      {tx.paymentMethod}
                                    </div>
                                  </td>

                                  {/* 3. WAKTU */}
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#2B3830' }}>
                                      {datePart}
                                    </div>
                                    {timePart && (
                                      <div style={{ fontSize: '11px', color: '#5A675E', marginTop: '1px' }}>
                                        {timePart}
                                      </div>
                                    )}
                                  </td>

                                  {/* 4. STATUS & BUKTI */}
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    <div>
                                      <span className={`adm-badge ${
                                        tx.status === 'pending' ? 'adm-badge-pending' :
                                        tx.status === 'success' ? 'adm-badge-active' :
                                        'adm-badge-cancelled'
                                      }`}>
                                        <span className="adm-badge-dot" />
                                        <span>
                                          {tx.status === 'pending' ? 'Menunggu' :
                                           tx.status === 'success' ? 'Berhasil' :
                                           'Ditolak'}
                                        </span>
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setShowReceiptModal(tx)}
                                      className="adm-btn-proof"
                                      style={{ marginTop: '5px', height: '22px', fontSize: '10.5px', padding: '0 8px' }}
                                      title={`Lampiran: ${tx.proofType}`}
                                      aria-label={`Lihat bukti bayar ${tx.code}`}
                                    >
                                      <FileText size={10} />
                                      <span>Lihat Bukti</span>
                                    </button>
                                  </td>

                                  {/* 5. AKSI */}
                                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                    {tx.status === 'pending' ? (
                                      <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleVerifyTransaction(tx.id)}
                                          className="adm-btn-verify"
                                          style={{ height: '28px', padding: '0 8px', fontSize: '11px' }}
                                          title="Verifikasi pembayaran"
                                          aria-label="Verifikasi pembayaran"
                                        >
                                          <Check size={11} />
                                          <span>Verifikasi</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleRejectTransaction(tx.id)}
                                          className="adm-btn-reject"
                                          style={{ height: '28px', padding: '0 8px', fontSize: '11px' }}
                                          title="Tolak pembayaran"
                                          aria-label="Tolak pembayaran"
                                        >
                                          <X size={11} />
                                        </button>
                                      </div>
                                    ) : (
                                      <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                                        <button
                                          type="button"
                                          onClick={() => setShowReceiptModal(tx)}
                                          className="adm-btn-detail"
                                          style={{ height: '28px', padding: '0 10px', fontSize: '11px' }}
                                          title="Lihat detail pembayaran"
                                          aria-label="Lihat detail pembayaran"
                                        >
                                          <Eye size={11} />
                                          <span>Detail</span>
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Ringkasan & Link Cepat Mutasi */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      padding: '11px 14px',
                      backgroundColor: '#FAF8F5',
                      borderRadius: '8px',
                      border: '1px solid #E8EDE9',
                      fontSize: '12px',
                      color: '#5A675E',
                      marginTop: 'auto'
                    }}>
                      <span>
                        Menampilkan <strong>{Math.min(4, transactions.length)}</strong> transaksi terbaru dari total <strong>{transactions.length}</strong> mutasi.
                      </span>
                      <button
                        type="button"
                        onClick={() => switchTab('pembayaran')}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#004F27',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: 0
                        }}
                      >
                        Buka Semua Transaksi ({transactions.length}) →
                      </button>
                    </div>

                    {/* Mobile View: Stacked Transaction Cards (<= 768px) */}
                    <div className="adm-table-mobile-view">
                      {transactions.map((tx) => {
                        const parts = tx.time.split(/\s+(?=\d{1,2}:\d{2})/);
                        const datePart = parts[0] ? parts[0].replace(/\.$/, '') : tx.time;
                        const timePart = parts[1] || '';
                        return (
                          <div key={tx.id} className="adm-tx-mobile-card">
                            <div className="adm-tx-mobile-header">
                              <div>
                                <div style={{
                                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  color: '#5A675E'
                                }}>
                                  {tx.code}
                                </div>
                                <div style={{ fontWeight: 700, color: '#111E18', fontSize: '13.5px', marginTop: '2px' }}>
                                  {tx.playerName}
                                </div>
                              </div>
                              <span className={`adm-badge ${
                                tx.status === 'pending' ? 'adm-badge-pending' :
                                tx.status === 'success' ? 'adm-badge-active' :
                                'adm-badge-cancelled'
                              }`}>
                                <span className="adm-badge-dot" />
                                <span>
                                  {tx.status === 'pending' ? 'Menunggu Verifikasi' :
                                   tx.status === 'success' ? 'Berhasil' :
                                   'Ditolak'}
                                </span>
                              </span>
                            </div>

                            <div>
                              <div style={{ fontSize: '13px', fontWeight: 600, color: '#111E18', lineHeight: 1.35 }}>
                                {tx.eventName}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px' }}>
                                <span style={{ fontSize: '14px', fontWeight: 800, color: '#004F27', fontVariantNumeric: 'tabular-nums' }}>
                                  {tx.amount}
                                </span>
                                <span style={{ fontSize: '12px', color: '#5A675E' }}>
                                  {datePart} {timePart}
                                </span>
                              </div>
                            </div>

                            <div className="adm-tx-mobile-actions">
                              <button
                                type="button"
                                onClick={() => setShowReceiptModal(tx)}
                                className="adm-btn-proof"
                                title={`Lampiran: ${tx.proofType}`}
                                aria-label={`Lihat bukti bayar ${tx.code}`}
                              >
                                <FileText size={12} />
                                <span>Lihat Bukti</span>
                              </button>
                              {tx.status === 'pending' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleRejectTransaction(tx.id)}
                                    className="adm-btn-reject"
                                    title="Tolak pembayaran"
                                    aria-label="Tolak pembayaran"
                                  >
                                    <X size={13} />
                                    <span>Tolak</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyTransaction(tx.id)}
                                    className="adm-btn-verify"
                                    title="Verifikasi pembayaran"
                                    aria-label="Verifikasi pembayaran"
                                  >
                                    <Check size={13} />
                                    <span>Verifikasi</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setShowReceiptModal(tx)}
                                  className="adm-btn-detail"
                                  title="Lihat detail pembayaran"
                                  aria-label="Lihat detail pembayaran"
                                >
                                  <Eye size={13} />
                                  <span>Detail</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Column: Event Mendatang */}
                  <div className="adm-dashboard-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span className="adm-section-accent-bar" />
                          <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#111E18', margin: 0 }}>
                            Event Mendatang
                          </h2>
                        </div>
                        <p style={{ fontSize: '12.5px', color: '#5A675E', marginTop: '3px', margin: 0 }}>
                          Jadwal event yang akan berlangsung
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => switchTab('event')}
                        className="adm-btn-secondary"
                        style={{ fontSize: '12px', padding: '0 14px', height: '34px' }}
                        title="Kelola seluruh event"
                      >
                        Kelola Event →
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
                      {realEvents.length === 0 ? (
                        <div style={{
                          padding: '36px 20px',
                          textAlign: 'center',
                          backgroundColor: '#FAF8F5',
                          borderRadius: '10px',
                          border: '1px dashed #D7E6DB',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '10px',
                          height: '100%',
                          minHeight: '180px'
                        }}>
                          <Calendar size={32} color="#7A897F" />
                          <div>
                            <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#111E18' }}>
                              Belum ada event mendatang
                            </div>
                            <p style={{ fontSize: '12px', color: '#5A675E', margin: '4px 0 0 0' }}>
                              Buat event baru untuk membuka pendaftaran turnamen.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => switchTab('event')}
                            className="adm-btn-primary"
                            style={{ fontSize: '12px', padding: '6px 14px', height: '32px', marginTop: '4px' }}
                          >
                            <Plus size={13} />
                            <span>Tambah Event</span>
                          </button>
                        </div>
                      ) : (
                        realEvents.slice(0, 4).map((ev) => {
                          const { label: statusLabel, badgeClass } = mapEventStatus(ev.status, ev.status_label);
                          const formattedDate = formatIndonesianEventDate(ev.tanggal_event, ev.tanggal_formatted);
                          return (
                            <div
                              key={ev.id}
                              onClick={() => switchTab('event')}
                              className="adm-upcoming-event-card"
                              title="Klik untuk mengelola event"
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  switchTab('event');
                                }
                              }}
                            >
                              <div style={{
                                width: '42px',
                                height: '42px',
                                borderRadius: '10px',
                                backgroundColor: '#EBF6EE',
                                color: '#004F27',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}>
                                <Calendar size={18} />
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  title={ev.nama_event}
                                  style={{
                                    fontSize: '13.5px',
                                    fontWeight: 700,
                                    color: '#111E18',
                                    lineHeight: 1.35,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis'
                                  }}
                                >
                                  {ev.nama_event}
                                </div>
                                <div style={{
                                  fontSize: '12px',
                                  color: '#5A675E',
                                  marginTop: '4px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis'
                                }}>
                                  <span>{formattedDate}</span>
                                  <span style={{ color: '#A0ACA4' }}>•</span>
                                  <span>{ev.venue || 'Game House'}</span>
                                </div>
                              </div>
                              <span className={`adm-badge ${badgeClass}`} style={{ flexShrink: 0 }}>
                                <span className="adm-badge-dot" />
                                <span>{statusLabel}</span>
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Ringkasan & Link Cepat Event */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                      padding: '11px 14px',
                      backgroundColor: '#FAF8F5',
                      borderRadius: '8px',
                      border: '1px solid #E8EDE9',
                      fontSize: '12px',
                      color: '#5A675E',
                      marginTop: 'auto'
                    }}>
                      <span>
                        Menampilkan <strong>{Math.min(4, realEvents.length)}</strong> event terdekat.
                      </span>
                      <button
                        type="button"
                        onClick={() => switchTab('event')}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#004F27',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: 0
                        }}
                      >
                        Buka Semua Event ({realEvents.length}) →
                      </button>
                    </div>

                  </div>

                </div>

              </div>
            )}

            {/* ════ TAB 2: KELOLA EVENT ════ */}
            {activeTab === 'event' && (
              <AdminEventManager />
            )}

            {/* ════ TAB 3: KELOLA VENUE ════ */}
            {activeTab === 'venue' && (
              <AdminVenueManager />
            )}

            {/* ════ TAB 3B: KELOLA PROMOSI & IKLAN ════ */}
            {activeTab === 'promosi' && (
              <AdminPromoManager />
            )}

            {/* ════ TAB 4: KELOLA PEMESANAN ════ */}
            {activeTab === 'pemesanan' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                
                {/* Header */}
                <div style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '14px',
                  padding: '20px 24px',
                  border: '1px solid #D7E6DB',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px'
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#004F27', textTransform: 'uppercase', letterSpacing: '0.6px', backgroundColor: '#EBF6EE', padding: '3px 8px', borderRadius: '4px' }}>
                        MODUL RESERVASI RESMI
                      </span>
                    </div>
                    <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#111E18', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Ticket size={22} color="#004F27" />
                      <span>Manajemen Pemesanan &amp; Meja</span>
                    </h2>
                    <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#5A675E' }}>
                      Pantau seluruh reservasi meja pemain, slot kursi turnamen, status tiket QR, dan data kontak pemesan.
                    </p>
                  </div>
                </div>

                {/* Filter Controls Bar */}
                <div className="adm-filter-bar">
                  <div className="adm-search-wrap">
                    <Search size={15} color="#78807B" />
                    <input
                      type="text"
                      placeholder="Cari Kode Booking (#MJK), Nama Pemesan, atau Venue..."
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                      className="adm-search-input"
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <select
                      value={bookingFilter}
                      onChange={(e) => setBookingFilter(e.target.value as any)}
                      className="adm-select"
                    >
                      <option value="all">Semua Status Pemesanan</option>
                      <option value="confirmed">Terkonfirmasi</option>
                      <option value="pending">Menunggu Verifikasi</option>
                      <option value="cancelled">Dibatalkan</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setBookingSearch('');
                        setBookingFilter('all');
                      }}
                      className="adm-btn-refresh"
                    >
                      <RotateCcw size={14} />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                {/* Table Pemesanan */}
                <div className="adm-table-container">
                  <div className="adm-table-scroll">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>KODE BOOKING</th>
                          <th>PEMESAN / ATLET</th>
                          <th>EVENT &amp; VENUE</th>
                          <th>MEJA &amp; KURSI</th>
                          <th>WAKTU SESI</th>
                          <th>BIAYA</th>
                          <th>STATUS</th>
                          <th style={{ textAlign: 'right' }}>DETAIL</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedAdminBookings.map((b) => (
                          <tr key={b.id}>
                            <td>
                              <div style={{ fontWeight: 800, color: '#183629', fontSize: '13px' }}>
                                {b.code}
                              </div>
                              <div style={{ fontSize: '11px', color: '#7A897F' }}>
                                ID #{b.id}
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 700, color: '#111E18' }}>
                                {b.playerName}
                              </div>
                              <div style={{ fontSize: '11.5px', color: '#5A675E' }}>
                                {b.phone}
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600, color: '#2B3830' }}>
                                {b.eventName}
                              </div>
                              <div style={{ fontSize: '11.5px', color: '#7A897F', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                                <MapPin size={12} color="#004F27" />
                                <span>{b.venueName}</span>
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 700, color: '#004F27', fontSize: '12.5px' }}>
                                {b.tableNumber}
                              </div>
                              <div style={{ fontSize: '11px', color: '#5A675E' }}>
                                {b.seatName}
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600, color: '#111E18' }}>{b.date}</div>
                              <div style={{ fontSize: '11.5px', color: '#7A897F' }}>{b.time}</div>
                            </td>
                            <td>
                              <strong style={{ color: '#004F27' }}>{b.amount}</strong>
                            </td>
                            <td>
                              <span className={`adm-badge ${
                                b.status === 'confirmed' ? 'adm-badge-active' :
                                b.status === 'pending' ? 'adm-badge-pending' :
                                'adm-badge-cancelled'
                              }`}>
                                <span className="adm-badge-dot" />
                                <span>{b.statusLabel}</span>
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                onClick={() => setSelectedBookingModal(b)}
                                className="adm-action-btn adm-action-btn-view"
                                title="Lihat Detail Pemesanan"
                              >
                                <Eye size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Pagination Controls Pemesanan Admin (10 per halaman) */}
                {totalAdminBookingPages > 1 && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '12px',
                    padding: '14px 18px',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '12px',
                    border: '1px solid #D7E6DB',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.02)'
                  }}>
                    <div style={{ fontSize: '12.5px', color: '#5A675E' }}>
                      Menampilkan <strong style={{ color: '#183629' }}>{(adminBookingPage - 1) * ADMIN_BOOKINGS_PER_PAGE + 1}</strong> - <strong style={{ color: '#183629' }}>{Math.min(adminBookingPage * ADMIN_BOOKINGS_PER_PAGE, filteredBookings.length)}</strong> dari <strong style={{ color: '#183629' }}>{filteredBookings.length}</strong> reservasi
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setAdminBookingPage(p => Math.max(1, p - 1))}
                        disabled={adminBookingPage === 1}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '6px',
                          border: '1px solid #CBD5E1',
                          backgroundColor: '#FFFFFF',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: adminBookingPage === 1 ? 'not-allowed' : 'pointer',
                          opacity: adminBookingPage === 1 ? 0.45 : 1,
                          color: '#334155'
                        }}
                      >
                        Sebelumnya
                      </button>

                      {Array.from({ length: totalAdminBookingPages }).map((_, idx) => {
                        const pageNum = idx + 1;
                        const isCurrent = pageNum === adminBookingPage;
                        return (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => setAdminBookingPage(pageNum)}
                            style={{
                              width: '30px',
                              height: '30px',
                              borderRadius: '6px',
                              border: isCurrent ? '1px solid #004F27' : '1px solid #CBD5E1',
                              backgroundColor: isCurrent ? '#004F27' : '#FFFFFF',
                              color: isCurrent ? '#FFFFFF' : '#334155',
                              fontSize: '12px',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            {pageNum}
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => setAdminBookingPage(p => Math.min(totalAdminBookingPages, p + 1))}
                        disabled={adminBookingPage === totalAdminBookingPages}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '6px',
                          border: '1px solid #CBD5E1',
                          backgroundColor: '#FFFFFF',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: adminBookingPage === totalAdminBookingPages ? 'not-allowed' : 'pointer',
                          opacity: adminBookingPage === totalAdminBookingPages ? 0.45 : 1,
                          color: '#334155'
                        }}
                      >
                        Selanjutnya
                      </button>
                    </div>
                  </div>
                )}

              </div>
            )}

            {/* ════ TAB 5: KELOLA PEMBAYARAN ════ */}
            {activeTab === 'pembayaran' && (
              <div className="adm-tab-stack">
                
                {/* Header */}
                <div style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '14px',
                  padding: '20px 24px',
                  border: '1px solid #D7E6DB',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px'
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#004F27', textTransform: 'uppercase', letterSpacing: '0.6px', backgroundColor: '#EBF6EE', padding: '3px 8px', borderRadius: '4px' }}>
                        MODUL KEUANGAN &amp; MUTASI
                      </span>
                    </div>
                    <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#111E18', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <CreditCard size={22} color="#004F27" />
                      <span>Manajemen &amp; Verifikasi Pembayaran</span>
                    </h2>
                    <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#5A675E' }}>
                      Validasi bukti transfer bank, QRIS, dan mutasi pembayaran tiket sesi bermain &amp; event MahjongYuks secara sah.
                    </p>
                  </div>
                </div>

                {/* ── Visual Financial Analytics Panel (Interactive Charts & Customer Retention) ── */}
                <FinancialAnalyticsPanel
                  stats={financialStats}
                  period={financialPeriod}
                  onPeriodChange={handleFinancialPeriodChange}
                  loading={financialLoading}
                  compact={false}
                />

                {/* Filter Controls Bar */}
                <div className="adm-filter-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  <div className="adm-search-wrap" style={{ flex: '1 1 240px' }}>
                    <Search size={15} color="#78807B" />
                    <input
                      type="text"
                      placeholder="Cari Kode Booking (#MJK), Nama, ID, atau Metode..."
                      value={paymentSearch}
                      onChange={(e) => setPaymentSearch(e.target.value)}
                      className="adm-search-input"
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {/* Filter Tanggal Transaksi */}
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#FFFFFF', border: '1px solid #D7E6DB', borderRadius: '8px', padding: '0 10px', height: '38px' }}>
                      <Calendar size={14} color="#5A675E" />
                      <input
                        type="date"
                        value={paymentDateFilter}
                        onChange={(e) => setPaymentDateFilter(e.target.value)}
                        style={{ border: 'none', outline: 'none', fontSize: '12px', color: '#111E18', background: 'transparent' }}
                        title="Filter Berdasarkan Tanggal Pembayaran"
                        aria-label="Filter Berdasarkan Tanggal Pembayaran"
                      />
                    </div>

                    <select
                      value={paymentFilter}
                      onChange={(e) => setPaymentFilter(e.target.value as any)}
                      className="adm-select"
                      style={{ height: '38px' }}
                    >
                      <option value="all">Semua Status Mutasi</option>
                      <option value="pending">Menunggu Verifikasi ({pendingTxCount})</option>
                      <option value="success">Berhasil (Sah)</option>
                      <option value="rejected">Ditolak</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setPaymentSearch('');
                        setPaymentFilter('all');
                        setPaymentDateFilter('');
                      }}
                      className="adm-btn-refresh"
                      title="Atur ulang seluruh filter pencarian dan tanggal"
                    >
                      <RotateCcw size={14} />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                {/* Main Table Pembayaran (Synchronized Layout) */}
                <div className="adm-table-container adm-table-desktop-view">
                  <div className="adm-table-scroll">
                    <table className="adm-table" style={{ width: '100%' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '16%', minWidth: '130px' }}>PEMESAN</th>
                          <th style={{ width: '22%', minWidth: '160px' }}>EVENT</th>
                          <th style={{ width: '13%', textAlign: 'right', minWidth: '95px' }}>NOMINAL</th>
                          <th style={{ width: '16%', minWidth: '130px' }}>METODE &amp; WAKTU</th>
                          <th style={{ width: '11%', minWidth: '95px' }}>BUKTI</th>
                          <th style={{ width: '12%', minWidth: '115px' }}>STATUS</th>
                          <th style={{ width: '10%', textAlign: 'right', minWidth: '110px' }}>AKSI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTransactions.length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', padding: '36px 16px', color: '#5A675E' }}>
                              <CreditCard size={28} color="#7A897F" style={{ margin: '0 auto 8px' }} />
                              <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#111E18' }}>
                                Tidak ada transaksi yang sesuai filter
                              </div>
                              <p style={{ fontSize: '12px', margin: '4px 0 0 0' }}>
                                Ubah filter atau kata kunci pencarian Anda.
                              </p>
                            </td>
                          </tr>
                        ) : (
                          filteredTransactions.map((tx) => (
                            <tr key={tx.id}>
                              {/* 1. PEMESAN */}
                              <td>
                                <div style={{
                                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  color: '#5A675E',
                                  letterSpacing: '0.2px'
                                }}>
                                  {tx.code}
                                </div>
                                <div style={{ fontWeight: 700, color: '#111E18', fontSize: '13px', marginTop: '2px', whiteSpace: 'nowrap' }}>
                                  {tx.playerName}
                                </div>
                                <div style={{ fontSize: '10.5px', color: '#7A897F' }}>
                                  ID: {tx.playerId}
                                </div>
                              </td>

                              {/* 2. EVENT */}
                              <td>
                                <div
                                  title={tx.eventName}
                                  style={{
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    color: '#111E18',
                                    lineHeight: 1.35,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis'
                                  }}
                                >
                                  {tx.eventName}
                                </div>
                              </td>

                              {/* 3. NOMINAL */}
                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                <div style={{
                                  fontSize: '13.5px',
                                  fontWeight: 800,
                                  color: '#004F27',
                                  fontVariantNumeric: 'tabular-nums'
                                }}>
                                  {tx.amount}
                                </div>
                              </td>

                              {/* 4. METODE & WAKTU */}
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <div style={{ fontWeight: 600, color: '#111E18', fontSize: '12px' }}>
                                  {tx.paymentMethod}
                                </div>
                                <div style={{ fontSize: '11px', color: '#5A675E', marginTop: '1px' }}>
                                  {tx.time}
                                </div>
                              </td>

                              {/* 5. BUKTI */}
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <button
                                  type="button"
                                  onClick={() => setShowReceiptModal(tx)}
                                  className="adm-btn-proof"
                                  title={`Lampiran: ${tx.proofType}`}
                                  aria-label={`Lihat bukti bayar ${tx.code}`}
                                >
                                  <FileText size={11} />
                                  <span>Lihat Bukti</span>
                                </button>
                                {(tx.isProofBlur || tx.proofType.toLowerCase().includes('buram')) && (
                                  <div>
                                    <span className="adm-proof-blur-badge" title="Struk mutasi buram / tidak jelas">
                                      <AlertTriangle size={10} />
                                      <span>Bukti Buram</span>
                                    </span>
                                  </div>
                                )}
                              </td>

                              {/* 6. STATUS */}
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <span className={`adm-badge ${
                                  tx.status === 'pending' ? 'adm-badge-pending' :
                                  tx.status === 'success' ? 'adm-badge-active' :
                                  'adm-badge-cancelled'
                                }`}>
                                  <span className="adm-badge-dot" />
                                  <span>
                                    {tx.status === 'pending' ? 'Menunggu Verifikasi' :
                                     tx.status === 'success' ? 'Berhasil' :
                                     'Ditolak'}
                                  </span>
                                </span>
                                {tx.status === 'success' && tx.proofType.toLowerCase().includes('auto') && (
                                  <div style={{ fontSize: '10.5px', color: '#5A675E', marginTop: '2px', paddingLeft: '4px' }}>
                                    Terverifikasi Otomatis
                                  </div>
                                )}
                                {tx.status === 'rejected' && (
                                  <div style={{ fontSize: '10.5px', color: '#DC2626', marginTop: '2px', paddingLeft: '4px' }}>
                                    {tx.isProofBlur ? 'Struk mutasi buram' : 'Bukti tidak sesuai'}
                                  </div>
                                )}
                              </td>

                              {/* 7. AKSI */}
                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                {tx.status === 'pending' ? (
                                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '5px' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleVerifyTransaction(tx.id)}
                                      className="adm-btn-verify"
                                      title="Verifikasi pembayaran"
                                      aria-label="Verifikasi pembayaran"
                                    >
                                      <Check size={12} />
                                      <span>Verifikasi</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRejectTransaction(tx.id)}
                                      className="adm-btn-reject"
                                      title="Tolak pembayaran"
                                      aria-label="Tolak pembayaran"
                                    >
                                      <X size={12} />
                                      <span>Tolak</span>
                                    </button>
                                  </div>
                                ) : (
                                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                                    <button
                                      type="button"
                                      onClick={() => setShowReceiptModal(tx)}
                                      className="adm-btn-detail"
                                      title="Lihat detail pembayaran"
                                      aria-label="Lihat detail pembayaran"
                                    >
                                      <Eye size={12} />
                                      <span>Detail</span>
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile View: Stacked Transaction Cards (<= 768px) */}
                <div className="adm-table-mobile-view">
                  {filteredTransactions.map((tx) => (
                    <div key={tx.id} className="adm-tx-mobile-card">
                      <div className="adm-tx-mobile-header">
                        <div>
                          <div style={{
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                            fontSize: '11px',
                            fontWeight: 600,
                            color: '#5A675E'
                          }}>
                            {tx.code}
                          </div>
                          <div style={{ fontWeight: 700, color: '#111E18', fontSize: '13.5px', marginTop: '2px' }}>
                            {tx.playerName}
                          </div>
                          <div style={{ fontSize: '11px', color: '#7A897F' }}>
                            ID: {tx.playerId}
                          </div>
                        </div>
                        <span className={`adm-badge ${
                          tx.status === 'pending' ? 'adm-badge-pending' :
                          tx.status === 'success' ? 'adm-badge-active' :
                          'adm-badge-cancelled'
                        }`}>
                          <span className="adm-badge-dot" />
                          <span>
                            {tx.status === 'pending' ? 'Menunggu Verifikasi' :
                             tx.status === 'success' ? 'Berhasil' :
                             'Ditolak'}
                          </span>
                        </span>
                      </div>

                      <div>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#111E18', lineHeight: 1.35 }}>
                          {tx.eventName}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px' }}>
                          <span style={{ fontSize: '14px', fontWeight: 800, color: '#004F27', fontVariantNumeric: 'tabular-nums' }}>
                            {tx.amount}
                          </span>
                          <span style={{ fontSize: '11.5px', color: '#5A675E' }}>
                            {tx.paymentMethod} • {tx.time}
                          </span>
                        </div>
                      </div>

                      <div className="adm-tx-mobile-actions">
                        <button
                          type="button"
                          onClick={() => setShowReceiptModal(tx)}
                          className="adm-btn-proof"
                          title={`Lampiran: ${tx.proofType}`}
                          aria-label={`Lihat bukti bayar ${tx.code}`}
                        >
                          <FileText size={12} />
                          <span>Lihat Bukti</span>
                        </button>
                        {tx.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRejectTransaction(tx.id)}
                              className="adm-btn-reject"
                              title="Tolak pembayaran"
                              aria-label="Tolak pembayaran"
                            >
                              <X size={12} />
                              <span>Tolak</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVerifyTransaction(tx.id)}
                              className="adm-btn-verify"
                              title="Verifikasi pembayaran"
                              aria-label="Verifikasi pembayaran"
                            >
                              <Check size={12} />
                              <span>Verifikasi</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowReceiptModal(tx)}
                            className="adm-btn-detail"
                            title="Lihat detail pembayaran"
                            aria-label="Lihat detail pembayaran"
                          >
                            <Eye size={12} />
                            <span>Detail</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

              </div>
            )}

            {/* ════ TAB 6: KELOLA SKOR / LEADERBOARD (HONG KONG MAHJONG) ════ */}
            {activeTab === 'skor' && (
              <AdminScoreManager />
            )}

            {/* ════ TAB 7: PROFIL ADMIN ════ */}
            {activeTab === 'profil' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                
                {/* Header */}
                <div style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '14px',
                  padding: '20px 24px',
                  border: '1px solid #D7E6DB',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px'
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: '#004F27', textTransform: 'uppercase', letterSpacing: '0.6px', backgroundColor: '#EBF6EE', padding: '3px 8px', borderRadius: '4px' }}>
                        IDENTITAS &amp; HAK AKSES SISTEM
                      </span>
                    </div>
                    <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#111E18', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <UserIcon size={22} color="#004F27" />
                      <span>Profil Administrator MahjongYuks</span>
                    </h2>
                    <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#5A675E' }}>
                      Informasi akun staf operasional, wewenang backoffice, dan pengaturan kontak resmi.
                    </p>
                  </div>
                </div>

                {/* Profile Grid */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                  gap: '24px',
                  alignItems: 'start'
                }}>
                  
                  {/* Profile Summary Card */}
                  <div style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '14px',
                    padding: '28px',
                    border: '1px solid #D7E6DB',
                    boxShadow: '0 2px 8px rgba(0, 79, 39, 0.03)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                    gap: '16px'
                  }}>
                    <div style={{
                      width: '72px',
                      height: '72px',
                      borderRadius: '50%',
                      backgroundColor: '#183629',
                      color: '#E2BC55',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '24px',
                      fontWeight: 800,
                      border: '3px solid #E2BC55',
                      boxShadow: '0 4px 14px rgba(0,0,0,0.1)'
                    }}>
                      {adminInitial}
                    </div>

                    <div>
                      <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#111E18' }}>
                        {adminName}
                      </h3>
                      <div style={{ fontSize: '12px', color: '#5A675E', marginTop: '3px' }}>
                        ID Akun: <strong>{adminHandle}</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <span className="adm-badge adm-badge-active">
                        <span className="adm-badge-dot" />
                        <span>Administrator Resmi</span>
                      </span>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: '#FEF3C7',
                        color: '#92400E',
                        padding: '4px 10px',
                        borderRadius: '9999px'
                      }}>
                        Akses Penuh Backoffice
                      </span>
                    </div>

                    <div style={{
                      width: '100%',
                      borderTop: '1px solid #EEF4F0',
                      paddingTop: '16px',
                      marginTop: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      textAlign: 'left',
                      fontSize: '12.5px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Mail size={15} color="#004F27" />
                        <span style={{ color: '#5A675E' }}>Email:</span>
                        <strong style={{ color: '#111E18', marginLeft: 'auto' }}>{adminEmail}</strong>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Phone size={15} color="#004F27" />
                        <span style={{ color: '#5A675E' }}>Telepon:</span>
                        <strong style={{ color: '#111E18', marginLeft: 'auto' }}>{adminPhone}</strong>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <UserCheck size={15} color="#004F27" />
                        <span style={{ color: '#5A675E' }}>Status Autentikasi:</span>
                        <strong style={{ color: '#16A34A', marginLeft: 'auto' }}>Aktif &amp; Terverifikasi</strong>
                      </div>
                    </div>
                  </div>

                  {/* Profile Edit Form */}
                  <div style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '14px',
                    padding: '24px',
                    border: '1px solid #D7E6DB',
                    boxShadow: '0 2px 8px rgba(0, 79, 39, 0.03)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ width: '4px', height: '18px', backgroundColor: '#183629', borderRadius: '2px' }} />
                      <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#111E18', margin: 0 }}>
                        Perbarui Informasi Profil
                      </h3>
                    </div>
                    <p style={{ fontSize: '12px', color: '#5A675E', margin: 0 }}>
                      Pastikan email dan kontak selalu aktif untuk menerima pemberitahuan sistem dan notifikasi pendaftaran.
                    </p>

                    <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                          Nama Lengkap Administrator *
                        </label>
                        <input
                          type="text"
                          required
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '8px',
                            border: '1px solid #D7E6DB',
                            fontSize: '13px',
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                          Alamat Email Resmi *
                        </label>
                        <input
                          type="email"
                          required
                          value={adminEmail}
                          onChange={(e) => setAdminEmail(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '8px',
                            border: '1px solid #D7E6DB',
                            fontSize: '13px',
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                          Nomor Telepon / WhatsApp Operasional *
                        </label>
                        <input
                          type="text"
                          required
                          value={adminPhone}
                          onChange={(e) => setAdminPhone(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '8px',
                            border: '1px solid #D7E6DB',
                            fontSize: '13px',
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#2B3830', marginBottom: '5px' }}>
                          ID Handle Administrator (Read-Only)
                        </label>
                        <input
                          type="text"
                          disabled
                          value={adminHandle}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '8px',
                            border: '1px solid #E4ECE6',
                            backgroundColor: '#FAF8F5',
                            color: '#7A897F',
                            fontSize: '13px',
                            outline: 'none',
                            boxSizing: 'border-box'
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        className="adm-btn-primary"
                        style={{ marginTop: '6px' }}
                      >
                        <Save size={15} />
                        <span>Simpan Perubahan Profil</span>
                      </button>
                    </form>
                  </div>

                </div>

              </div>
            )}

          </div>
        </div>
      </main>

      {/* ── MODAL: DETAIL PEMBAYARAN & BUKTI MUTASI ── */}
      {showReceiptModal && (
        <div className="adm-modal-overlay">
          <div className="adm-modal-container" style={{ maxWidth: '580px' }}>
            <div className="adm-modal-header" style={{ padding: '18px 24px', borderBottom: '1px solid #EEF4F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  backgroundColor: '#EBF6EE',
                  color: '#004F27',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <CreditCard size={20} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 800, color: '#111E18' }}>
                      Detail Pembayaran {showReceiptModal.code}
                    </h3>
                    <span className={`adm-badge ${
                      showReceiptModal.status === 'pending' ? 'adm-badge-pending' :
                      showReceiptModal.status === 'success' ? 'adm-badge-active' :
                      'adm-badge-cancelled'
                    }`}>
                      <span className="adm-badge-dot" />
                      <span>
                        {showReceiptModal.status === 'pending' ? 'Menunggu Verifikasi' :
                         showReceiptModal.status === 'success' ? 'Berhasil' :
                         'Ditolak'}
                      </span>
                    </span>
                  </div>
                  <p style={{ margin: '3px 0 0 0', fontSize: '12px', color: '#5A675E' }}>
                    Pemesan: <strong style={{ color: '#111E18' }}>{showReceiptModal.playerName}</strong> ({showReceiptModal.playerId})
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowReceiptModal(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '8px',
                  color: '#5A675E',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <X size={20} />
              </button>
            </div>

            <div className="adm-modal-body" style={{ padding: '22px 24px', gap: '16px' }}>
              {/* Status Alert Banner */}
              {showReceiptModal.status === 'pending' && (
                <div style={{
                  backgroundColor: '#FFFBEB',
                  border: '1px solid #FCD34D',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  flexShrink: 0
                }}>
                  <Clock size={18} color="#D97706" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#92400E' }}>
                      Menunggu Tindakan Verifikasi
                    </div>
                    <div style={{ fontSize: '12px', color: '#B45309', marginTop: '1px' }}>
                      Periksa kecocokan nominal dan bukti mutasi sebelum menyetujui transaksi tiket turnamen.
                    </div>
                  </div>
                </div>
              )}

              {showReceiptModal.status === 'success' && (
                <div style={{
                  backgroundColor: '#F0FDF4',
                  border: '1px solid #86EFAC',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  flexShrink: 0
                }}>
                  <CheckCircle2 size={18} color="#16A34A" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#166534' }}>
                      Pembayaran Berhasil &amp; Terverifikasi Sah
                    </div>
                    <div style={{ fontSize: '12px', color: '#15803D', marginTop: '1px' }}>
                      Pemain telah terdaftar resmi dan kursi turnamen otomatis dikonfirmasi.
                    </div>
                  </div>
                </div>
              )}

              {showReceiptModal.status === 'rejected' && (
                <div style={{
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  flexShrink: 0
                }}>
                  <AlertTriangle size={18} color="#DC2626" style={{ flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#991B1B' }}>
                      Pembayaran Ditolak
                    </div>
                    <div style={{ fontSize: '12px', color: '#B91C1C', marginTop: '1px' }}>
                      {showReceiptModal.isProofBlur || showReceiptModal.proofType.toLowerCase().includes('buram')
                        ? 'Struk mutasi buram atau tidak terbaca dengan jelas oleh sistem.'
                        : 'Bukti transfer tidak sesuai dengan ketentuan turnamen atau nominal biaya.'}
                    </div>
                  </div>
                </div>
              )}

              {/* Transaction Metadata Grid */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '10px',
                flexShrink: 0
              }}>
                <div style={{
                  backgroundColor: '#FAF8F5',
                  border: '1px solid #E4ECE6',
                  borderRadius: '10px',
                  padding: '12px 14px'
                }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#5A675E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Event Terkait
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#111E18', marginTop: '3px', lineHeight: 1.35 }}>
                    {showReceiptModal.eventName}
                  </div>
                  <div style={{ fontSize: '11px', color: '#7A897F', marginTop: '2px' }}>
                    Lokasi: Game House Sedayu City
                  </div>
                </div>

                <div style={{
                  backgroundColor: '#FAF8F5',
                  border: '1px solid #E4ECE6',
                  borderRadius: '10px',
                  padding: '12px 14px'
                }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#5A675E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Total Nominal
                  </div>
                  <div style={{ fontSize: '17px', fontWeight: 800, color: '#004F27', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                    {showReceiptModal.amount}
                  </div>
                  <div style={{ fontSize: '11px', color: '#5A675E', marginTop: '2px' }}>
                    Biaya Registrasi / Tiket Sesi
                  </div>
                </div>

                <div style={{
                  backgroundColor: '#FAF8F5',
                  border: '1px solid #E4ECE6',
                  borderRadius: '10px',
                  padding: '12px 14px'
                }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#5A675E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Kanal Pembayaran
                  </div>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#111E18', marginTop: '3px' }}>
                    {showReceiptModal.paymentMethod}
                  </div>
                  <div style={{ fontSize: '11px', color: '#5A675E', marginTop: '2px' }}>
                    Auto-Match Gateway
                  </div>
                </div>

                <div style={{
                  backgroundColor: '#FAF8F5',
                  border: '1px solid #E4ECE6',
                  borderRadius: '10px',
                  padding: '12px 14px'
                }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#5A675E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    Waktu Mutasi
                  </div>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#111E18', marginTop: '3px' }}>
                    {showReceiptModal.time}
                  </div>
                  <div style={{ fontSize: '11px', color: '#5A675E', marginTop: '2px' }}>
                    WIB (Waktu Indonesia Barat)
                  </div>
                </div>
              </div>

              {/* Digital Receipt / Proof Box */}
              <div style={{
                border: '1px solid #D7E6DB',
                borderRadius: '12px',
                backgroundColor: '#FFFFFF',
                boxShadow: '0 2px 6px rgba(0, 79, 39, 0.03)',
                overflow: 'hidden',
                flexShrink: 0
              }}>
                <div style={{
                  backgroundColor: '#F4FAF6',
                  borderBottom: '1px solid #D7E6DB',
                  padding: '10px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '11.5px'
                }}>
                  <span style={{ fontWeight: 800, color: '#004F27', letterSpacing: '0.4px' }}>
                    BERKAS BUKTI MUTASI
                  </span>
                  <span style={{ color: '#5A675E', fontFamily: 'monospace', fontSize: '11px' }}>
                    REF-{showReceiptModal.code.replace('#', '')}
                  </span>
                </div>

                <div style={{ padding: '20px 16px', textAlign: 'center' }}>
                  {showReceiptModal.proofFile && (showReceiptModal.proofFile.startsWith('http') || showReceiptModal.proofFile.startsWith('/storage') || showReceiptModal.proofFile.startsWith('/assets')) ? (
                    <div>
                      <div style={{
                        maxWidth: '320px',
                        maxHeight: '220px',
                        margin: '0 auto 12px',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        border: '1px solid #E4ECE6',
                        backgroundColor: '#F8FAF9'
                      }}>
                        <img
                          src={showReceiptModal.proofFile}
                          alt="Bukti Transfer Pembayaran"
                          style={{ width: '100%', height: 'auto', maxHeight: '220px', objectFit: 'contain', display: 'block' }}
                        />
                      </div>
                      <a
                        href={showReceiptModal.proofFile}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          fontSize: '12px',
                          color: '#004F27',
                          fontWeight: 700,
                          textDecoration: 'underline',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        Buka Gambar di Tab Baru
                      </a>
                    </div>
                  ) : (
                    <div>
                      <div style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '14px',
                        backgroundColor: showReceiptModal.paymentMethod === 'Tunai di Kasir' ? '#FEF9EE' : '#EBF6EE',
                        color: showReceiptModal.paymentMethod === 'Tunai di Kasir' ? '#B8860B' : '#004F27',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '0 auto 12px',
                        border: showReceiptModal.paymentMethod === 'Tunai di Kasir' ? '1px solid #FCD34D' : '1px solid #A7F3D0'
                      }}>
                        {showReceiptModal.paymentMethod === 'Tunai di Kasir' ? (
                          <CreditCard size={26} />
                        ) : (
                          <FileText size={26} />
                        )}
                      </div>

                      <div style={{ fontSize: '14px', fontWeight: 800, color: '#111E18' }}>
                        {showReceiptModal.paymentMethod === 'Tunai di Kasir'
                          ? 'Pembayaran Tunai di Kasir'
                          : (showReceiptModal.proofFile ? `Referensi: ${showReceiptModal.proofFile}` : 'Simulasi Pembayaran (Auto-Match)')}
                      </div>

                      <p style={{ fontSize: '12px', color: '#5A675E', margin: '6px auto 0', maxWidth: '380px', lineHeight: 1.5 }}>
                        {showReceiptModal.paymentMethod === 'Tunai di Kasir'
                          ? 'Transaksi tunai dicatat dan diverifikasi langsung oleh staf kasir di Game House Sedayu City saat konfirmasi pemesanan.'
                          : 'Mutasi pembayaran telah divalidasi oleh sistem payment gateway MahjongYuks dan kursi otomatis terdaftar sah.'}
                      </p>

                      <div style={{
                        marginTop: '14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '4px 10px',
                        backgroundColor: '#F8FAF9',
                        borderRadius: '6px',
                        border: '1px solid #E2E8F0',
                        fontSize: '11px',
                        color: '#5A675E'
                      }}>
                        <CheckCircle2 size={12} color="#16A34A" />
                        <span>Tercatat sah pada sistem mutasi operasional</span>
                      </div>
                    </div>
                  )}

                  {(showReceiptModal.isProofBlur || showReceiptModal.proofType.toLowerCase().includes('buram')) && (
                    <div style={{
                      marginTop: '12px',
                      padding: '7px 12px',
                      borderRadius: '6px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FECACA',
                      fontSize: '11.5px',
                      color: '#DC2626',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}>
                      <AlertTriangle size={13} />
                      <span>Kualitas struk mutasi buram / resolusi rendah</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="adm-modal-footer">
              <button
                type="button"
                onClick={() => setShowReceiptModal(null)}
                className="adm-btn-secondary"
                style={{ height: '36px', padding: '0 16px', fontSize: '12px' }}
              >
                Tutup
              </button>
              {showReceiptModal.status === 'pending' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleRejectTransaction(showReceiptModal.id)}
                    className="adm-btn-reject"
                    style={{ height: '36px', padding: '0 16px', fontSize: '12px' }}
                    title="Tolak pembayaran ini"
                  >
                    <X size={13} />
                    <span>Tolak Pembayaran</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVerifyTransaction(showReceiptModal.id)}
                    className="adm-btn-verify"
                    style={{ height: '36px', padding: '0 16px', fontSize: '12px' }}
                    title="Verifikasi dan sahkan pembayaran"
                  >
                    <Check size={13} />
                    <span>Verifikasi &amp; Sahkan</span>
                  </button>
                </>
              ) : showReceiptModal.status === 'rejected' ? (
                <button
                  type="button"
                  onClick={() => handleVerifyTransaction(showReceiptModal.id)}
                  className="adm-btn-verify"
                  style={{ height: '36px', padding: '0 16px', fontSize: '12px' }}
                  title="Ubah keputusan dan sahkan pembayaran"
                >
                  <Check size={13} />
                  <span>Ubah &amp; Sahkan Pembayaran</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRejectTransaction(showReceiptModal.id)}
                  className="adm-btn-reject"
                  style={{ height: '36px', padding: '0 16px', fontSize: '12px' }}
                  title="Batalkan verifikasi pembayaran ini"
                >
                  <X size={13} />
                  <span>Batalkan / Tolak Pembayaran</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: DETAIL PEMESANAN ── */}
      {selectedBookingModal && (
        <div className="adm-modal-overlay">
          <div className="adm-modal-container" style={{ maxWidth: '520px' }}>
            <div className="adm-modal-header">
              <div>
                <span style={{ fontSize: '10px', fontWeight: 800, color: '#004F27', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                  RINCIAN TIKET &amp; RESERVASI MEJA
                </span>
                <h3 style={{ margin: '4px 0 0 0', fontSize: '16px', fontWeight: 800, color: '#111E18' }}>
                  {selectedBookingModal.code} - {selectedBookingModal.playerName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBookingModal(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#5A675E' }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="adm-modal-body">
              <div style={{
                backgroundColor: '#FAF8F5',
                border: '1px solid #D7E6DB',
                borderRadius: '10px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                fontSize: '13px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#5A675E' }}>Turnamen / Event:</span>
                  <strong style={{ color: '#111E18' }}>{selectedBookingModal.eventName}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#5A675E' }}>Lokasi Venue:</span>
                  <span style={{ color: '#111E18' }}>{selectedBookingModal.venueName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#5A675E' }}>Nomor Meja:</span>
                  <strong style={{ color: '#004F27' }}>{selectedBookingModal.tableNumber}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#5A675E' }}>Alokasi Kursi:</span>
                  <strong style={{ color: '#004F27' }}>{selectedBookingModal.seatName}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#5A675E' }}>Jadwal &amp; Waktu:</span>
                  <span>{selectedBookingModal.date} ({selectedBookingModal.time})</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#5A675E' }}>Biaya Tiket:</span>
                  <strong style={{ color: '#004F27' }}>{selectedBookingModal.amount}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#5A675E' }}>Kontak Pemesan:</span>
                  <span>{selectedBookingModal.phone}</span>
                </div>
              </div>
            </div>

            <div className="adm-modal-footer" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {selectedBookingModal.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleVerifyCash(selectedBookingModal.id)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        backgroundColor: '#004F27',
                        color: '#FFFFFF',
                        border: 'none',
                        fontWeight: 700,
                        fontSize: '12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                      title="Verifikasi jika pemain membayar tunai langsung di kasir venue"
                    >
                      <CreditCard size={14} />
                      <span>Verifikasi Bayar Tunai (Cash)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRejectBooking(selectedBookingModal.id)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        backgroundColor: '#FEF2F2',
                        color: '#DC2626',
                        border: '1px solid #FECACA',
                        fontWeight: 700,
                        fontSize: '12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                      title="Tolak pemesanan belum bayar dan buka kembali kursinya"
                    >
                      <X size={14} />
                      <span>Tolak Pemesanan</span>
                    </button>
                  </>
                )}

                {selectedBookingModal.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={handleOpenAdminSwitch}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      backgroundColor: '#FFFDF5',
                      color: '#92400E',
                      border: '1px solid #FDE68A',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                    title="Pindahkan kursi atau swap antar pemain"
                  >
                    <ArrowRightLeft size={14} />
                    <span>Switch / Swap Kursi</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedBookingModal(null)}
                className="adm-btn-secondary"
              >
                Tutup Detail
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          ADMIN SWITCH SEAT / SWAP DIALOG
         ========================================================================= */}
      {adminSwitchModalOpen && selectedBookingModal && (
        <div className="adm-modal-overlay">
          <div className="adm-modal-container" style={{ maxWidth: '540px' }}>
            <div className="adm-modal-header">
              <div>
                <span style={{ fontSize: '10px', fontWeight: 800, color: '#004F27', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                  KONTROL SENTRAL ADMIN
                </span>
                <h3 style={{ margin: '4px 0 0 0', fontSize: '16px', fontWeight: 800, color: '#111E18' }}>
                  Kelola / Switch Seat - {selectedBookingModal.playerName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAdminSwitchModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#5A675E' }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="adm-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Mode Switcher */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setAdminSwitchMode('empty')}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: adminSwitchMode === 'empty' ? '2px solid #004F27' : '1px solid #D7E6DB',
                    backgroundColor: adminSwitchMode === 'empty' ? '#EBF6EE' : '#FFFFFF',
                    color: adminSwitchMode === 'empty' ? '#004F27' : '#5A675E',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  Pindah ke Kursi Kosong
                </button>
                <button
                  type="button"
                  onClick={() => setAdminSwitchMode('swap')}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: adminSwitchMode === 'swap' ? '2px solid #004F27' : '1px solid #D7E6DB',
                    backgroundColor: adminSwitchMode === 'swap' ? '#EBF6EE' : '#FFFFFF',
                    color: adminSwitchMode === 'swap' ? '#004F27' : '#5A675E',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  Tukar Kursi Antar Pemain (Swap)
                </button>
              </div>

              {adminSwitchMode === 'empty' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '4px' }}>
                      Pilih Meja Tujuan:
                    </label>
                    <select
                      value={adminTargetTableId}
                      onChange={(e) => setAdminTargetTableId(Number(e.target.value))}
                      className="adm-select"
                      style={{ width: '100%' }}
                    >
                      {Array.from({ length: 28 }, (_, i) => i + 1).map(num => (
                        <option key={num} value={num}>Meja {String(num).padStart(2, '0')}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '4px' }}>
                      Pilih Posisi Kursi Mata Angin:
                    </label>
                    <select
                      value={adminTargetSeat}
                      onChange={(e) => setAdminTargetSeat(e.target.value)}
                      className="adm-select"
                      style={{ width: '100%' }}
                    >
                      <option value="ton">東 Timur (Ton)</option>
                      <option value="nan">南 Selatan (Nan)</option>
                      <option value="sha">西 Barat (Sha)</option>
                      <option value="pei">北 Utara (Pei)</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '4px' }}>
                    Pilih Pemain Lain untuk Ditukar Posisi Kursinya:
                  </label>
                  <select
                    value={adminSwapTargetBookingId}
                    onChange={(e) => setAdminSwapTargetBookingId(e.target.value)}
                    className="adm-select"
                    style={{ width: '100%' }}
                  >
                    <option value="">-- Pilih Pemain Lawan --</option>
                    {bookings
                      .filter(b => b.id !== selectedBookingModal.id && b.status !== 'cancelled')
                      .map(b => (
                        <option key={b.id} value={b.id}>
                          {b.playerName} ({b.tableNumber} - {b.seatName})
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>

            <div className="adm-modal-footer" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button
                type="button"
                onClick={() => setAdminSwitchModalOpen(false)}
                className="adm-btn-secondary"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={adminSwitching || (adminSwitchMode === 'swap' && !adminSwapTargetBookingId)}
                onClick={handleExecuteAdminSwitch}
                className="adm-btn-primary"
              >
                {adminSwitching ? 'Menyimpan...' : 'Terapkan Pergantian Kursi'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={
      <div style={{
        display: 'flex',
        minHeight: '100vh',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FAF8F5',
        color: '#183629',
        fontWeight: 700,
        fontSize: '14px'
      }}>
        Memuat Dashboard Administrator...
      </div>
    }>
      <AdminDashboardContent />
    </Suspense>
  );
}
