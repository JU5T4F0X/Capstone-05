/**
 * MahjongYuks API Client
 * Mengacu pada AGENTS.md (Single API Client for Laravel Backend)
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: Record<string, string[]>;
}

export interface User {
  id: number;
  nama: string;
  email: string;
  no_telepon?: string;
  role: 'admin' | 'player';
  handle?: string;
  dan_rank?: string;
  points?: number;
  avatar_url?: string;
  kemahiran?: string;
  tingkat_kemahiran?: string;
}

export interface ApiEvent {
  id: number | string;
  nama_event: string;
  deskripsi: string;
  tanggal_event: string | null;
  tanggal_formatted?: string | null;
  waktu_mulai?: string;
  waktu_selesai?: string;
  waktu_formatted?: string;
  status: string;
  status_label?: string;
  jenis_event?: 'Event' | 'Non-Event' | string;
  venue?: string;
  venue_id?: number | string;
  biaya?: string;
  kuota?: string;
  max_kuota?: number;
  sisa_kuota?: number;
  jumlah_meja?: number;
  pendaftarans_count?: number;
  is_registered?: boolean;
  registration_status?: string | null;
  kategori?: string;
  badge_class?: string;
  foto?: string;
  standar_aturan?: string;
  kapasitas_meja?: string;
}

export interface ApiEventPeserta {
  id: number;
  player_id: number;
  nama_peserta: string;
  email: string;
  no_telepon: string;
  tanggal_daftar: string | null;
  tanggal_daftar_formatted?: string | null;
  status_pendaftaran: string;
  catatan?: string | null;
}

export interface ApiMyEventRegistration {
  pendaftaran_id: number;
  status_pendaftaran: string;
  tanggal_daftar: string | null;
  created_at?: string | null;
  catatan?: string | null;
  event: ApiEvent | null;
}

export interface ApiVenue {
  id: number | string;
  nama_venue: string;
  alamat: string;
  kota_kecamatan?: string;
  telepon?: string | null;
  email?: string | null;
  deskripsi: string;
  status: string;
  foto?: string;
  jumlah_meja?: number;
  kapasitas?: string;
  rating?: number;
  jam_buka?: string;
  jam_buka_raw?: string;
  jam_tutup_raw?: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
  maps_url?: string;
  fasilitas?: string[];
  fasilitas_text?: string;
  tipe_meja?: string;
  mejas?: Array<{
    id: number;
    nomor_meja: string;
    kapasitas: number;
    status: string;
  }>;
  events?: Array<{
    id: number | string;
    nama_event: string;
    tanggal_formatted?: string | null;
    waktu_formatted?: string;
    biaya?: string;
    status?: string;
  }>;
}

export interface ApiJadwalItem {
  id: string;
  event_id?: number | string;
  tipe: 'event' | 'sesi_permainan' | 'non_event' | string;
  jenis_event?: 'Event' | 'Non-Event' | string;
  judul: string;
  deskripsi: string;
  tanggal: string | null;
  tanggal_formatted?: string | null;
  waktu: string;
  venue: string;
  venue_id?: number | string;
  alamat?: string;
  status: string;
  status_code?: string;
  biaya: string;
  aturan?: string;
  kapasitas?: string;
  fasilitas?: string;
}

export interface ApiJadwalData {
  events: ApiJadwalItem[];
  sesi_permainan: ApiJadwalItem[];
}

export interface ApiPromosi {
  id: number;
  judul: string;
  mitra: string | null;
  kategori: string;
  deskripsi: string | null;
  benefit_voucher: string | null;
  harga_promo: string | null;
  jadwal_promo: string | null;
  lokasi: string | null;
  kontak_rsvp: string | null;
  whatsapp_url: string | null;
  cta_label: string;
  cta_url: string;
  poster: string;
  urutan: number;
  is_active: boolean;
  status_label: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export class ApiClient {
  private static getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('mahjongyuks_token');
  }

  public static setToken(token: string): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('mahjongyuks_token', token);
    }
  }

  public static clearToken(): void {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('mahjongyuks_token');
      localStorage.removeItem('mahjongyuks_user');
    }
  }

  public static getUser(): User | null {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem('mahjongyuks_user');
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  public static setUser(user: User): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('mahjongyuks_user', JSON.stringify(user));
    }
  }

  public static async request<T = any>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const token = this.getToken();

    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

    const headers: Record<string, string> = {
      'Accept': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (!isFormData) {
      headers['Content-Type'] = 'application/json';
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const res = await fetch(url, {
        ...options,
        headers,
      });

      const json = await res.json().catch(() => null);

      if (!res.ok) {
        return {
          success: false,
          message: json?.message || `HTTP error ${res.status}: ${res.statusText}`,
          errors: json?.errors,
        };
      }

      return json || { success: true };
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Koneksi ke server gagal (offline/unreachable).',
      };
    }
  }

  // Auth Endpoints
  public static async login(credentials: Record<string, any>) {
    return this.request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
  }

  public static async register(data: {
    nama: string;
    email: string;
    password: string;
    no_telepon?: string;
    handle?: string;
    kemahiran?: string;
  }) {
    return this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ ...data, role: 'player' }),
    });
  }

  public static async logout() {
    try {
      await this.request('/auth/logout', { method: 'POST' });
    } finally {
      this.clearToken();
    }
  }

  public static async me() {
    return this.request<User>('/auth/me');
  }

  public static async updateProfile(data: {
    nama?: string;
    no_telepon?: string;
    tingkat_kemahiran?: string;
    kemahiran?: string;
  }): Promise<ApiResponse<User>> {
    const res = await this.request<User>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });

    if (res.success && res.data) {
      this.setUser(res.data);
    }

    return res;
  }

  // Event Endpoints (User & Admin)
  public static async getEvents(params?: { q?: string; status?: string; sort_order?: 'asc' | 'desc' | string }): Promise<ApiResponse<ApiEvent[]>> {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.status) query.append('status', params.status);
    if (params?.sort_order) query.append('sort_order', params.sort_order);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<ApiEvent[]>(`/events${qs}`);
  }

  public static async getEventById(id: string | number): Promise<ApiResponse<ApiEvent>> {
    return this.request<ApiEvent>(`/events/${id}`);
  }

  public static async createEvent(data: FormData | Record<string, any>): Promise<ApiResponse<ApiEvent>> {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    return this.request<ApiEvent>('/events', {
      method: 'POST',
      body: isFormData ? data : JSON.stringify(data),
    });
  }

  public static async updateEvent(id: string | number, data: FormData | Record<string, any>): Promise<ApiResponse<ApiEvent>> {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    // Gunakan POST untuk FormData agar file upload Laravel bekerja optimal
    return this.request<ApiEvent>(`/events/${id}`, {
      method: isFormData ? 'POST' : 'PUT',
      body: isFormData ? data : JSON.stringify(data),
    });
  }

  public static async deleteEvent(id: string | number): Promise<ApiResponse> {
    return this.request(`/events/${id}`, {
      method: 'DELETE',
    });
  }

  // Pendaftaran Event (Wajib Login Player)
  public static async daftarEvent(id: string | number, catatan?: string): Promise<ApiResponse> {
    return this.request(`/events/${id}/daftar`, {
      method: 'POST',
      body: JSON.stringify({ catatan: catatan || '' }),
    });
  }

  public static async batalDaftarEvent(id: string | number): Promise<ApiResponse> {
    return this.request(`/events/${id}/batal`, {
      method: 'POST',
    });
  }

  public static async getEventPeserta(id: string | number): Promise<ApiResponse<{
    event_id: number;
    nama_event: string;
    total_peserta: number;
    peserta: ApiEventPeserta[];
  }>> {
    return this.request(`/events/${id}/peserta`);
  }

  public static async getMyEventRegistrations(): Promise<ApiResponse<ApiMyEventRegistration[]>> {
    return this.request<ApiMyEventRegistration[]>('/user/event-registrations');
  }

  // Venue Endpoints (User & Admin)
  public static async getVenues(params?: { q?: string; status?: string }): Promise<ApiResponse<ApiVenue[]>> {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.status) query.append('status', params.status);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<ApiVenue[]>(`/venues${qs}`);
  }

  public static async getVenueById(id: string | number): Promise<ApiResponse<ApiVenue>> {
    return this.request<ApiVenue>(`/venues/${id}`);
  }

  public static async createVenue(data: FormData | Record<string, any>): Promise<ApiResponse<ApiVenue>> {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    return this.request<ApiVenue>('/venues', {
      method: 'POST',
      body: isFormData ? data : JSON.stringify(data),
    });
  }

  public static async updateVenue(id: string | number, data: FormData | Record<string, any>): Promise<ApiResponse<ApiVenue>> {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    return this.request<ApiVenue>(`/venues/${id}`, {
      method: isFormData ? 'POST' : 'PUT',
      body: isFormData ? data : JSON.stringify(data),
    });
  }

  public static async deleteVenue(id: string | number): Promise<ApiResponse> {
    return this.request(`/venues/${id}`, {
      method: 'DELETE',
    });
  }

  // Promosi & Iklan Endpoints (Player & Admin CRUD)
  public static async getPromosis(params?: {
    q?: string;
    status?: string;
    kategori?: string;
    all?: boolean;
  }): Promise<ApiResponse<ApiPromosi[]>> {
    const query = new URLSearchParams();
    if (params?.q) query.append('q', params.q);
    if (params?.status) query.append('status', params.status);
    if (params?.kategori) query.append('kategori', params.kategori);
    if (params?.all) query.append('all', '1');
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<ApiPromosi[]>(`/promosis${qs}`);
  }

  public static async getPromosiById(id: string | number): Promise<ApiResponse<ApiPromosi>> {
    return this.request<ApiPromosi>(`/promosis/${id}`);
  }

  public static async createPromosi(
    data: FormData | Record<string, unknown>
  ): Promise<ApiResponse<ApiPromosi>> {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    return this.request<ApiPromosi>('/promosis', {
      method: 'POST',
      body: isFormData ? data : JSON.stringify(data),
    });
  }

  public static async updatePromosi(
    id: string | number,
    data: FormData | Record<string, unknown>
  ): Promise<ApiResponse<ApiPromosi>> {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    return this.request<ApiPromosi>(`/promosis/${id}`, {
      method: isFormData ? 'POST' : 'PUT',
      body: isFormData ? data : JSON.stringify(data),
    });
  }

  public static async togglePromosiStatus(id: string | number): Promise<ApiResponse<ApiPromosi>> {
    return this.request<ApiPromosi>(`/promosis/${id}/toggle`, {
      method: 'PATCH',
    });
  }

  public static async deletePromosi(id: string | number): Promise<ApiResponse> {
    return this.request(`/promosis/${id}`, {
      method: 'DELETE',
    });
  }

  // Jadwal Endpoints
  public static async getJadwal(params?: { venue_id?: string | number; tanggal?: string; sort_order?: 'asc' | 'desc' | string }): Promise<ApiResponse<ApiJadwalData>> {
    const query = new URLSearchParams();
    if (params?.venue_id) query.append('venue_id', String(params.venue_id));
    if (params?.tanggal) query.append('tanggal', params.tanggal);
    if (params?.sort_order) query.append('sort_order', params.sort_order);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<ApiJadwalData>(`/jadwal${qs}`);
  }

  // ── Pemesanan Endpoints (Sprint 3) ─────────────────────────────────────────
  public static async getMyBookings(): Promise<ApiResponse<any[]>> {
    return this.request('/pemesanans');
  }

  public static async createBooking(payload: {
    meja_id: number;
    tanggal_main: string;
    waktu_mulai: string;
    waktu_selesai: string;
    jumlah_pemain: number;
    jenis_pemesanan: 'Casual' | 'Competitive';
    durasi_jam?: number;
    kursi_pilihan?: 'ton' | 'nan' | 'sha' | 'pei';
    metode_pembayaran?: string;
    total_biaya?: number;
    pilihan_bayar?: 'bayar_nanti' | 'bayar_langsung';
  }): Promise<ApiResponse<any>> {
    return this.request('/pemesanans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public static async cancelBooking(id: number): Promise<ApiResponse> {
    return this.request(`/pemesanans/${id}/cancel`, {
      method: 'PUT',
    });
  }

  public static async bayarOnline(id: number | string): Promise<ApiResponse<{
    pemesanan_id: number;
    kode_booking: string;
    order_id: string;
    snap_token: string;
    total_bayar: number;
  }>> {
    const cleanId = typeof id === 'string' && id.includes('BOK-')
      ? parseInt(id.split('BOK-')[1].replace(/^0+/, ''), 10)
      : id;
    return this.request(`/pemesanans/${cleanId}/bayar-online`, {
      method: 'POST',
    });
  }

  public static async gantiKursi(
    id: number,
    payload: { meja_id: number; kursi_baru: string }
  ): Promise<ApiResponse<any>> {
    return this.request(`/pemesanans/${id}/ganti-kursi`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public static async adminBayarCash(id: number): Promise<ApiResponse<any>> {
    return this.request(`/pemesanans/${id}/bayar-cash`, {
      method: 'POST',
    });
  }

  public static async adminRejectBooking(id: number): Promise<ApiResponse<any>> {
    return this.request(`/pemesanans/${id}/reject`, {
      method: 'POST',
    });
  }

  public static async adminSwitchSeat(
    id: number,
    payload: { meja_id: number; kursi_baru: string; swap_with_pemesanan_id?: number }
  ): Promise<ApiResponse<any>> {
    return this.request(`/pemesanans/${id}/admin-switch-seat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // ── Pembayaran Endpoints (Sprint 4 & Financial Analytics) ───────────────────
  public static async getPembayarans(params?: {
    status?: string;
    search?: string;
    start_date?: string;
    end_date?: string;
    metode?: string;
    player_id?: number | string;
    page?: number;
    per_page?: number;
  }): Promise<ApiResponse<any>> {
    const query = new URLSearchParams();
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.start_date) query.set('start_date', params.start_date);
    if (params?.end_date) query.set('end_date', params.end_date);
    if (params?.metode && params.metode !== 'all') query.set('metode', params.metode);
    if (params?.player_id) query.set('player_id', String(params.player_id));
    if (params?.page) query.set('page', String(params.page));
    if (params?.per_page) query.set('per_page', String(params.per_page));

    const qs = query.toString();
    return this.request(`/pembayarans${qs ? `?${qs}` : ''}`);
  }

  public static async getFinancialStats(params?: {
    period?: 'daily' | 'weekly' | 'monthly';
    start_date?: string;
    end_date?: string;
  }): Promise<ApiResponse<any>> {
    const query = new URLSearchParams();
    if (params?.period) query.set('period', params.period);
    if (params?.start_date) query.set('start_date', params.start_date);
    if (params?.end_date) query.set('end_date', params.end_date);

    const qs = query.toString();
    return this.request(`/admin/financial-stats${qs ? `?${qs}` : ''}`);
  }

  public static async verifikasiPembayaran(id: number | string, status: 'paid' | 'failed' | 'pending'): Promise<ApiResponse<any>> {
    return this.request(`/pembayarans/${id}/verifikasi`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
  }

  public static async simulatePayment(
    pemesananId: number,
    metode: string = 'QRIS Instant'
  ): Promise<ApiResponse<any>> {
    return this.request(`/pembayarans/${pemesananId}/simulasi`, {
      method: 'POST',
      body: JSON.stringify({ metode_pembayaran: metode }),
    });
  }

  // ── Meja Endpoints ────────────────────────────────────────────────────────
  public static async getMejas(params?: {
    venue_id?: number | string;
    event_id?: number | string | null;
    tanggal_main?: string;
    waktu_mulai?: string;
    durasi_jam?: number;
    status?: string;
  } | number | string): Promise<ApiResponse<any[]>> {
    if (typeof params === 'number' || typeof params === 'string') {
      return this.request(`/mejas?venue_id=${params}`);
    }
    const query = new URLSearchParams();
    if (params?.venue_id) query.append('venue_id', String(params.venue_id));
    if (params?.event_id) query.append('event_id', String(params.event_id));
    if (params?.tanggal_main) query.append('tanggal_main', params.tanggal_main);
    if (params?.waktu_mulai) query.append('waktu_mulai', params.waktu_mulai);
    if (params?.durasi_jam) query.append('durasi_jam', String(params.durasi_jam));
    if (params?.status) query.append('status', params.status);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request(`/mejas${qs}`);
  }

  // -- Leaderboard & Skor Atlet (RF-07 & RF-08) ------------------------------
  public static async getLeaderboard(params?: { tier?: string; q?: string; limit?: number }): Promise<ApiResponse<any[]>> {
    const query = new URLSearchParams();
    if (params?.tier) query.append('tier', params.tier);
    if (params?.q) query.append('q', params.q);
    if (params?.limit) query.append('limit', String(params.limit));
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any[]>(`/leaderboard${qs}`);
  }

  public static async resetLeaderboardScores(): Promise<ApiResponse<any>> {
    return this.request<any>('/leaderboard/reset', {
      method: 'POST',
    });
  }

  public static async getPlayersList(): Promise<ApiResponse<any[]>> {
    return this.request<any[]>('/players');
  }

  public static async getSessions(): Promise<ApiResponse<any[]>> {
    return this.request<any[]>('/sesi-bermain');
  }

  public static async recordScore(payload: {
    player_id: number;
    skor: number;
    peringkat: number;
    event_id?: number | string;
    sesi_id?: number;
    catatan_wasit?: string;
  }): Promise<ApiResponse<any>> {
    return this.request<any>('/skor-pemain', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // -- Hong Kong Mahjong Scoring & Referee Desk ─────────────────────────────
  public static async getHkConfig(): Promise<ApiResponse<any>> {
    return this.request<any>('/hk/config');
  }

  public static async getHkSessions(status: string = 'active'): Promise<ApiResponse<any[]>> {
    return this.request<any[]>(`/hk/sessions?status=${status}`);
  }

  public static async getHkTables(sessionId: number): Promise<ApiResponse<any>> {
    return this.request<any>(`/hk/sessions/${sessionId}/tables`);
  }

  public static async recordHkWin(payload: {
    sesi_id: number;
    game_table_id: number;
    winner_id: number;
    win_method: 'self_draw' | 'discard';
    discarder_id?: number | null;
    hand_codes: string[];
    idempotency_key: string;
  }): Promise<ApiResponse<any>> {
    return this.request<any>('/hk/record-win', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public static async voidHkWin(
    recordId: number,
    reason: string = 'Koreksi wasit'
  ): Promise<ApiResponse<any>> {
    return this.request<any>(`/hk/win-records/${recordId}/void`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public static async reviseHkWin(
    recordId: number,
    payload: {
      winner_id: number;
      win_method: 'self_draw' | 'discard';
      discarder_id?: number | null;
      hand_codes: string[];
      alasan_revisi: string;
    }
  ): Promise<ApiResponse<any>> {
    return this.request<any>(`/hk/win-records/${recordId}/revise`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public static async getHkPlayerLedger(playerId: number): Promise<ApiResponse<any>> {
    return this.request<any>(`/hk/player-ledger/${playerId}`);
  }

  public static async getHkMatchExplorer(params?: {
    event_id?: number;
    session_id?: number;
  }): Promise<ApiResponse<any[]>> {
    const q = new URLSearchParams();
    if (params?.event_id) q.set('event_id', String(params.event_id));
    if (params?.session_id) q.set('session_id', String(params.session_id));
    const queryStr = q.toString() ? `?${q.toString()}` : '';
    return this.request<any[]>(`/hk/match-explorer${queryStr}`);
  }

  public static async verifyAndSyncHkScores(): Promise<ApiResponse<any>> {
    return this.request<any>('/hk/leaderboard/verify-sync', {
      method: 'POST',
    });
  }

  public static async getHkSessionHistory(sessionId: number): Promise<ApiResponse<any[]>> {
    return this.request<any[]>(`/hk/sessions/${sessionId}/history`);
  }

  public static async resetHkLeaderboard(newSeason?: string): Promise<ApiResponse<any>> {
    return this.request<any>('/hk/leaderboard/reset', {
      method: 'POST',
      body: JSON.stringify({ new_season: newSeason }),
    });
  }

  public static async getMyGameHistory(): Promise<ApiResponse<{
    stats: {
      totalMatches: number;
      totalWins: number;
      winRate: string;
      totalPoints: number;
    };
    history: Array<{
      id: number | string;
      match_name: string;
      tanggal: string;
      peringkat: number;
      skor: number;
      catatan_wasit?: string | null;
      sesi_id?: number;
      event_name?: string | null;
    }>;
  }>> {
    return this.request('/user/game-history');
  }
}

export default ApiClient;
