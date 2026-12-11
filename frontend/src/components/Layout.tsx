import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, FolderKanban, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, UserCircle, Users, WifiOff } from 'lucide-react';
import clsx from 'clsx';
import { create } from 'zustand';
import { api, ROLE_LABEL, toast, useAuth } from '../lib';
import { connectSocket, useConn } from '../socket';
import { Avatar, Button, Modal, Field, Input, Spinner } from './ui';

interface WS { id: string; name: string; myRole: string }
export const useWs = create<{ id: string | null; set: (id: string) => void }>((set) => ({
  id: localStorage.getItem('tf_ws'),
  set: (id) => { localStorage.setItem('tf_ws', id); set({ id }); },
}));

export function useCurrentWs() {
  const { data: list, isLoading } = useQuery({ queryKey: ['workspaces'], queryFn: () => api<WS[]>('GET', '/workspaces') });
  const id = useWs((s) => s.id);
  const current = list?.find((w) => w.id === id) ?? list?.[0] ?? null;
  return { list, current, isLoading };
}

function CreateWorkspace({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const setWs = useWs((s) => s.set);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Buat workspace" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try {
          const w = await api<WS>('POST', '/workspaces', { name });
          await qc.invalidateQueries({ queryKey: ['workspaces'] });
          setWs(w.id); toast.success('Workspace dibuat'); onClose();
        } catch (x: any) { setErr(x.fieldErrors?.().name ?? x.message); } finally { setBusy(false); }
      }}>
        <Field label="Nama workspace" error={err}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Tim Skripsi" /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy}>Buat</Button></div>
      </form>
    </Modal>
  );
}

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/projects', label: 'Proyek', icon: FolderKanban },
  { to: '/workspace', label: 'Workspace', icon: Users },
  { to: '/notifications', label: 'Notifikasi', icon: Bell },
  { to: '/profile', label: 'Profil', icon: UserCircle },
];

export default function Layout() {
  const user = useAuth((s) => s.user)!;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { list, current, isLoading } = useCurrentWs();
  const setWs = useWs((s) => s.set);
  const connected = useConn((s) => s.connected);
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data: notif } = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: any[]; unread: number }>('GET', '/notifications') });

  useEffect(() => connectSocket(() => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); }), [qc]);
  useEffect(() => { if (!connected) return; qc.invalidateQueries(); }, [connected, qc]);
  useEffect(() => setOpen(false), [navigate]);

  if (isLoading) return <Spinner />;

  const sidebar = (
    <aside className={clsx('flex h-full flex-col bg-sidebar text-slate-300', collapsed ? 'w-16' : 'w-64')}>
      <div className="flex items-center gap-2 px-4 py-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary font-bold text-white">T</span>
        {!collapsed && <span className="text-lg font-bold text-white">TeamFlow</span>}
      </div>
      {!collapsed && (
        <div className="px-3 pb-3">
          <label className="mb-1 block px-1 text-xs uppercase tracking-wide text-slate-500" htmlFor="ws-select">Workspace</label>
          <select
            id="ws-select" value={current?.id ?? ''}
            onChange={(e) => (e.target.value === '__new' ? setCreating(true) : setWs(e.target.value))}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-sm text-white"
          >
            {list?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            <option value="__new">+ Buat workspace baru</option>
          </select>
          {current && <p className="mt-1 px-1 text-xs text-slate-500">Peran: {ROLE_LABEL[current.myRole]}</p>}
        </div>
      )}
      <nav className="flex-1 space-y-1 px-2">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} title={label} className={({ isActive }) => clsx('flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-slate-800 text-white' : 'hover:bg-slate-800/60 hover:text-white')}>
            <span className="relative"><Icon className="size-5" />{label === 'Notifikasi' && !!notif?.unread && <span className="absolute -right-1.5 -top-1.5 size-2.5 rounded-full bg-danger" />}</span>
            {!collapsed && <span>{label}</span>}
            {!collapsed && label === 'Notifikasi' && !!notif?.unread && <span className="ml-auto rounded-full bg-danger px-1.5 text-xs text-white">{notif.unread}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="flex items-center gap-2 border-t border-slate-800 p-3">
        <Avatar name={user.name} />
        {!collapsed && <span className="min-w-0 flex-1 truncate text-sm text-white">{user.name}</span>}
        <button aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'} className="hidden rounded p-1 hover:bg-slate-800 lg:block" onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
        </button>
      </div>
    </aside>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      <div className="hidden lg:block">{sidebar}</div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/50" />
          <div className="relative h-full w-64" onClick={(e) => { e.stopPropagation(); if ((e.target as HTMLElement).closest('a')) setOpen(false); }}>{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-white px-4 py-3 lg:hidden">
          <button aria-label="Buka menu" onClick={() => setOpen(true)} className="rounded p-2 hover:bg-slate-100"><Menu className="size-5" /></button>
          <span className="font-bold">TeamFlow</span>
        </header>
        {!connected && (
          <div className="flex items-center justify-center gap-2 bg-amber-100 px-3 py-1.5 text-sm text-amber-800" role="status"><WifiOff className="size-4" /> Koneksi real-time terputus, mencoba menyambung kembali…</div>
        )}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {current ? <Outlet context={{ ws: current }} /> : (
            <div className="mx-auto max-w-md py-20 text-center">
              <h1 className="text-xl font-bold">Selamat datang, {user.name}!</h1>
              <p className="mt-2 text-sm text-muted">Mulai dengan membuat workspace pertama Anda, atau terima undangan dari tim.</p>
              <Button className="mt-4" onClick={() => setCreating(true)}>Buat workspace</Button>
            </div>
          )}
        </main>
      </div>
      {creating && <CreateWorkspace onClose={() => setCreating(false)} />}
    </div>
  );
}
