import { DatePicker } from '../components/DatePicker';
import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errMsg, fmtDate, PROJECT_STATUS, toast } from '../lib';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui';

export function ProjectForm({ wsId, project, onClose, onSaved }: { wsId?: string; project?: any; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({
    name: project?.name ?? '', description: project?.description ?? '',
    startDate: project?.startDate?.slice(0, 10) ?? '', dueDate: project?.dueDate?.slice(0, 10) ?? '', status: project?.status ?? 'ACTIVE',
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal wide title={project ? 'Ubah proyek' : 'Buat proyek'} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErrs({});
        try {
          project ? await api('PATCH', `/projects/${project.id}`, v) : await api('POST', `/workspaces/${wsId}/projects`, v);
          toast.success(project ? 'Proyek diperbarui' : 'Proyek dibuat'); onSaved(); onClose();
        } catch (x: any) { setErrs(x.fieldErrors?.() ?? {}); if (!x.errors?.length) toast.error(errMsg(x)); } finally { setBusy(false); }
      }}>
        <Field label="Nama proyek" error={errs.name}><Input autoFocus value={v.name} onChange={set('name')} placeholder="mis. Redesain Website" /></Field>
        <Field label="Deskripsi"><Textarea rows={3} value={v.description} onChange={set('description')} placeholder="Tujuan singkat proyek" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tanggal mulai" error={errs.startDate}><DatePicker value={v.startDate} onChange={(x) => setV({ ...v, startDate: x })} /></Field>
          <Field label="Tenggat" error={errs.dueDate}><DatePicker value={v.dueDate} onChange={(x) => setV({ ...v, dueDate: x })} /></Field>
        </div>
        {project && <Field label="Status"><Select value={v.status} onChange={set('status')}>{Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy}>Simpan</Button></div>
      </form>
    </Modal>
  );
}

export default function ProjectsPage() {
  const { ws } = useOutletContext<{ ws: { id: string; myRole: string } }>();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const canCreate = ws.myRole !== 'MEMBER';
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['projects', ws.id, q, status],
    queryFn: () => api<any[]>('GET', `/workspaces/${ws.id}/projects?q=${encodeURIComponent(q)}${status ? `&status=${status}` : ''}`),
  });
  return (
    <>
      <PageHeader title="Proyek" desc="Semua proyek yang dapat Anda akses" actions={canCreate ? <Button onClick={() => setCreating(true)}>Buat proyek</Button> : undefined} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input aria-label="Cari proyek" className="!w-64" placeholder="Cari proyek…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Filter status" className="!w-44" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Semua status</option>{Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      </div>
      {isLoading ? <Spinner /> : error ? <ErrorBox message="Gagal memuat proyek" onRetry={refetch} /> : !data?.length ? (
        <Card><Empty title="Belum ada proyek" text={canCreate ? 'Buat proyek pertama untuk mulai menambahkan tugas.' : 'Anda belum ditambahkan ke proyek mana pun. Minta Project Manager menambahkan Anda.'} action={canCreate ? <Button onClick={() => setCreating(true)}>Buat proyek</Button> : undefined} /></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => {
            const pct = p.taskCount ? Math.round((p.doneCount / p.taskCount) * 100) : 0;
            return (
              <Link key={p.id} to={`/projects/${p.id}`} className="rounded-card border border-line bg-white p-4 transition hover:border-primary hover:shadow-sm">
                <div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{p.name}</h3><Badge cls={p.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}>{PROJECT_STATUS[p.status]}</Badge></div>
                <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted">{p.description || 'Tanpa deskripsi'}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
                <p className="mt-2 flex justify-between text-xs text-muted"><span>{p.doneCount}/{p.taskCount} tugas · {pct}%</span><span>Tenggat {fmtDate(p.dueDate)}</span></p>
              </Link>
            );
          })}
        </div>
      )}
      {creating && <ProjectForm wsId={ws.id} onClose={() => setCreating(false)} onSaved={() => qc.invalidateQueries({ queryKey: ['projects'] })} />}
    </>
  );
}

