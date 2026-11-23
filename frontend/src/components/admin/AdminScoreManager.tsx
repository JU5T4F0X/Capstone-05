'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import ApiClient from '@/lib/api';
import {
  Award,
  RotateCcw,
  Clock,
  CheckCircle,
  AlertTriangle,
  History,
  X,
  ChevronRight,
  Sparkles,
  Zap,
  Layers,
  Search,
  Filter,
  RefreshCw,
  Trophy,
  Users,
  ShieldAlert,
  Info,
  Lock,
  Unlock,
  Edit3,
  FileText,
  Calendar,
  Eye,
  Table as TableIcon,
  Check,
} from 'lucide-react';
import {
  HK_HANDS_LIST,
  HK_POINTS_TABLE,
  calculateHkScore,
  HkHandDefinition,
} from '@/lib/hk-mahjong';

// ── TYPES & INTERFACES ──────────────────────────────────────────────────
type ScoreSubTab = 'desk_wasit' | 'matriks_meja' | 'manajemen_revisi' | 'klasemen_ledger';

interface SessionData {
  id: number;
  nama_sesi: string;
  tanggal_formatted?: string;
  waktu_mulai?: string;
  waktu_selesai?: string;
  status: string;
  is_playable: boolean;
  total_tables: number;
  total_active_wins: number;
  is_score_editable?: boolean;
  lock_deadline_formatted?: string;
  remaining_seconds?: number;
}

interface TablePlayerData {
  player_id: number;
  user_id?: number;
  nama: string;
  email: string;
  seat_wind: string;
  tingkat_kemahiran: string;
  wins_count: number;
  points_won: number;
}

interface GameTableData {
  id: number;
  nomor_meja: string;
  status: string;
  current_round: {
    id: number;
    round_number: number;
    status: string;
  };
  players: TablePlayerData[];
}

interface WinRecordHistoryItem {
  id: number;
  sesi_id?: number;
  event_id?: number;
  event_name?: string;
  round_number: number;
  table_id?: number;
  table_name: string;
  winner_name: string;
  winner_id: number;
  win_method: string;
  win_method_label: string;
  discarder_name: string | null;
  discarder_id: number | null;
  fan: number;
  points_awarded: number;
  hand_codes: string[];
  hands: Array<{ code: string; name: string; name_id?: string; fan: number }>;
  is_voided: boolean;
  void_reason?: string | null;
  is_revised?: boolean;
  revision_count?: number;
  last_revised_at?: string;
  revisions?: Array<{
    id: number;
    admin_name: string;
    previous_winner_name: string;
    new_winner_name: string;
    previous_fan: number;
    new_fan: number;
    previous_points: number;
    new_points: number;
    alasan_revisi: string;
    revised_at: string;
  }>;
  is_editable?: boolean;
  lock_deadline?: string;
  lock_deadline_formatted?: string;
  remaining_seconds?: number;
  created_at: string;
  created_at_formatted?: string;
}

interface UndoToastData {
  recordId: number;
  roundNumber: number;
  tableName: string;
  winnerName: string;
  points: number;
  fan: number;
  expiresAt: number;
}

export default function AdminScoreManager() {
  // ── ACTIVE SUB TAB ─────────────────────────────────────────────────────
  const [activeSubTab, setActiveSubTab] = useState<ScoreSubTab>('desk_wasit');

  // ── SESSIONS & TABLES ──────────────────────────────────────────────────
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);

  const [tables, setTables] = useState<GameTableData[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [loadingTables, setLoadingTables] = useState(false);

  // ── WINNER & METHOD (DESK WASIT) ──────────────────────────────────────
  const [selectedWinnerId, setSelectedWinnerId] = useState<number | null>(null);
  const [winMethod, setWinMethod] = useState<'self_draw' | 'discard'>('self_draw');
  const [selectedDiscarderId, setSelectedDiscarderId] = useState<number | null>(null);

  // ── HAND SELECTION ─────────────────────────────────────────────────────
  const [handMode, setHandMode] = useState<'combination' | 'fast'>('combination');
  const [selectedHandCodes, setSelectedHandCodes] = useState<string[]>(['all_triplets']);
  const [showPointsTable, setShowPointsTable] = useState(false);

  // ── LEADERBOARD STATE ──────────────────────────────────────────────────
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('all');
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [seasonName, setSeasonName] = useState('Season 2025/2026');

  // ── UNDO TOAST (7 DETIK) ───────────────────────────────────────────────
  const [undoToast, setUndoToast] = useState<UndoToastData | null>(null);
  const [toastProgress, setToastProgress] = useState(100);
  const [isUndoing, setIsUndoing] = useState(false);

  // ── SESSION HISTORY & REVISION HUB ─────────────────────────────────────
  const [sessionHistory, setSessionHistory] = useState<WinRecordHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [revisionSearch, setRevisionSearch] = useState('');
  const [revisionStatusFilter, setRevisionStatusFilter] = useState<'all' | 'active' | 'revised' | 'voided'>('all');

  // ── VOID MODAL ─────────────────────────────────────────────────────────
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [activeRecordForVoid, setActiveRecordForVoid] = useState<WinRecordHistoryItem | null>(null);
  const [voidReasonInput, setVoidReasonInput] = useState('');
  const [isSubmittingVoid, setIsSubmittingVoid] = useState(false);

  // ── REVISION MODAL STATE (24 JAM REVISION HUB) ─────────────────────────
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [activeRecordForRevision, setActiveRecordForRevision] = useState<WinRecordHistoryItem | null>(null);
  const [revisedWinnerId, setRevisedWinnerId] = useState<number | null>(null);
  const [revisedWinMethod, setRevisedWinMethod] = useState<'self_draw' | 'discard'>('self_draw');
  const [revisedDiscarderId, setRevisedDiscarderId] = useState<number | null>(null);
  const [revisedHandCodes, setRevisedHandCodes] = useState<string[]>([]);
  const [revisionReason, setRevisionReason] = useState('');
  const [isSubmittingRevision, setIsSubmittingRevision] = useState(false);

  // ── AUDIT TRAIL MODAL (RIWAYAT SEBELUM VS SESUDAH) ────────────────────
  const [auditTrailModalOpen, setAuditTrailModalOpen] = useState(false);
  const [selectedRecordForAudit, setSelectedRecordForAudit] = useState<WinRecordHistoryItem | null>(null);

  // ── MATCH EXPLORER STATE (MATRIKS MEJA & RONDE) ────────────────────────
  const [explorerSessions, setExplorerSessions] = useState<any[]>([]);
  const [loadingExplorer, setLoadingExplorer] = useState(false);

  // ── PLAYER LEDGER MODAL (BUKU BESAR POIN ATLET) ───────────────────────
  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);

  // ── AUDIT & SYNC MODAL ─────────────────────────────────────────────────
  const [auditSyncModalOpen, setAuditSyncModalOpen] = useState(false);
  const [auditSyncData, setAuditSyncData] = useState<any>(null);
  const [isSyncingAudit, setIsSyncingAudit] = useState(false);

  // ── RESET SEASON MODAL ─────────────────────────────────────────────────
  const [showResetModal, setShowResetModal] = useState(false);
  const [newSeasonInput, setNewSeasonInput] = useState('');
  const [isResettingSeason, setIsResettingSeason] = useState(false);

  // ── SUBMITTING STATE ───────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // ── REALTIME TICK CLOCK UNTUK COUNTDOWN 24 JAM ─────────────────────────
  const [currentTimeTick, setCurrentTimeTick] = useState<number>(Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTimeTick(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // ── FETCH SESSIONS ─────────────────────────────────────────────────────
  const fetchSessions = useCallback(async () => {
    try {
      const res = await ApiClient.getHkSessions('active');
      if (res.success && Array.isArray(res.data)) {
        setSessions(res.data);
        if (res.data.length > 0) {
          const urlParamSession = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('session_id') : null;
          const targetSessionId = urlParamSession ? Number(urlParamSession) : selectedSessionId;
          const currentValid = res.data.find((s: SessionData) => s.id === targetSessionId && s.is_playable);
          if (currentValid) {
            setSelectedSessionId(currentValid.id);
          } else {
            const playable = res.data.find((s: SessionData) => s.is_playable) || res.data[0];
            setSelectedSessionId(playable.id);
          }
        } else {
          setSelectedSessionId(null);
        }
      }
    } catch (e) {
      console.error('Error fetching HK sessions:', e);
    } finally {
      setLoadingSessions(false);
    }
  }, [selectedSessionId]);

  // ── FETCH TABLES FOR SELECTED SESSION ─────────────────────────────────
  const fetchTables = useCallback(async (sessionId: number) => {
    setLoadingTables(true);
    try {
      const res = await ApiClient.getHkTables(sessionId);
      if (res.success && res.data && Array.isArray(res.data)) {
        setTables(res.data);
        if (!selectedTableId || !res.data.some((t: GameTableData) => t.id === selectedTableId)) {
          setSelectedTableId(res.data[0]?.id || null);
        }
      }
    } catch (e) {
      console.error('Error fetching HK tables:', e);
    } finally {
      setLoadingTables(false);
    }
  }, [selectedTableId]);

  // ── FETCH LEADERBOARD ──────────────────────────────────────────────────
  const fetchLeaderboard = useCallback(async (silent = false) => {
    if (!silent) setLoadingLeaderboard(true);
    try {
      const res = await ApiClient.getLeaderboard({
        tier: tierFilter !== 'all' ? tierFilter : undefined,
        q: searchQuery || undefined,
      });
      if (res.success && Array.isArray(res.data)) {
        setLeaderboard(res.data);
        if ((res as any).season) setSeasonName((res as any).season);
      }
    } catch (e) {
      console.error('Error fetching HK leaderboard:', e);
    } finally {
      if (!silent) setLoadingLeaderboard(false);
    }
  }, [tierFilter, searchQuery]);

  // ── FETCH SESSION HISTORY ──────────────────────────────────────────────
  const fetchSessionHistory = useCallback(async (sessionId: number) => {
    setLoadingHistory(true);
    try {
      const res = await ApiClient.getHkSessionHistory(sessionId);
      if (res.success && Array.isArray(res.data)) {
        setSessionHistory(res.data);
      }
    } catch (e) {
      console.error('Error fetching HK session history:', e);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  // ── FETCH MATCH EXPLORER ───────────────────────────────────────────────
  const fetchMatchExplorer = useCallback(async () => {
    setLoadingExplorer(true);
    try {
      const res = await ApiClient.getHkMatchExplorer(
        selectedSessionId ? { session_id: selectedSessionId } : undefined
      );
      if (res.success && Array.isArray(res.data)) {
        setExplorerSessions(res.data);
      }
    } catch (e) {
      console.error('Error fetching HK match explorer:', e);
    } finally {
      setLoadingExplorer(false);
    }
  }, [selectedSessionId]);

  // Initial Data Load
  useEffect(() => {
    fetchSessions();
    fetchLeaderboard();
  }, [fetchSessions, fetchLeaderboard]);

  // Sync tables and history when session changes
  useEffect(() => {
    if (selectedSessionId) {
      fetchTables(selectedSessionId);
      fetchSessionHistory(selectedSessionId);
    }
  }, [selectedSessionId, fetchTables, fetchSessionHistory]);

  // Sync match explorer when entering that tab
  useEffect(() => {
    if (activeSubTab === 'matriks_meja') {
      fetchMatchExplorer();
    }
  }, [activeSubTab, fetchMatchExplorer]);

  // Realtime Polling: Perbarui leaderboard setiap 6 detik
  useEffect(() => {
    const timer = setInterval(() => {
      fetchLeaderboard(true);
    }, 6000);
    return () => clearInterval(timer);
  }, [fetchLeaderboard]);

  // ── SELECTED TABLE & PLAYERS ───────────────────────────────────────────
  const currentTable = useMemo(() => {
    return tables.find((t) => t.id === selectedTableId) || tables[0] || null;
  }, [tables, selectedTableId]);

  const selectedSession = useMemo(() => {
    return sessions.find((s) => s.id === selectedSessionId) || null;
  }, [sessions, selectedSessionId]);

  // Reset Winner & Discarder if table changes
  useEffect(() => {
    if (currentTable && currentTable.players && currentTable.players.length > 0) {
      const defaultWinner = currentTable.players[0].player_id;
      setSelectedWinnerId(defaultWinner);
      const otherPlayers = currentTable.players.filter((p) => p.player_id !== defaultWinner);
      setSelectedDiscarderId(otherPlayers[0]?.player_id || null);
    } else {
      setSelectedWinnerId(null);
      setSelectedDiscarderId(null);
    }
  }, [selectedTableId, currentTable]);

  // ── HAND CODES TOGGLE HANDLER ──────────────────────────────────────────
  const toggleHandCode = (code: string) => {
    const handDef = HK_HANDS_LIST.find((h) => h.code === code);
    if (!handDef) return;

    if (handDef.isLimit) {
      setSelectedHandCodes([code]);
      return;
    }

    let updated = selectedHandCodes.filter((c) => {
      const d = HK_HANDS_LIST.find((h) => h.code === c);
      return !d?.isLimit;
    });

    if (updated.includes(code)) {
      updated = updated.filter((c) => c !== code);
    } else {
      updated.push(code);
    }

    if (updated.length === 0) {
      updated = ['all_triplets'];
    }

    setSelectedHandCodes(updated);
  };

  // ── REVISED HAND CODES TOGGLE HANDLER (FOR MODAL) ───────────────────────
  const toggleRevisedHandCode = (code: string) => {
    const handDef = HK_HANDS_LIST.find((h) => h.code === code);
    if (!handDef) return;

    if (handDef.isLimit) {
      setRevisedHandCodes([code]);
      return;
    }

    let updated = revisedHandCodes.filter((c) => {
      const d = HK_HANDS_LIST.find((h) => h.code === c);
      return !d?.isLimit;
    });

    if (updated.includes(code)) {
      updated = updated.filter((c) => c !== code);
    } else {
      updated.push(code);
    }

    if (updated.length === 0) {
      updated = ['all_triplets'];
    }

    setRevisedHandCodes(updated);
  };

  // ── LIVE CALCULATION (DESK WASIT) ──────────────────────────────────────
  const liveCalculation = useMemo(() => {
    return calculateHkScore(selectedHandCodes, winMethod);
  }, [selectedHandCodes, winMethod]);

  // ── LIVE CALCULATION (REVISION MODAL) ───────────────────────────────────
  const revisionCalculation = useMemo(() => {
    return calculateHkScore(revisedHandCodes, revisedWinMethod);
  }, [revisedHandCodes, revisedWinMethod]);

  // ── SUBMIT WIN RECORD (DESK WASIT) ──────────────────────────────────────
  const handleSubmitWin = async () => {
    if (!selectedSessionId || !selectedTableId) {
      setFeedbackMsg({ text: 'Pilih sesi jadwal dan meja pertandingan terlebih dahulu.', type: 'error' });
      return;
    }

    if (!selectedWinnerId) {
      setFeedbackMsg({ text: 'Pilih atlet pemenang di meja ini.', type: 'error' });
      return;
    }

    if (winMethod === 'discard' && !selectedDiscarderId) {
      setFeedbackMsg({ text: 'Pilih pemain yang membuang tile (discarder).', type: 'error' });
      return;
    }

    if (!liveCalculation.isValid) {
      setFeedbackMsg({ text: liveCalculation.errorMessage || 'Pola tangan belum memenuhi syarat minimum 3 Fan.', type: 'error' });
      return;
    }

    setIsSubmitting(true);
    setFeedbackMsg(null);

    const idempotencyKey = `idemp-${selectedTableId}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    try {
      const res = await ApiClient.recordHkWin({
        sesi_id: selectedSessionId,
        game_table_id: selectedTableId,
        winner_id: selectedWinnerId,
        win_method: winMethod,
        discarder_id: winMethod === 'discard' ? selectedDiscarderId : null,
        hand_codes: selectedHandCodes,
        idempotency_key: idempotencyKey,
      });

      if (res.success && res.data) {
        const winnerObj = currentTable?.players.find((p) => p.player_id === selectedWinnerId);
        const winnerName = winnerObj?.nama || 'Pemenang';
        const points = res.data.points_awarded || liveCalculation.pointsAwarded;
        const fan = res.data.fan || liveCalculation.finalFan;

        setFeedbackMsg({
          text: `Kemenangan Ronde #${res.data.round_number} tercatat resmi! ${winnerName} mendapatkan +${points} Poin (${fan} Fan).`,
          type: 'success',
        });

        // Pasang Undo Toast (7 detik)
        setUndoToast({
          recordId: res.data.id,
          roundNumber: res.data.round_number,
          tableName: currentTable?.nomor_meja || 'Meja',
          winnerName,
          points,
          fan,
          expiresAt: Date.now() + 7000,
        });
        setToastProgress(100);

        // Perbarui data lokal secara instan
        if (selectedSessionId) {
          fetchTables(selectedSessionId);
          fetchSessionHistory(selectedSessionId);
        }
        fetchLeaderboard(true);
      } else {
        setFeedbackMsg({ text: res.message || 'Gagal menyimpan kemenangan ke sistem.', type: 'error' });
      }
    } catch (e: any) {
      setFeedbackMsg({ text: e.message || 'Terjadi kendala jaringan saat mencatat skor.', type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── UNDO TOAST TICKER ──────────────────────────────────────────────────
  useEffect(() => {
    if (!undoToast) return;
    const interval = 100;
    const timer = setInterval(() => {
      const remaining = undoToast.expiresAt - Date.now();
      if (remaining <= 0) {
        setUndoToast(null);
        setToastProgress(0);
      } else {
        setToastProgress(Math.max(0, (remaining / 7000) * 100));
      }
    }, interval);

    return () => clearInterval(timer);
  }, [undoToast]);

  // ── EXECUTE UNDO ACTION ────────────────────────────────────────────────
  const handleUndoWin = async () => {
    if (!undoToast) return;
    setIsUndoing(true);
    try {
      const res = await ApiClient.voidHkWin(undoToast.recordId, 'Dibatalkan seketika oleh wasit melalui aksi undo instan.');
      if (res.success) {
        setFeedbackMsg({
          text: `Aksi Undo Berhasil: Kemenangan Ronde #${undoToast.roundNumber} dibatalkan. Poin telah ditarik kembali.`,
          type: 'success',
        });
        setUndoToast(null);
        if (selectedSessionId) {
          fetchTables(selectedSessionId);
          fetchSessionHistory(selectedSessionId);
        }
        fetchLeaderboard(true);
      } else {
        setFeedbackMsg({ text: res.message || 'Gagal membatalkan kemenangan.', type: 'error' });
      }
    } catch (e: any) {
      setFeedbackMsg({ text: e.message || 'Gagal mengeksekusi undo.', type: 'error' });
    } finally {
      setIsUndoing(false);
    }
  };

  // ── BUKA MODAL REVISI SKOR (24 JAM WINDOW) ─────────────────────────────
  const handleOpenRevisionModal = (record: WinRecordHistoryItem) => {
    setActiveRecordForRevision(record);
    setRevisedWinnerId(record.winner_id);
    setRevisedWinMethod(record.win_method as 'self_draw' | 'discard');
    setRevisedDiscarderId(record.discarder_id || null);
    setRevisedHandCodes(record.hand_codes || ['all_triplets']);
    setRevisionReason('');
    setRevisionModalOpen(true);
  };

  // ── EXECUTE REVISION SKOR ──────────────────────────────────────────────
  const handleExecuteRevision = async () => {
    if (!activeRecordForRevision) return;

    if (!revisedWinnerId) {
      setFeedbackMsg({ text: 'Pilih atlet pemenang baru.', type: 'error' });
      return;
    }

    if (revisedWinMethod === 'discard' && !revisedDiscarderId) {
      setFeedbackMsg({ text: 'Pilih pemain yang membuang tile (discarder).', type: 'error' });
      return;
    }

    if (!revisionCalculation.isValid) {
      setFeedbackMsg({ text: revisionCalculation.errorMessage || 'Pola tangan tidak memenuhi syarat minimum 3 Fan.', type: 'error' });
      return;
    }

    if (!revisionReason.trim() || revisionReason.trim().length < 5) {
      setFeedbackMsg({ text: 'Alasan revisi wajib diisi minimal 5 karakter untuk keperluan audit perwasitan.', type: 'error' });
      return;
    }

    setIsSubmittingRevision(true);
    try {
      const res = await ApiClient.reviseHkWin(activeRecordForRevision.id, {
        winner_id: revisedWinnerId,
        win_method: revisedWinMethod,
        discarder_id: revisedWinMethod === 'discard' ? revisedDiscarderId : null,
        hand_codes: revisedHandCodes,
        alasan_revisi: revisionReason.trim(),
      });

      if (res.success) {
        setFeedbackMsg({
          text: `Skor Ronde #${activeRecordForRevision.round_number} di ${activeRecordForRevision.table_name} berhasil direvisi resmi! Leaderboard telah disinkronkan.`,
          type: 'success',
        });
        setRevisionModalOpen(false);
        setActiveRecordForRevision(null);

        // Refresh data
        if (selectedSessionId) {
          fetchTables(selectedSessionId);
          fetchSessionHistory(selectedSessionId);
        }
        if (activeSubTab === 'matriks_meja') {
          fetchMatchExplorer();
        }
        fetchLeaderboard(false);
      } else {
        setFeedbackMsg({ text: res.message || 'Gagal menyimpan revisi skor.', type: 'error' });
      }
    } catch (e: any) {
      setFeedbackMsg({ text: e.message || 'Terjadi kesalahan saat merevisi skor.', type: 'error' });
    } finally {
      setIsSubmittingRevision(false);
    }
  };

  // ── BUKA MODAL VOID PERMANEN ───────────────────────────────────────────
  const handleOpenVoidModal = (record: WinRecordHistoryItem) => {
    setActiveRecordForVoid(record);
    setVoidReasonInput('');
    setVoidModalOpen(true);
  };

  // ── EXECUTE VOID SKOR ──────────────────────────────────────────────────
  const handleExecuteVoid = async () => {
    if (!activeRecordForVoid) return;
    if (!voidReasonInput.trim()) {
      setFeedbackMsg({ text: 'Mohon cantumkan alasan pembatalan skor.', type: 'error' });
      return;
    }

    setIsSubmittingVoid(true);
    try {
      const res = await ApiClient.voidHkWin(activeRecordForVoid.id, voidReasonInput.trim());
      if (res.success) {
        setFeedbackMsg({
          text: `Skor Ronde #${activeRecordForVoid.round_number} berhasil dibatalkan. Leaderboard telah disesuaikan.`,
          type: 'success',
        });
        setVoidModalOpen(false);
        setActiveRecordForVoid(null);

        if (selectedSessionId) {
          fetchTables(selectedSessionId);
          fetchSessionHistory(selectedSessionId);
        }
        if (activeSubTab === 'matriks_meja') {
          fetchMatchExplorer();
        }
        fetchLeaderboard(false);
      } else {
        setFeedbackMsg({ text: res.message || 'Gagal membatalkan skor.', type: 'error' });
      }
    } catch (e: any) {
      setFeedbackMsg({ text: e.message || 'Gagal mengeksekusi pembatalan.', type: 'error' });
    } finally {
      setIsSubmittingVoid(false);
    }
  };

  // ── BUKA POINT LEDGER ATLET ────────────────────────────────────────────
  const handleOpenPlayerLedger = async (playerId: number) => {
    setLoadingLedger(true);
    setLedgerModalOpen(true);
    try {
      const res = await ApiClient.getHkPlayerLedger(playerId);
      if (res.success && res.data) {
        setLedgerData(res.data);
      } else {
        setLedgerData(null);
      }
    } catch (e) {
      console.error('Error fetching player ledger:', e);
      setLedgerData(null);
    } finally {
      setLoadingLedger(false);
    }
  };

  // ── EXECUTE AUDIT & SYNC LEADERBOARD ───────────────────────────────────
  const handleExecuteAuditSync = async () => {
    setIsSyncingAudit(true);
    try {
      const res = await ApiClient.verifyAndSyncHkScores();
      if (res.success && res.data) {
        setAuditSyncData(res.data);
        setAuditSyncModalOpen(true);
        fetchLeaderboard(false);
        setFeedbackMsg({
          text: 'Verifikasi & Sinkronisasi Leaderboard berhasil! Seluruh poin atlet 100% konsisten dengan riwayat pertandingan.',
          type: 'success',
        });
      }
    } catch (e: any) {
      setFeedbackMsg({ text: e.message || 'Gagal melakukan verifikasi leaderboard.', type: 'error' });
    } finally {
      setIsSyncingAudit(false);
    }
  };

  // ── EXECUTE ROLLOVER NEW SEASON ────────────────────────────────────────
  const handleExecuteResetSeason = async () => {
    if (!newSeasonInput.trim()) return;
    setIsResettingSeason(true);
    try {
      const res = await ApiClient.resetHkLeaderboard(newSeasonInput.trim());
      if (res.success) {
        setFeedbackMsg({
          text: `Rollover Musim Baru berhasil! Poin aktif telah dipindahkan ke ${newSeasonInput.trim()}.`,
          type: 'success',
        });
        setShowResetModal(false);
        fetchLeaderboard(false);
        fetchSessions();
      } else {
        setFeedbackMsg({ text: res.message || 'Gagal rollover musim baru.', type: 'error' });
      }
    } catch (e: any) {
      setFeedbackMsg({ text: e.message || 'Gagal mengeksekusi rollover musim baru.', type: 'error' });
    } finally {
      setIsResettingSeason(false);
    }
  };

  // ── FORMAT COUNTDOWN 24 JAM ────────────────────────────────────────────
  const formatTimeRemaining = (remainingSec: number) => {
    if (remainingSec <= 0) return 'Terkunci Permanen';
    const hours = Math.floor(remainingSec / 3600);
    const minutes = Math.floor((remainingSec % 3600) / 60);
    const seconds = remainingSec % 60;
    if (hours > 0) {
      return `${hours}j ${minutes}m tersisa`;
    }
    return `${minutes}m ${seconds}d tersisa`;
  };

  // ── FILTERED REVISION HUB LIST ─────────────────────────────────────────
  const filteredRevisionList = useMemo(() => {
    return sessionHistory.filter((item) => {
      // Status filter
      if (revisionStatusFilter === 'voided' && !item.is_voided) return false;
      if (revisionStatusFilter === 'revised' && (!item.is_revised || item.is_voided)) return false;
      if (revisionStatusFilter === 'active' && (item.is_voided || item.is_revised)) return false;

      // Search query
      if (revisionSearch) {
        const q = revisionSearch.toLowerCase();
        const winner = item.winner_name.toLowerCase();
        const discarder = (item.discarder_name || '').toLowerCase();
        const table = item.table_name.toLowerCase();
        return winner.includes(q) || discarder.includes(q) || table.includes(q);
      }
      return true;
    });
  }, [sessionHistory, revisionStatusFilter, revisionSearch]);

  const standardHands = HK_HANDS_LIST.filter((h) => h.category === 'standard' && h.fan > 0);
  const specialHands = HK_HANDS_LIST.filter((h) => h.category === 'special' || h.isLimit);

  // ───────────────────────────────────────────────────────────────────────
  // RENDER WORKSPACE
  // ───────────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* ── 1. HEADER & SUB-TAB NAVIGATION ────────────────────────────────── */}
      <div style={{
        backgroundColor: '#FFFFFF',
        borderRadius: '16px',
        padding: '24px 28px',
        border: '1px solid #D7E6DB',
        boxShadow: '0 2px 10px rgba(0, 79, 39, 0.03)',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <span style={{
                fontSize: '11px',
                fontWeight: 800,
                color: '#004F27',
                textTransform: 'uppercase',
                letterSpacing: '0.8px',
                backgroundColor: '#EBF6EE',
                padding: '3px 9px',
                borderRadius: '6px'
              }}>
                MODUL PERWASITAN HONG KONG STYLE • WRC AUDITED
              </span>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '11.5px',
                color: '#16A34A',
                fontWeight: 700,
                backgroundColor: '#F0FDF4',
                padding: '3px 8px',
                borderRadius: '6px',
                border: '1px solid #BBF7D0'
              }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#16A34A', display: 'inline-block' }} />
                Realtime Ledger Synced
              </span>
            </div>

            <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#111E18', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Award size={24} color="#004F27" />
              <span>Manajemen Skor, Riwayat Match &amp; Leaderboard Atlet</span>
            </h2>
            <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#5A675E' }}>
              Pusat perwasitan resmi: Input poin terverifikasi, riwayat pertandingan per meja/event, revisi berbatas waktu 24 jam, dan audit ledger atlet.
            </p>
          </div>

          {/* Action Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={isSyncingAudit}
              onClick={handleExecuteAuditSync}
              className="adm-btn-secondary"
              style={{
                fontSize: '12px',
                padding: '8px 14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: '#004F27',
                borderColor: '#BBF7D0',
                backgroundColor: '#F0FDF4',
                cursor: isSyncingAudit ? 'not-allowed' : 'pointer',
                fontWeight: 700,
              }}
              title="Audit integritas poin dan sinkronkan leaderboard"
            >
              <RefreshCw size={13} className={isSyncingAudit ? 'animate-spin' : ''} />
              <span>{isSyncingAudit ? 'Memverifikasi...' : 'Audit & Sinkronkan Skor'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNewSeasonInput(`Season ${new Date().getFullYear() + 1}/${new Date().getFullYear() + 2}`);
                setShowResetModal(true);
              }}
              className="adm-btn-secondary"
              style={{
                fontSize: '12px',
                padding: '8px 14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: '#DC2626',
                borderColor: '#FECACA',
                backgroundColor: '#FEF2F2',
                cursor: 'pointer',
                fontWeight: 600,
              }}
              title="Buka musim baru secara non-destructive"
            >
              <RotateCcw size={13} />
              <span>Rollover Musim Baru</span>
            </button>
          </div>
        </div>

        {/* Sub-Tabs Selector */}
        <div style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '1px solid #E4E0D8',
          paddingBottom: '2px',
          overflowX: 'auto'
        }}>
          {[
            { id: 'desk_wasit' as const, label: 'Desk Wasit Live', icon: Award, desc: 'Input Kemenangan Meja' },
            { id: 'matriks_meja' as const, label: 'Matriks Meja & Ronde', icon: TableIcon, desc: 'Explorer Match Event' },
            { id: 'manajemen_revisi' as const, label: 'Manajemen & Revisi Skor', icon: Clock, desc: 'Jendela Edit 24 Jam' },
            { id: 'klasemen_ledger' as const, label: 'Klasemen & Ledger Atlet', icon: Trophy, desc: 'Leaderboard & Audit Poin' },
          ].map((tab) => {
            const isActive = activeSubTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 18px',
                  borderRadius: '10px 10px 0 0',
                  border: 'none',
                  borderBottom: isActive ? '3px solid #004F27' : '3px solid transparent',
                  backgroundColor: isActive ? '#FAF8F5' : 'transparent',
                  color: isActive ? '#004F27' : '#5A675E',
                  fontWeight: isActive ? 800 : 600,
                  fontSize: '13px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  whiteSpace: 'nowrap'
                }}
              >
                <Icon size={16} color={isActive ? '#004F27' : '#7A897F'} />
                <span>{tab.label}</span>
                <span style={{
                  fontSize: '11px',
                  fontWeight: 500,
                  color: isActive ? '#004F27' : '#94A3B8',
                  marginLeft: '4px'
                }}>
                  • {tab.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── 2. FEEDBACK ALERT ────────────────────────────────────────────── */}
      {feedbackMsg && (
        <div style={{
          padding: '14px 18px',
          borderRadius: '12px',
          fontSize: '13px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: feedbackMsg.type === 'success' ? '#F0FDF4' : '#FEF2F2',
          color: feedbackMsg.type === 'success' ? '#166534' : '#991B1B',
          border: `1px solid ${feedbackMsg.type === 'success' ? '#BBF7D0' : '#FECACA'}`,
          boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {feedbackMsg.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
            <span>{feedbackMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: '2px' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ── 3. SUB-TAB CONTENT ────────────────────────────────────────────── */}

      {/* ════ SUB-TAB 1: DESK WASIT LIVE (LIVE SCORING) ════ */}
      {activeSubTab === 'desk_wasit' && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(320px, 1fr) minmax(460px, 1.35fr)',
          gap: '24px',
          alignItems: 'start'
        }}>
          {/* Quick Session & Table Selector Panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            
            {/* Step 1: Session Selector */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              padding: '22px',
              border: '1px solid #D7E6DB',
              boxShadow: '0 2px 8px rgba(0, 79, 39, 0.03)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <span style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  backgroundColor: '#183629',
                  color: '#FAF8F5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 800
                }}>
                  1
                </span>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#111E18' }}>
                  PILIH SESI JADWAL / JAM PERTANDINGAN
                </h3>
              </div>

              {loadingSessions ? (
                <div style={{ fontSize: '13px', color: '#7A897F', padding: '8px 0' }}>Memuat daftar sesi...</div>
              ) : sessions.length === 0 ? (
                <div style={{ fontSize: '13px', color: '#DC2626', padding: '8px 0' }}>
                  Tidak ada sesi aktif saat ini. Buka sesi baru di menu Event atau Jadwal.
                </div>
              ) : (
                <select
                  value={selectedSessionId || ''}
                  onChange={(e) => setSelectedSessionId(Number(e.target.value))}
                  className="adm-select"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px', borderRadius: '8px' }}
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama_sesi} • {s.tanggal_formatted} ({s.waktu_mulai} - {s.waktu_selesai}) {s.is_playable ? '• [Aktif]' : '• [Ditutup]'}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Step 2: Table Selector */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              padding: '22px',
              border: '1px solid #D7E6DB',
              boxShadow: '0 2px 8px rgba(0, 79, 39, 0.03)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: '#183629',
                    color: '#FAF8F5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '12px',
                    fontWeight: 800
                  }}>
                    2
                  </span>
                  <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#111E18' }}>
                    PILIH MEJA PERTANDINGAN
                  </h3>
                </div>
                <span style={{ fontSize: '11px', color: '#5A675E' }}>Ronde Berjalan Paralel</span>
              </div>

              {loadingTables ? (
                <div style={{ fontSize: '13px', color: '#7A897F', padding: '8px 0' }}>Memuat meja...</div>
              ) : tables.length === 0 ? (
                <div style={{ fontSize: '13px', color: '#7A897F', padding: '8px 0' }}>Belum ada meja di sesi ini.</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                  {tables.map((tbl) => {
                    const isSelected = tbl.id === selectedTableId;
                    return (
                      <div
                        key={tbl.id}
                        onClick={() => setSelectedTableId(tbl.id)}
                        style={{
                          padding: '12px 14px',
                          borderRadius: '10px',
                          border: isSelected ? '2px solid #004F27' : '1px solid #D7E6DB',
                          backgroundColor: isSelected ? '#EBF6EE' : '#FAF8F5',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '13px', fontWeight: 800, color: isSelected ? '#004F27' : '#111E18' }}>
                            {tbl.nomor_meja}
                          </span>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: '#183629',
                            color: '#E2BC55',
                            padding: '2px 6px',
                            borderRadius: '4px'
                          }}>
                            Ronde #{tbl.current_round?.round_number || 1}
                          </span>
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#5A675E', marginTop: '4px' }}>
                          {tbl.players?.length || 0} Atlet Terdaftar
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Session History Overview */}
            <div style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              padding: '22px',
              border: '1px solid #D7E6DB',
              boxShadow: '0 2px 8px rgba(0, 79, 39, 0.03)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 800, color: '#111E18' }}>
                  Riwayat Ronde Sesi #{selectedSessionId}
                </h4>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('manajemen_revisi')}
                  style={{
                    border: 'none',
                    background: 'none',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#004F27',
                    cursor: 'pointer',
                    textDecoration: 'underline'
                  }}
                >
                  Buka Hub Revisi &rarr;
                </button>
              </div>

              {sessionHistory.length === 0 ? (
                <div style={{ fontSize: '12.5px', color: '#7A897F', textAlign: 'center', padding: '16px 0' }}>
                  Belum ada ronde yang dicatat pada sesi ini.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '280px', overflowY: 'auto' }}>
                  {sessionHistory.slice(0, 5).map((rec) => (
                    <div
                      key={rec.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid #E4E0D8',
                        backgroundColor: rec.is_voided ? '#FEF2F2' : (rec.is_revised ? '#FFFBEB' : '#FFFFFF'),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12px'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, color: '#111E18' }}>
                          Ronde #{rec.round_number} • {rec.winner_name}
                        </div>
                        <div style={{ fontSize: '11px', color: '#5A675E' }}>
                          {rec.win_method_label} • {rec.fan} Fan (+{rec.points_awarded} Pts)
                        </div>
                      </div>
                      <div>
                        {rec.is_voided ? (
                          <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#DC2626', backgroundColor: '#FEE2E2', padding: '2px 6px', borderRadius: '4px' }}>
                            VOID
                          </span>
                        ) : rec.is_revised ? (
                          <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#D97706', backgroundColor: '#FEF3C7', padding: '2px 6px', borderRadius: '4px' }}>
                            DIREVISI
                          </span>
                        ) : (
                          <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#16A34A', backgroundColor: '#DCFCE7', padding: '2px 6px', borderRadius: '4px' }}>
                            RESMI
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

          {/* Right Workspace: Live Seat Board, Hand Picker & Scoring Action */}
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            padding: '26px',
            border: '1px solid #D7E6DB',
            boxShadow: '0 2px 10px rgba(0, 79, 39, 0.03)',
            display: 'flex',
            flexDirection: 'column',
            gap: '22px'
          }}>
            
            {/* Step 3: Four Wind Seats (Winner Selection) */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: '#183629',
                    color: '#FAF8F5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '12px',
                    fontWeight: 800
                  }}>
                    3
                  </span>
                  <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#111E18' }}>
                    PEMAIN PEMENANG DI MEJA INI (HU)
                  </h3>
                </div>
                <span style={{ fontSize: '11px', color: '#5A675E' }}>Pilih 1 dari 4 kursi</span>
              </div>

              {/* 4 Seats Visual Compass */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                {['East', 'South', 'West', 'North'].map((wind, windIdx) => {
                  const windLabels: Record<string, { kanji: string; name: string }> = {
                    East: { kanji: '東', name: 'East (Ton)' },
                    South: { kanji: '南', name: 'South (Nan)' },
                    West: { kanji: '西', name: 'West (Sha)' },
                    North: { kanji: '北', name: 'North (Pei)' },
                  };

                  const tp = currentTable?.players.find(
                    (p) => (p.seat_wind || '').toLowerCase() === wind.toLowerCase()
                  ) || currentTable?.players[windIdx];

                  if (tp) {
                    const isWinner = selectedWinnerId === tp.player_id;
                    return (
                      <div
                        key={tp.player_id}
                        onClick={() => setSelectedWinnerId(tp.player_id)}
                        style={{
                          padding: '12px 10px',
                          borderRadius: '10px',
                          border: isWinner ? '2px solid #004F27' : '1px solid #D7E6DB',
                          backgroundColor: isWinner ? '#EBF6EE' : '#FAF8F5',
                          cursor: 'pointer',
                          textAlign: 'center',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ fontSize: '16px', fontWeight: 900, color: isWinner ? '#004F27' : '#5A675E' }}>
                          {windLabels[wind].kanji}
                        </div>
                        <div style={{ fontSize: '10px', color: '#7A897F', marginBottom: '4px' }}>
                          {windLabels[wind].name}
                        </div>
                        <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#111E18', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tp.nama}
                        </div>
                        {isWinner && (
                          <div style={{
                            marginTop: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            backgroundColor: '#004F27',
                            color: '#E2BC55',
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: '4px'
                          }}>
                            <Check size={10} />
                            <span>Pemenang</span>
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={wind}
                      style={{
                        padding: '12px 10px',
                        borderRadius: '10px',
                        border: '1px dashed #CBD5E1',
                        backgroundColor: '#F8FAFC',
                        textAlign: 'center',
                        color: '#94A3B8'
                      }}
                    >
                      <div style={{ fontSize: '16px', fontWeight: 900 }}>{windLabels[wind].kanji}</div>
                      <div style={{ fontSize: '10.5px' }}>{windLabels[wind].name}</div>
                      <div style={{ fontSize: '11px', marginTop: '4px' }}>Kursi Kosong</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 4: Win Method (Zi Mo vs Discard) */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <span style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  backgroundColor: '#183629',
                  color: '#FAF8F5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 800
                }}>
                  4
                </span>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#111E18' }}>
                  CARA KEMENANGAN (TSUMO VS DISCARD)
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setWinMethod('self_draw')}
                  style={{
                    padding: '12px',
                    borderRadius: '10px',
                    border: winMethod === 'self_draw' ? '2px solid #004F27' : '1px solid #CBD5E1',
                    backgroundColor: winMethod === 'self_draw' ? '#EBF6EE' : '#FFFFFF',
                    color: winMethod === 'self_draw' ? '#004F27' : '#334155',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <span>Tarik Sendiri (Zi Mo / Tsumo)</span>
                  <span style={{ fontSize: '11px', color: '#16A34A', fontWeight: 800 }}>(+1 Fan Bonus)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setWinMethod('discard')}
                  style={{
                    padding: '12px',
                    borderRadius: '10px',
                    border: winMethod === 'discard' ? '2px solid #DC2626' : '1px solid #CBD5E1',
                    backgroundColor: winMethod === 'discard' ? '#FEF2F2' : '#FFFFFF',
                    color: winMethod === 'discard' ? '#991B1B' : '#334155',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <span>Buang Lawan (Rong / Discard)</span>
                </button>
              </div>

              {/* If Discard: Pick Discarder */}
              {winMethod === 'discard' && (
                <div style={{ marginTop: '12px', padding: '14px', borderRadius: '10px', backgroundColor: '#FEF2F2', border: '1px solid #FECACA' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#991B1B', marginBottom: '8px' }}>
                    Pilih Pemain yang Membuang Tile (Discarder / Memberi Makan):
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                    {currentTable?.players
                      .filter((p) => p.player_id !== selectedWinnerId)
                      .map((dp) => {
                        const isDiscarder = selectedDiscarderId === dp.player_id;
                        return (
                          <div
                            key={dp.player_id}
                            onClick={() => setSelectedDiscarderId(dp.player_id)}
                            style={{
                              padding: '8px 10px',
                              borderRadius: '8px',
                              border: isDiscarder ? '2px solid #DC2626' : '1px solid #FECACA',
                              backgroundColor: isDiscarder ? '#FEE2E2' : '#FFFFFF',
                              cursor: 'pointer',
                              textAlign: 'center',
                              fontSize: '12px',
                              fontWeight: isDiscarder ? 800 : 600,
                              color: isDiscarder ? '#991B1B' : '#334155'
                            }}
                          >
                            {dp.nama}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            {/* Step 5: Hand Pattern Selection */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: '#183629',
                    color: '#FAF8F5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '12px',
                    fontWeight: 800
                  }}>
                    5
                  </span>
                  <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: '#111E18' }}>
                    POLA KARTU KEMENANGAN (HONG KONG HANDS)
                  </h3>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setHandMode('combination')}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '6px',
                      border: 'none',
                      fontSize: '11px',
                      fontWeight: 700,
                      backgroundColor: handMode === 'combination' ? '#183629' : '#F1F5F9',
                      color: handMode === 'combination' ? '#FAF8F5' : '#64748B',
                      cursor: 'pointer'
                    }}
                  >
                    Kombinasi Standar
                  </button>
                  <button
                    type="button"
                    onClick={() => setHandMode('fast')}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '6px',
                      border: 'none',
                      fontSize: '11px',
                      fontWeight: 700,
                      backgroundColor: handMode === 'fast' ? '#183629' : '#F1F5F9',
                      color: handMode === 'fast' ? '#FAF8F5' : '#64748B',
                      cursor: 'pointer'
                    }}
                  >
                    Pola Cepat / Spesial
                  </button>
                </div>
              </div>

              {/* Hand Cards Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
                {(handMode === 'combination' ? standardHands : specialHands).map((hand) => {
                  const isSelected = selectedHandCodes.includes(hand.code);
                  return (
                    <div
                      key={hand.code}
                      onClick={() => toggleHandCode(hand.code)}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: isSelected ? '2px solid #004F27' : '1px solid #E4E0D8',
                        backgroundColor: isSelected ? '#EBF6EE' : '#FAF8F5',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12px'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, color: isSelected ? '#004F27' : '#111E18' }}>
                          {hand.nameId || hand.name}
                        </div>
                        <div style={{ fontSize: '10.5px', color: '#7A897F' }}>{hand.name}</div>
                      </div>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 800,
                        backgroundColor: isSelected ? '#004F27' : '#E2E8F0',
                        color: isSelected ? '#E2BC55' : '#475569',
                        padding: '2px 6px',
                        borderRadius: '4px'
                      }}>
                        +{hand.fan} Fan
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live Calculation Banner */}
            <div style={{
              padding: '16px 20px',
              borderRadius: '12px',
              backgroundColor: liveCalculation.isValid ? '#183629' : '#FEF2F2',
              color: liveCalculation.isValid ? '#FAF8F5' : '#991B1B',
              border: liveCalculation.isValid ? '1px solid #234E3B' : '1px solid #FECACA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px'
            }}>
              <div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.6px', opacity: 0.85 }}>
                  Kalkulasi Skor Resmi Hong Kong Style (Half-Spicy)
                </div>
                <div style={{ fontSize: '20px', fontWeight: 900, marginTop: '2px' }}>
                  {liveCalculation.isValid ? (
                    <span>{liveCalculation.finalFan} Fan &bull; +{liveCalculation.pointsAwarded} Poin Pemenang</span>
                  ) : (
                    <span style={{ fontSize: '14px', color: '#DC2626' }}>{liveCalculation.errorMessage}</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={isSubmitting || !liveCalculation.isValid}
                onClick={handleSubmitWin}
                className="adm-btn-sahkan-hu"
              >
                <Award size={16} />
                <span>{isSubmitting ? 'Mencatat Skor...' : 'Sahkan Kemenangan (Hu)'}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ════ SUB-TAB 2: MATRIKS MEJA & RONDE (MATCH EXPLORER) ════ */}
      {activeSubTab === 'matriks_meja' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Match Explorer Controls */}
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            padding: '18px 22px',
            border: '1px solid #D7E6DB',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#111E18' }}>Pilih Sesi Event:</div>
              <select
                value={selectedSessionId || ''}
                onChange={(e) => setSelectedSessionId(Number(e.target.value))}
                className="adm-select"
                style={{ fontSize: '13px', padding: '8px 12px', borderRadius: '8px' }}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama_sesi} • {s.tanggal_formatted}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={fetchMatchExplorer}
              className="adm-btn-secondary"
              style={{ fontSize: '12px', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <RefreshCw size={13} className={loadingExplorer ? 'animate-spin' : ''} />
              <span>Muat Ulang Matriks</span>
            </button>
          </div>

          {/* Explorer Sessions List */}
          {loadingExplorer ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#7A897F', backgroundColor: '#FFFFFF', borderRadius: '16px' }}>
              Memuat data matriks pertandingan event...
            </div>
          ) : explorerSessions.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#7A897F', backgroundColor: '#FFFFFF', borderRadius: '16px' }}>
              Tidak ada data pertandingan untuk sesi ini.
            </div>
          ) : (
            explorerSessions.map((ses) => (
              <div
                key={ses.session_id}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '16px',
                  padding: '24px',
                  border: '1px solid #D7E6DB',
                  boxShadow: '0 2px 8px rgba(0, 79, 39, 0.03)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '20px'
                }}
              >
                {/* Session Header Card */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #E4E0D8', paddingBottom: '14px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#111E18' }}>
                      {ses.session_name}
                    </h3>
                    <div style={{ fontSize: '12.5px', color: '#5A675E', marginTop: '3px' }}>
                      {ses.tanggal_formatted} • Waktu: {ses.waktu_mulai} - {ses.waktu_selesai} WIB
                    </div>
                  </div>

                  {/* 24-Hour Lock Indicator Badge */}
                  <div>
                    {ses.is_score_editable ? (
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '5px 12px',
                        borderRadius: '20px',
                        backgroundColor: '#F0FDF4',
                        color: '#166534',
                        border: '1px solid #BBF7D0',
                        fontSize: '11.5px',
                        fontWeight: 700
                      }}>
                        <Unlock size={13} color="#166534" />
                        <span>Jendela Revisi Aktif: {formatTimeRemaining(ses.remaining_seconds)}</span>
                      </span>
                    ) : (
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '5px 12px',
                        borderRadius: '20px',
                        backgroundColor: '#FEF2F2',
                        color: '#991B1B',
                        border: '1px solid #FECACA',
                        fontSize: '11.5px',
                        fontWeight: 700
                      }}>
                        <Lock size={13} color="#991B1B" />
                        <span>Skor Terkunci Permanen (&gt;24 Jam)</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Tables in this session */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '18px' }}>
                  {ses.tables.map((tbl: any) => (
                    <div
                      key={tbl.table_id}
                      style={{
                        borderRadius: '12px',
                        border: '1px solid #E4E0D8',
                        backgroundColor: '#FAF8F5',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '14px', fontWeight: 800, color: '#183629' }}>
                          {tbl.nomor_meja}
                        </span>
                        <span style={{ fontSize: '11px', color: '#5A675E' }}>
                          {tbl.rounds?.length || 0} Ronde Tercatat
                        </span>
                      </div>

                      {/* 4 Players Roster */}
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {tbl.players.map((p: any) => (
                          <span
                            key={p.player_id}
                            style={{
                              fontSize: '11px',
                              backgroundColor: '#FFFFFF',
                              padding: '3px 8px',
                              borderRadius: '4px',
                              border: '1px solid #CBD5E1',
                              color: '#334155'
                            }}
                          >
                            <strong>{p.seat_wind?.slice(0, 1)}:</strong> {p.name}
                          </span>
                        ))}
                      </div>

                      {/* Rounds List */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
                        {tbl.rounds.map((r: any) => {
                          const w = r.win_record;
                          return (
                            <div
                              key={r.round_id}
                              style={{
                                backgroundColor: '#FFFFFF',
                                borderRadius: '8px',
                                padding: '10px 12px',
                                border: '1px solid #E4E0D8',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: '12px'
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 700, color: '#111E18' }}>
                                  Ronde #{r.round_number}: {w ? w.winner_name : 'Belum Selesai'}
                                </div>
                                {w && (
                                  <div style={{ fontSize: '11px', color: '#5A675E' }}>
                                    {w.win_method_label} &bull; {w.fan} Fan (+{w.points_awarded} Pts)
                                  </div>
                                )}
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {w ? (
                                  <>
                                    {w.is_voided ? (
                                      <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#DC2626', backgroundColor: '#FEE2E2', padding: '2px 6px', borderRadius: '4px' }}>
                                        VOID
                                      </span>
                                    ) : (
                                      <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#16A34A', backgroundColor: '#DCFCE7', padding: '2px 6px', borderRadius: '4px' }}>
                                        +{w.points_awarded} PTS
                                      </span>
                                    )}

                                    {/* Action Edit jika masih dalam 24 jam */}
                                    {w.is_editable && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenRevisionModal(w)}
                                        style={{
                                          padding: '4px 8px',
                                          borderRadius: '6px',
                                          border: '1px solid #004F27',
                                          backgroundColor: '#FAF8F5',
                                          color: '#004F27',
                                          fontSize: '11px',
                                          fontWeight: 700,
                                          cursor: 'pointer'
                                        }}
                                      >
                                        Revisi
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <span style={{ fontSize: '11px', color: '#94A3B8' }}>Berjalan</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ════ SUB-TAB 3: MANAJEMEN & REVISI SKOR (24 JAM WINDOW) ════ */}
      {activeSubTab === 'manajemen_revisi' && (
        <div style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          padding: '24px',
          border: '1px solid #D7E6DB',
          boxShadow: '0 2px 10px rgba(0, 79, 39, 0.03)',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px'
        }}>
          {/* Header & Explanatory Banner */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
            <div>
              <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#111E18', margin: 0 }}>
                Pusat Riwayat &amp; Manajemen Revisi Skor
              </h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: '#5A675E' }}>
                Pengeditan resmi hasil kemenangan dapat dilakukan maksimal 24 jam setelah sesi selesai. Seluruh perubahan diaudit dan disinkronkan ke leaderboard.
              </p>
            </div>

            {/* Status Info Countdown */}
            {selectedSession && (
              <div style={{
                padding: '8px 14px',
                borderRadius: '10px',
                backgroundColor: selectedSession.is_score_editable ? '#F0FDF4' : '#FEF2F2',
                border: selectedSession.is_score_editable ? '1px solid #BBF7D0' : '1px solid #FECACA',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12px',
                fontWeight: 700,
                color: selectedSession.is_score_editable ? '#166534' : '#991B1B'
              }}>
                {selectedSession.is_score_editable ? <Unlock size={14} /> : <Lock size={14} />}
                <span>
                  Sesi #{selectedSession.id}: {selectedSession.is_score_editable ? `Jendela Revisi Aktif (${formatTimeRemaining(selectedSession.remaining_seconds || 0)})` : 'Terkunci Permanen'}
                </span>
              </div>
            )}
          </div>

          {/* Search & Filter Toolbar */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr', gap: '12px' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} color="#7A897F" style={{ position: 'absolute', left: '10px', top: '10px' }} />
              <input
                type="text"
                placeholder="Cari atlet pemenang / discarder / meja..."
                value={revisionSearch}
                onChange={(e) => setRevisionSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px 8px 32px',
                  borderRadius: '8px',
                  border: '1px solid #D7E6DB',
                  fontSize: '12.5px',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <select
              value={revisionStatusFilter}
              onChange={(e: any) => setRevisionStatusFilter(e.target.value)}
              className="adm-select"
              style={{ fontSize: '12px', padding: '8px 10px' }}
            >
              <option value="all">Semua Status Skor</option>
              <option value="active">Resmi (Aktif)</option>
              <option value="revised">Pernah Direvisi</option>
              <option value="voided">Dibatalkan (Void)</option>
            </select>

            <select
              value={selectedSessionId || ''}
              onChange={(e) => setSelectedSessionId(Number(e.target.value))}
              className="adm-select"
              style={{ fontSize: '12px', padding: '8px 10px' }}
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama_sesi}
                </option>
              ))}
            </select>
          </div>

          {/* Revision Table */}
          <div className="adm-table-container">
            <table className="adm-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '60px' }}>RONDE</th>
                  <th>MEJA</th>
                  <th>PEMENANG (HU)</th>
                  <th>METODE &amp; DISCARDER</th>
                  <th>FAN &amp; POLA KARTU</th>
                  <th style={{ textAlign: 'right' }}>POIN</th>
                  <th style={{ textAlign: 'center' }}>STATUS</th>
                  <th style={{ textAlign: 'center' }}>BATAS WAKTU (24J)</th>
                  <th style={{ textAlign: 'center', width: '150px' }}>AKSI WASIT</th>
                </tr>
              </thead>
              <tbody>
                {loadingHistory ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '30px', color: '#7A897F' }}>
                      Memuat data riwayat skor pertandingan...
                    </td>
                  </tr>
                ) : filteredRevisionList.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '30px', color: '#7A897F' }}>
                      Tidak ada riwayat pertandingan yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredRevisionList.map((rec) => {
                    const isEditable = rec.is_editable;
                    return (
                      <tr key={rec.id}>
                        <td style={{ fontWeight: 800 }}>#{rec.round_number}</td>
                        <td style={{ fontWeight: 700, color: '#183629' }}>{rec.table_name}</td>
                        <td>
                          <div style={{ fontWeight: 700, color: '#111E18' }}>{rec.winner_name}</div>
                          <div style={{ fontSize: '11px', color: '#7A897F' }}>ID #{rec.winner_id}</div>
                        </td>
                        <td>
                          <div>{rec.win_method_label}</div>
                          {rec.discarder_name && (
                            <div style={{ fontSize: '11px', color: '#DC2626' }}>
                              Discard: {rec.discarder_name}
                            </div>
                          )}
                        </td>
                        <td>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            backgroundColor: '#183629',
                            color: '#E2BC55',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            marginRight: '6px'
                          }}>
                            {rec.fan} Fan
                          </span>
                          <span style={{ fontSize: '11.5px', color: '#5A675E' }}>
                            {rec.hands?.map((h) => h.name_id || h.name).join(', ')}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: rec.is_voided ? '#94A3B8' : '#166534' }}>
                          +{rec.points_awarded} PTS
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {rec.is_voided ? (
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#DC2626', backgroundColor: '#FEE2E2', padding: '3px 8px', borderRadius: '4px' }}>
                              VOID
                            </span>
                          ) : rec.is_revised ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRecordForAudit(rec);
                                setAuditTrailModalOpen(true);
                              }}
                              style={{
                                fontSize: '11px',
                                fontWeight: 800,
                                color: '#D97706',
                                backgroundColor: '#FEF3C7',
                                padding: '3px 8px',
                                borderRadius: '4px',
                                border: 'none',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}
                              title="Klik untuk melihat catatan audit revisi"
                            >
                              <span>DIREVISI ({rec.revision_count}x)</span>
                              <Eye size={11} />
                            </button>
                          ) : (
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#16A34A', backgroundColor: '#DCFCE7', padding: '3px 8px', borderRadius: '4px' }}>
                              RESMI
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {isEditable ? (
                            <span style={{ fontSize: '11px', color: '#166534', fontWeight: 700 }}>
                              {formatTimeRemaining(rec.remaining_seconds || 0)}
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', color: '#94A3B8', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Lock size={12} color="#94A3B8" />
                              <span>Terkunci</span>
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                            {isEditable ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenRevisionModal(rec)}
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid #C29B38',
                                    backgroundColor: '#FFFDF5',
                                    color: '#92400E',
                                    fontSize: '11.5px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}
                                  title="Revisi skor ronde ini"
                                >
                                  <Edit3 size={12} />
                                  <span>Revisi</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenVoidModal(rec)}
                                  style={{
                                    padding: '5px 8px',
                                    borderRadius: '6px',
                                    border: '1px solid #FECACA',
                                    backgroundColor: '#FEF2F2',
                                    color: '#DC2626',
                                    fontSize: '11.5px',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                  }}
                                  title="Batalkan (Void) skor ronde ini"
                                >
                                  Void
                                </button>
                              </>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#94A3B8', fontStyle: 'italic' }}>
                                Non-Editable
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ════ SUB-TAB 4: KLASEMEN & LEDGER ATLET (LEADERBOARD) ════ */}
      {activeSubTab === 'klasemen_ledger' && (
        <div style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          padding: '24px',
          border: '1px solid #D7E6DB',
          boxShadow: '0 2px 10px rgba(0, 79, 39, 0.03)',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#111E18', margin: 0 }}>
                Klasemen Atlet &amp; Ledger Poin Resmi
              </h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: '#5A675E' }}>
                {seasonName} • Poin diakumulasi dari seluruh ronde resmi yang telah divalidasi wasit. Klik &quot;Buka Ledger Poin&quot; untuk melihat rincian histori pemain.
              </p>
            </div>

            <button
              type="button"
              onClick={() => fetchLeaderboard(false)}
              className="adm-btn-secondary"
              style={{ fontSize: '12px', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <RefreshCw size={13} className={loadingLeaderboard ? 'animate-spin' : ''} />
              <span>Refresh Klasemen</span>
            </button>
          </div>

          {/* Search & Tier Filter */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '12px' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} color="#7A897F" style={{ position: 'absolute', left: '10px', top: '10px' }} />
              <input
                type="text"
                placeholder="Cari atlet berdasarkan nama atau gelar..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px 8px 32px',
                  borderRadius: '8px',
                  border: '1px solid #D7E6DB',
                  fontSize: '12.5px',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="adm-select"
              style={{ fontSize: '12.5px', padding: '8px 10px' }}
            >
              <option value="all">Semua Tingkat Kemahiran</option>
              <option value="beginner">Pemula (Novice)</option>
              <option value="intermediate">Menengah (Skilled)</option>
              <option value="advance">Lanjutan (Master / Grandmaster)</option>
            </select>
          </div>

          {/* Leaderboard Table with Ledger Button */}
          <div className="adm-table-container">
            <table className="adm-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '50px', textAlign: 'center' }}>POS</th>
                  <th>ATLET</th>
                  <th>DAN / GELAR</th>
                  <th>TINGKAT</th>
                  <th style={{ textAlign: 'right' }}>TOTAL POIN</th>
                  <th style={{ textAlign: 'center' }}>MENANG</th>
                  <th style={{ textAlign: 'center' }}>WIN RATE</th>
                  <th style={{ textAlign: 'center', width: '160px' }}>AUDIT &amp; LEDGER</th>
                </tr>
              </thead>
              <tbody>
                {loadingLeaderboard && leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: '#7A897F' }}>
                      Memuat data klasemen atlet...
                    </td>
                  </tr>
                ) : leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: '#7A897F' }}>
                      Tidak ada atlet yang cocok dengan kriteria pencarian.
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((player) => (
                    <tr key={player.player_id}>
                      <td style={{ textAlign: 'center', fontWeight: 800 }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          backgroundColor: player.rank === 1 ? '#E2BC55' : player.rank === 2 ? '#E2E8F0' : player.rank === 3 ? '#FED7AA' : '#F1F5F9',
                          color: '#183629',
                          fontSize: '11px',
                          fontWeight: 800
                        }}>
                          {player.rank}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 800, color: '#111E18' }}>{player.name}</div>
                        <div style={{ fontSize: '11px', color: '#7A897F' }}>{player.email}</div>
                      </td>
                      <td>
                        <span style={{
                          backgroundColor: '#EBF6EE',
                          color: '#004F27',
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          fontWeight: 700
                        }}>
                          {player.danRank} &bull; {player.rankTitle}
                        </span>
                      </td>
                      <td style={{ textTransform: 'capitalize', fontSize: '12px' }}>
                        {player.tingkat_kemahiran}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 900, color: '#004F27', fontSize: '14px' }}>
                        +{player.points} PTS
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>
                        {player.totalWins}x
                      </td>
                      <td style={{ textAlign: 'center', fontSize: '12px', color: '#5A675E' }}>
                        {player.winRate}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenPlayerLedger(player.player_id)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            border: '1px solid #004F27',
                            backgroundColor: '#FAF8F5',
                            color: '#004F27',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}
                        >
                          <FileText size={13} />
                          <span>Buka Ledger Poin</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── 4. UNDO TOAST NOTIFICATION (7 DETIK) ──────────────────────────── */}
      {undoToast && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          backgroundColor: '#183629',
          color: '#FAF8F5',
          borderRadius: '14px',
          padding: '16px 20px',
          boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          zIndex: 9999,
          maxWidth: '380px',
          border: '1px solid #E2BC55'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#E2BC55' }}>
                Kemenangan Ronde #{undoToast.roundNumber} Dicatat
              </div>
              <div style={{ fontSize: '12px', color: '#E2E8F0', marginTop: '2px' }}>
                {undoToast.winnerName} (+{undoToast.points} Pts &bull; {undoToast.fan} Fan)
              </div>
            </div>
            <button
              type="button"
              disabled={isUndoing}
              onClick={handleUndoWin}
              style={{
                backgroundColor: '#DC2626',
                color: '#FFFFFF',
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 800,
                border: 'none',
                cursor: isUndoing ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <RotateCcw size={12} />
              <span>{isUndoing ? 'Membatalkan...' : 'Undo'}</span>
            </button>
          </div>
          {/* Progress bar */}
          <div style={{ height: '3px', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${toastProgress}%`, backgroundColor: '#E2BC55', transition: 'width 0.1s linear' }} />
          </div>
        </div>
      )}

      {/* ── 5. MODAL REVISI SKOR INTERAKTIF (24 JAM WINDOW) ───────────────── */}
      {revisionModalOpen && activeRecordForRevision && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(10, 26, 17, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            maxWidth: '680px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '28px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
            border: '1px solid #D7E6DB'
          }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#92400E', textTransform: 'uppercase', backgroundColor: '#FEF3C7', padding: '3px 8px', borderRadius: '4px', display: 'inline-block', marginBottom: '6px' }}>
                  JENDELA REVISI AKTIF &bull; 24 JAM PASCA SESI
                </div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#111E18' }}>
                  Revisi Hasil Ronde #{activeRecordForRevision.round_number} di {activeRecordForRevision.table_name}
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: '#5A675E' }}>
                  Ubah data pemenang, metode, atau kombinasi kartu. Perubahan akan diaudit dan memperbarui leaderboard secara atomik.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevisionModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#7A897F' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Before vs After Summary */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px',
              padding: '14px',
              borderRadius: '10px',
              backgroundColor: '#FAF8F5',
              border: '1px solid #E4E0D8',
              fontSize: '12px'
            }}>
              <div>
                <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#7A897F', textTransform: 'uppercase' }}>Sebelum Revisi:</div>
                <div style={{ fontWeight: 800, color: '#111E18', marginTop: '2px' }}>{activeRecordForRevision.winner_name}</div>
                <div style={{ color: '#5A675E' }}>{activeRecordForRevision.win_method_label} &bull; {activeRecordForRevision.fan} Fan (+{activeRecordForRevision.points_awarded} Pts)</div>
              </div>
              <div>
                <div style={{ fontSize: '10.5px', fontWeight: 800, color: '#004F27', textTransform: 'uppercase' }}>Setelah Revisi (Preview):</div>
                <div style={{ fontWeight: 800, color: '#004F27', marginTop: '2px' }}>
                  {currentTable?.players.find((p) => p.player_id === revisedWinnerId)?.nama || 'Pemenang Baru'}
                </div>
                <div style={{ color: '#166534' }}>
                  {revisedWinMethod === 'self_draw' ? 'Tarik Sendiri (Zi Mo)' : 'Buang Lawan'} &bull; {revisionCalculation.finalFan} Fan (+{revisionCalculation.pointsAwarded} Pts)
                </div>
              </div>
            </div>

            {/* Form Pemenang Baru */}
            <div>
              <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '6px' }}>
                Pemenang Baru di Meja Ini *
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {currentTable?.players.map((p) => {
                  const isWinner = revisedWinnerId === p.player_id;
                  return (
                    <button
                      key={p.player_id}
                      type="button"
                      onClick={() => setRevisedWinnerId(p.player_id)}
                      style={{
                        padding: '10px 8px',
                        borderRadius: '8px',
                        border: isWinner ? '2px solid #004F27' : '1px solid #CBD5E1',
                        backgroundColor: isWinner ? '#EBF6EE' : '#FFFFFF',
                        color: isWinner ? '#004F27' : '#334155',
                        fontSize: '12px',
                        fontWeight: isWinner ? 800 : 600,
                        cursor: 'pointer',
                        textAlign: 'center'
                      }}
                    >
                      {p.nama}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Form Metode Menang Baru */}
            <div>
              <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '6px' }}>
                Cara Menang *
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setRevisedWinMethod('self_draw')}
                  style={{
                    padding: '10px',
                    borderRadius: '8px',
                    border: revisedWinMethod === 'self_draw' ? '2px solid #004F27' : '1px solid #CBD5E1',
                    backgroundColor: revisedWinMethod === 'self_draw' ? '#EBF6EE' : '#FFFFFF',
                    color: revisedWinMethod === 'self_draw' ? '#004F27' : '#334155',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Tarik Sendiri (Zi Mo)
                </button>
                <button
                  type="button"
                  onClick={() => setRevisedWinMethod('discard')}
                  style={{
                    padding: '10px',
                    borderRadius: '8px',
                    border: revisedWinMethod === 'discard' ? '2px solid #DC2626' : '1px solid #CBD5E1',
                    backgroundColor: revisedWinMethod === 'discard' ? '#FEF2F2' : '#FFFFFF',
                    color: revisedWinMethod === 'discard' ? '#991B1B' : '#334155',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Buang Lawan (Discard)
                </button>
              </div>

              {revisedWinMethod === 'discard' && (
                <div style={{ marginTop: '10px', padding: '10px', borderRadius: '8px', backgroundColor: '#FEF2F2' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#991B1B', marginBottom: '6px' }}>
                    Pilih Discarder Baru:
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                    {currentTable?.players
                      .filter((p) => p.player_id !== revisedWinnerId)
                      .map((dp) => {
                        const isDiscarder = revisedDiscarderId === dp.player_id;
                        return (
                          <button
                            key={dp.player_id}
                            type="button"
                            onClick={() => setRevisedDiscarderId(dp.player_id)}
                            style={{
                              padding: '8px',
                              borderRadius: '6px',
                              border: isDiscarder ? '2px solid #DC2626' : '1px solid #FECACA',
                              backgroundColor: isDiscarder ? '#FEE2E2' : '#FFFFFF',
                              color: isDiscarder ? '#991B1B' : '#334155',
                              fontSize: '11.5px',
                              fontWeight: isDiscarder ? 800 : 600,
                              cursor: 'pointer'
                            }}
                          >
                            {dp.nama}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            {/* Form Pola Kartu Baru */}
            <div>
              <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '6px' }}>
                Pola Kartu Kemenangan Baru *
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', maxHeight: '160px', overflowY: 'auto' }}>
                {HK_HANDS_LIST.filter((h) => h.fan > 0).map((hand) => {
                  const isSelected = revisedHandCodes.includes(hand.code);
                  return (
                    <div
                      key={hand.code}
                      onClick={() => toggleRevisedHandCode(hand.code)}
                      style={{
                        padding: '6px 8px',
                        borderRadius: '6px',
                        border: isSelected ? '2px solid #004F27' : '1px solid #E4E0D8',
                        backgroundColor: isSelected ? '#EBF6EE' : '#FAF8F5',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '11.5px'
                      }}
                    >
                      <span>{hand.nameId || hand.name}</span>
                      <span style={{ fontWeight: 800, color: '#004F27' }}>+{hand.fan}F</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Input Wajib: Alasan Revisi */}
            <div>
              <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '6px' }}>
                Alasan Resmi Revisi Skor (Audit Requirement) *
              </label>
              <textarea
                value={revisionReason}
                onChange={(e) => setRevisionReason(e.target.value)}
                placeholder="Contoh: Koreksi wasit meja 1 atas salah pencatatan tile buang oleh pemain..."
                rows={3}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '12.5px',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              />
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
              <button
                type="button"
                onClick={() => setRevisionModalOpen(false)}
                style={{
                  padding: '10px 18px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  backgroundColor: '#FFFFFF',
                  color: '#475569',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmittingRevision || !revisionCalculation.isValid}
                onClick={handleExecuteRevision}
                style={{
                  padding: '10px 22px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#004F27',
                  color: '#FAF8F5',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: isSubmittingRevision || !revisionCalculation.isValid ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <CheckCircle size={15} />
                <span>{isSubmittingRevision ? 'Menyimpan Revisi...' : 'Simpan Revisi & Sinkronkan'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 6. MODAL VOID / PEMBATALAN SKOR ───────────────────────────────── */}
      {voidModalOpen && activeRecordForVoid && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(10, 26, 17, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            maxWidth: '480px',
            width: '100%',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#DC2626', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldAlert size={20} />
              <span>Batalkan (Void) Skor Ronde #{activeRecordForVoid.round_number}</span>
            </h3>
            <p style={{ margin: 0, fontSize: '13px', color: '#5A675E' }}>
              Kemenangan {activeRecordForVoid.winner_name} (+{activeRecordForVoid.points_awarded} Pts) akan dinolkan dari leaderboard. Aksi ini tercatat di audit log wasit.
            </p>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '6px' }}>
                Alasan Pembatalan Skor *
              </label>
              <textarea
                value={voidReasonInput}
                onChange={(e) => setVoidReasonInput(e.target.value)}
                placeholder="Contoh: Kesalahan input double oleh wasit..."
                rows={3}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #FECACA', fontSize: '12.5px', boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setVoidModalOpen(false)}
                style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', fontSize: '12.5px', cursor: 'pointer' }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmittingVoid}
                onClick={handleExecuteVoid}
                style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', backgroundColor: '#DC2626', color: '#FFFFFF', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer' }}
              >
                {isSubmittingVoid ? 'Membatalkan...' : 'Konfirmasi Batalkan Skor'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 7. MODAL AUDIT TRAIL REVISI (BEFORE VS AFTER) ─────────────────── */}
      {auditTrailModalOpen && selectedRecordForAudit && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(10, 26, 17, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            maxWidth: '560px',
            width: '100%',
            maxHeight: '85vh',
            overflowY: 'auto',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#111E18' }}>
                Riwayat Audit Revisi Ronde #{selectedRecordForAudit.round_number}
              </h3>
              <button type="button" onClick={() => setAuditTrailModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#7A897F' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ fontSize: '12.5px', color: '#5A675E' }}>
              Menampilkan jejak riwayat koreksi skor yang dilakukan oleh administrator resmi.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {selectedRecordForAudit.revisions && selectedRecordForAudit.revisions.length > 0 ? (
                selectedRecordForAudit.revisions.map((rev, idx) => (
                  <div
                    key={rev.id || idx}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid #E4E0D8',
                      backgroundColor: '#FAF8F5',
                      fontSize: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, color: '#004F27', marginBottom: '4px' }}>
                      <span>Revisi #{idx + 1} &bull; Oleh {rev.admin_name}</span>
                      <span style={{ fontSize: '11px', color: '#7A897F' }}>{rev.revised_at}</span>
                    </div>
                    <div style={{ marginTop: '4px' }}>
                      <strong>Pemenang:</strong> {rev.previous_winner_name} &rarr; <strong>{rev.new_winner_name}</strong>
                    </div>
                    <div>
                      <strong>Poin:</strong> {rev.previous_points} Pts ({rev.previous_fan} Fan) &rarr; <strong>{rev.new_points} Pts ({rev.new_fan} Fan)</strong>
                    </div>
                    <div style={{ marginTop: '6px', fontStyle: 'italic', color: '#92400E', backgroundColor: '#FEF3C7', padding: '4px 8px', borderRadius: '4px' }}>
                      Alasan: &quot;{rev.alasan_revisi}&quot;
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ textAlign: 'center', padding: '20px', color: '#7A897F' }}>
                  Tidak ada catatan riwayat revisi tambahan.
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
              <button
                type="button"
                onClick={() => setAuditTrailModalOpen(false)}
                style={{ padding: '8px 18px', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', fontSize: '12.5px', cursor: 'pointer' }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 8. MODAL POINT LEDGER ATLET (BUKU BESAR POIN) ─────────────────── */}
      {ledgerModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(10, 26, 17, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            maxWidth: '680px',
            width: '100%',
            maxHeight: '88vh',
            overflowY: 'auto',
            padding: '26px',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#004F27', backgroundColor: '#EBF6EE', padding: '2px 8px', borderRadius: '4px' }}>
                  TRANSPARANSI SKOR ATLET
                </span>
                <h3 style={{ margin: '4px 0 0 0', fontSize: '18px', fontWeight: 800, color: '#111E18' }}>
                  Point Ledger: {ledgerData?.player?.nama || 'Memuat Atlet...'}
                </h3>
                <div style={{ fontSize: '12px', color: '#5A675E' }}>
                  {ledgerData?.player?.email} &bull; Tingkat: {ledgerData?.player?.tingkat_kemahiran}
                </div>
              </div>
              <button type="button" onClick={() => setLedgerModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#7A897F' }}>
                <X size={20} />
              </button>
            </div>

            {loadingLedger ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#7A897F' }}>
                Memuat buku besar transaksi poin atlet...
              </div>
            ) : !ledgerData ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#DC2626' }}>
                Gagal memuat data buku besar poin.
              </div>
            ) : (
              <>
                {/* Summary Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: '#166534', fontWeight: 700 }}>Total Menang</div>
                    <div style={{ fontSize: '18px', fontWeight: 900, color: '#166534' }}>{ledgerData.summary.total_wins}x</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#FEF2F2', border: '1px solid #FECACA', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: '#991B1B', fontWeight: 700 }}>Total Discard</div>
                    <div style={{ fontSize: '18px', fontWeight: 900, color: '#991B1B' }}>{ledgerData.summary.total_discards}x</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#EBF6EE', border: '1px solid #D7E6DB', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: '#004F27', fontWeight: 700 }}>Poin Diperoleh</div>
                    <div style={{ fontSize: '18px', fontWeight: 900, color: '#004F27' }}>+{ledgerData.summary.total_points_won}</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#183629', color: '#FAF8F5', textAlign: 'center' }}>
                    <div style={{ fontSize: '11px', color: '#E2BC55', fontWeight: 800 }}>Poin Klasemen</div>
                    <div style={{ fontSize: '18px', fontWeight: 900, color: '#FAF8F5' }}>+{ledgerData.summary.net_points}</div>
                  </div>
                </div>

                {/* Ledger Transactions List */}
                <div style={{ maxHeight: '320px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {ledgerData.transactions.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '24px', color: '#7A897F', fontSize: '12.5px' }}>
                      Belum ada catatan pertandingan untuk atlet ini.
                    </div>
                  ) : (
                    ledgerData.transactions.map((tx: any, idx: number) => (
                      <div
                        key={idx}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '8px',
                          border: '1px solid #E4E0D8',
                          backgroundColor: tx.type === 'win' ? '#FFFFFF' : '#FFFDF5',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '12px'
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 800, color: '#111E18' }}>
                            {tx.type_label} &bull; Ronde #{tx.round_number} ({tx.table_name})
                          </div>
                          <div style={{ fontSize: '11px', color: '#5A675E' }}>
                            {tx.event_name ? `Event: ${tx.event_name}` : tx.session_name} &bull; {tx.win_method_label}
                            {tx.opponent_name && ` &bull; Lawan: ${tx.opponent_name}`}
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div style={{
                            fontWeight: 900,
                            fontSize: '13px',
                            color: tx.points_delta > 0 ? '#166534' : '#DC2626'
                          }}>
                            {tx.points_delta > 0 ? `+${tx.points_delta}` : tx.points_delta} PTS
                          </div>
                          <div style={{ fontSize: '10px', color: '#7A897F' }}>{tx.date}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
              <button
                type="button"
                onClick={() => setLedgerModalOpen(false)}
                style={{ padding: '8px 18px', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', fontSize: '12.5px', cursor: 'pointer' }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 9. MODAL HASIL AUDIT & SINKRONISASI LEADERBOARD ──────────────── */}
      {auditSyncModalOpen && auditSyncData && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(10, 26, 17, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            maxWidth: '520px',
            width: '100%',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#166534', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle size={22} color="#166534" />
              <span>Hasil Verifikasi &amp; Audit Integritas Skor</span>
            </h3>

            <div style={{ fontSize: '12.5px', color: '#5A675E' }}>
              Sistem telah melakukan rekalkulasi matematis menyeluruh antara log pertandingan per meja dan total poin pada klasemen atlet:
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '10px',
              padding: '14px',
              borderRadius: '10px',
              backgroundColor: '#F0FDF4',
              border: '1px solid #BBF7D0',
              fontSize: '12px'
            }}>
              <div>
                <span style={{ color: '#5A675E' }}>Status Integritas:</span>
                <div style={{ fontWeight: 800, color: '#166534', fontSize: '14px' }}>
                  {auditSyncData.integrity_status === 'HEALTHY_SYNCED' ? '100% SINKRON (SEHAT)' : 'ADA ANOMALI'}
                </div>
              </div>
              <div>
                <span style={{ color: '#5A675E' }}>Musim Aktif:</span>
                <div style={{ fontWeight: 700, color: '#111E18' }}>{auditSyncData.season}</div>
              </div>
              <div>
                <span style={{ color: '#5A675E' }}>Total Ronde Aktif:</span>
                <div style={{ fontWeight: 700, color: '#111E18' }}>{auditSyncData.total_active_wins} Ronde</div>
              </div>
              <div>
                <span style={{ color: '#5A675E' }}>Total Poin Terdistribusi:</span>
                <div style={{ fontWeight: 800, color: '#004F27' }}>+{auditSyncData.total_active_points} Pts</div>
              </div>
              <div>
                <span style={{ color: '#5A675E' }}>Ronde Dibatalkan (Void):</span>
                <div style={{ fontWeight: 700, color: '#DC2626' }}>{auditSyncData.total_voided_wins} Ronde</div>
              </div>
              <div>
                <span style={{ color: '#5A675E' }}>Total Revisi Diaudit:</span>
                <div style={{ fontWeight: 700, color: '#D97706' }}>{auditSyncData.total_revisions_logged} Log</div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
              <button
                type="button"
                onClick={() => setAuditSyncModalOpen(false)}
                style={{ padding: '8px 20px', borderRadius: '8px', border: 'none', backgroundColor: '#004F27', color: '#FAF8F5', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer' }}
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 10. MODAL RESET SEASON ROLLOVER ───────────────────────────────── */}
      {showResetModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(10, 26, 17, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            maxWidth: '480px',
            width: '100%',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#DC2626', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <RotateCcw size={18} />
              <span>Rollover Musim Baru (Non-Destructive)</span>
            </h3>
            <p style={{ margin: 0, fontSize: '12.5px', color: '#5A675E' }}>
              Poin leaderboard akan dimulai kembali untuk musim baru, sedangkan seluruh riwayat pertandingan musim sebelumnya tetap tersimpan utuh di database.
            </p>

            <div>
              <label style={{ fontSize: '12px', fontWeight: 700, color: '#111E18', display: 'block', marginBottom: '6px' }}>
                Nama Musim Baru *
              </label>
              <input
                type="text"
                value={newSeasonInput}
                onChange={(e) => setNewSeasonInput(e.target.value)}
                placeholder="Contoh: Season 2026/2027"
                style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', fontSize: '12.5px', cursor: 'pointer' }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isResettingSeason}
                onClick={handleExecuteResetSeason}
                style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', backgroundColor: '#DC2626', color: '#FFFFFF', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer' }}
              >
                {isResettingSeason ? 'Memproses...' : 'Buka Musim Baru'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
