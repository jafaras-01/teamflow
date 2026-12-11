import { create } from 'zustand';

export interface User { id: string; name: string; email: string; avatarUrl?: string | null }

const BASE = import.meta.env.VITE_API_URL ?? '';

interface AuthState {
  token: string | null;
  user: User | null;
  setAuth: (token: string, user: User) => void;
  setUser: (u: User) => void;
  logout: () => void;
}
export const useAuth = create<AuthState>((set) => ({
  token: localStorage.getItem('tf_token'),
  user: JSON.parse(localStorage.getItem('tf_user') || 'null'),
  setAuth: (token, user) => {
    localStorage.setItem('tf_token', token);
    localStorage.setItem('tf_user', JSON.stringify(user));
    set({ token, user });
  },
  setUser: (user) => {
    localStorage.setItem('tf_user', JSON.stringify(user));
    set({ user });
  },
  logout: () => {
    localStorage.removeItem('tf_token');
    localStorage.removeItem('tf_user');
    set({ token: null, user: null });
  },
}));

export interface Toast { id: number; kind: 'success' | 'error'; text: string }
export const useToasts = create<{ toasts: Toast[]; push: (kind: Toast['kind'], text: string) => void }>((set) => ({
  toasts: [],
  push: (kind, text) => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4000);
  },
}));
export const toast = {
  success: (t: string) => useToasts.getState().push('success', t),
  error: (t: string) => useToasts.getState().push('error', t),
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public errors?: { field: string; message: string }[]) {
    super(message);
  }
  fieldErrors() {
    return Object.fromEntries((this.errors ?? []).map((e) => [e.field, e.message]));
  }
}

export async function api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const token = useAuth.getState().token;
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/v1${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server. Periksa koneksi Anda.');
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !url.startsWith('/auth/login')) {
    useAuth.getState().logout();
  }
  if (!res.ok) throw new ApiError(res.status, json.message || 'Terjadi kesalahan', json.errors);
  return json.data as T;
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan');

export const STATUS_META: Record<string, { label: string; cls: string }> = {
  TODO: { label: 'To Do', cls: 'bg-slate-100 text-slate-700' },
  IN_PROGRESS: { label: 'In Progress', cls: 'bg-indigo-100 text-indigo-700' },
  REVIEW: { label: 'Review', cls: 'bg-amber-100 text-amber-800' },
  DONE: { label: 'Done', cls: 'bg-green-100 text-green-700' },
};
export const STATUSES = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'];
export const PRIORITY_META: Record<string, { label: string; cls: string }> = {
  LOW: { label: 'Rendah', cls: 'bg-slate-100 text-slate-600' },
  MEDIUM: { label: 'Sedang', cls: 'bg-sky-100 text-sky-700' },
  HIGH: { label: 'Tinggi', cls: 'bg-orange-100 text-orange-700' },
  URGENT: { label: 'Mendesak', cls: 'bg-red-100 text-red-700' },
};
export const ROLE_LABEL: Record<string, string> = { OWNER: 'Owner', ADMIN: 'Admin', PROJECT_MANAGER: 'Project Manager', MEMBER: 'Member' };
export const PROJECT_STATUS: Record<string, string> = { ACTIVE: 'Aktif', ON_HOLD: 'Ditunda', COMPLETED: 'Selesai', ARCHIVED: 'Diarsipkan' };

export const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
export const toInput = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const ago = (d: string) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
};
export const ACTION_TEXT: Record<string, string> = {
  WORKSPACE_CREATED: 'membuat workspace', WORKSPACE_UPDATED: 'memperbarui workspace', MEMBER_INVITED: 'mengundang anggota',
  MEMBER_JOINED: 'bergabung ke workspace', MEMBER_LEFT: 'keluar dari workspace', MEMBER_REMOVED: 'mengeluarkan anggota',
  MEMBER_ROLE_CHANGED: 'mengubah peran anggota', PROJECT_CREATED: 'membuat proyek', PROJECT_UPDATED: 'memperbarui proyek',
  PROJECT_DELETED: 'menghapus proyek', PROJECT_MEMBER_ADDED: 'menambah anggota proyek', TASK_CREATED: 'membuat tugas',
  TASK_UPDATED: 'memperbarui tugas', TASK_DELETED: 'menghapus tugas', TASK_STATUS_CHANGED: 'mengubah status tugas',
  TASK_ASSIGNEES_CHANGED: 'mengubah penanggung jawab', COMMENT_ADDED: 'berkomentar pada tugas',
};
