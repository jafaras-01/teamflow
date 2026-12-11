import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Trash2 } from 'lucide-react';
import { api, ago, errMsg, ROLE_LABEL, toast, useAuth } from '../lib';
import { Avatar, Badge, Button, Card, Confirm, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui';

export default function WorkspacePage() {
  const { ws } = useOutletContext<{ ws: { id: string; name: string; myRole: string } }>();
  const me = useAuth((s) => s.user)!;
  const qc = useQueryClient();
  const isAdmin = ws.myRole === 'OWNER' || ws.myRole === 'ADMIN';
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const full = useQuery({ queryKey: ['workspace', ws.id], queryFn: () => api('GET', `/workspaces/${ws.id}`) });
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['members', ws.id], queryFn: () => api('GET', `/workspaces/${ws.id}/members`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['members', ws.id] }); qc.invalidateQueries({ queryKey: ['workspaces'] }); };

  const setRole = useMutation({
    mutationFn: (v: { id: string; role: string }) => api('PATCH', `/workspaces/${ws.id}/members/${v.id}`, { role: v.role }),
    onSuccess: () => { toast.success('Peran diperbarui'); refresh(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api('DELETE', `/workspaces/${ws.id}/members/${id}`),
    onSuccess: () => { toast.success('Anggota dikeluarkan'); setRemoving(null); refresh(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const delWs = useMutation({
    mutationFn: () => api('DELETE', `/workspaces/${ws.id}`),
    onSuccess: () => { localStorage.removeItem('tf_ws'); window.location.href = '/'; },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorBox message="Gagal memuat anggota" onRetry={refetch} />;
  return (
    <>
      <PageHeader title={ws.name} desc={full.data?.description || 'Kelola anggota dan pengaturan workspace'}
        actions={isAdmin ? <><Button variant="secondary" onClick={() => setEditing(true)}>Pengaturan</Button><Button onClick={() => setInviting(true)}>Undang anggota</Button></> : undefined} />
      <Card className="mb-6">
        <div className="border-b border-line px-4 py-3 font-semibold">Anggota ({data.members.length})</div>
        <ul>
          {data.members.map((m: any) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <Avatar name={m.user.name} size={36} />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{m.user.name}{m.user.id === me.id && ' (Anda)'}</p><p className="truncate text-xs text-muted">{m.user.email}</p></div>
              {isAdmin && m.role !== 'OWNER' && !(ws.myRole === 'ADMIN' && m.role === 'ADMIN') ? (
                <Select aria-label={`Peran ${m.user.name}`} className="!w-44" value={m.role} onChange={(e) => setRole.mutate({ id: m.id, role: e.target.value })}>
                  {ws.myRole === 'OWNER' && <option value="ADMIN">Admin</option>}
                  <option value="PROJECT_MANAGER">Project Manager</option><option value="MEMBER">Member</option>
                  {ws.myRole === 'OWNER' && <option value="OWNER">Jadikan Owner (transfer)</option>}
                </Select>
              ) : <Badge cls="bg-indigo-50 text-indigo-700">{ROLE_LABEL[m.role]}</Badge>}
              {m.role !== 'OWNER' && (isAdmin && !(ws.myRole === 'ADMIN' && m.role === 'ADMIN') || m.user.id === me.id) && (
                <button aria-label={`Keluarkan ${m.user.name}`} className="rounded p-2 text-muted hover:bg-red-50 hover:text-danger" onClick={() => setRemoving(m)}><Trash2 className="size-4" /></button>
              )}
            </li>
          ))}
        </ul>
      </Card>
      {isAdmin && data.invitations.length > 0 && (
        <Card className="mb-6">
          <div className="border-b border-line px-4 py-3 font-semibold">Undangan tertunda</div>
          {data.invitations.map((i: any) => (
            <div key={i.id} className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm last:border-0">
              <span>{i.email} · {ROLE_LABEL[i.role]}</span><Badge cls="bg-amber-100 text-amber-800">Pending · berlaku s/d {ago(i.expiresAt) && new Date(i.expiresAt).toLocaleDateString('id-ID')}</Badge>
            </div>
          ))}
        </Card>
      )}
      {ws.myRole === 'OWNER' && <Button variant="destructive" onClick={() => setDeleting(true)}>Hapus workspace</Button>}
      {inviting && <InviteModal wsId={ws.id} isOwner={ws.myRole === 'OWNER'} onClose={() => { setInviting(false); refresh(); }} />}
      {editing && <EditModal ws={full.data ?? ws} onClose={() => { setEditing(false); qc.invalidateQueries({ queryKey: ['workspace', ws.id] }); qc.invalidateQueries({ queryKey: ['workspaces'] }); }} />}
      {removing && <Confirm title="Keluarkan anggota" text={`Keluarkan ${removing.user.name} dari workspace? Mereka kehilangan akses ke semua proyek.`} loading={remove.isPending} onCancel={() => setRemoving(null)} onConfirm={() => remove.mutate(removing.id)} />}
      {deleting && <Confirm title="Hapus workspace" text="Seluruh proyek, tugas, dan komentar di workspace ini akan dihapus permanen." loading={delWs.isPending} onCancel={() => setDeleting(false)} onConfirm={() => delWs.mutate()} />}
    </>
  );
}

function InviteModal({ wsId, isOwner, onClose }: { wsId: string; isOwner: boolean; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('MEMBER');
  const [err, setErr] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const full = link ? window.location.origin + link : '';
  return (
    <Modal title="Undang anggota" onClose={onClose}>
      {link ? (
        <div className="space-y-3 text-sm">
          <p>Undangan dibuat. Pengiriman email belum aktif di prototype, bagikan tautan ini ke penerima:</p>
          <div className="flex gap-2"><Input readOnly value={full} /><Button variant="secondary" aria-label="Salin" onClick={() => { navigator.clipboard.writeText(full); toast.success('Tautan disalin'); }}><Copy className="size-4" /></Button></div>
          <div className="flex justify-end"><Button onClick={onClose}>Selesai</Button></div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr('');
          try { const r = await api('POST', `/workspaces/${wsId}/invitations`, { email, role }); setLink(r.inviteLink); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
        }}>
          <Field label="Email" error={err}><Input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teman@email.com" /></Field>
          <Field label="Peran"><Select value={role} onChange={(e) => setRole(e.target.value)}>{isOwner && <option value="ADMIN">Admin</option>}<option value="PROJECT_MANAGER">Project Manager</option><option value="MEMBER">Member</option></Select></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy}>Buat undangan</Button></div>
        </form>
      )}
    </Modal>
  );
}

function EditModal({ ws, onClose }: { ws: any; onClose: () => void }) {
  const [name, setName] = useState(ws.name);
  const [description, setDescription] = useState(ws.description ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Pengaturan workspace" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try { await api('PATCH', `/workspaces/${ws.id}`, { name, description }); toast.success('Disimpan'); onClose(); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
      }}>
        <Field label="Nama" error={err}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Deskripsi"><Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy}>Simpan</Button></div>
      </form>
    </Modal>
  );
}
