import { DatePicker } from '../components/DatePicker';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import clsx from 'clsx';
import { MessageSquare, Plus, Trash2, X } from 'lucide-react';
import { ACTION_TEXT, ago, api, errMsg, fmtDate, PRIORITY_META, PROJECT_STATUS, STATUS_META, STATUSES, toast, toInput, useAuth } from '../lib';
import { watchProject } from '../socket';
import { Avatar, Badge, Button, Confirm, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { ProjectForm } from './Projects';

type Task = { id: string; title: string; description?: string; status: string; priority: string; dueDate?: string | null; startDate?: string | null; assignees: { id: string; name: string }[]; commentCount: number };

function Card({ t, onOpen, overlay }: { t: Task; onOpen: () => void; overlay?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.id });
  const overdue = t.dueDate && t.status !== 'DONE' && new Date(t.dueDate) < new Date();
  return (
    <div
      ref={setNodeRef} {...listeners} {...attributes} onClick={onOpen}
      className={clsx('cursor-grab touch-manipulation rounded-xl border border-line bg-white p-3 shadow-sm hover:border-primary', isDragging && !overlay && 'opacity-40', overlay && 'rotate-2 shadow-lg')}
    >
      <p className="text-sm font-medium">{t.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge cls={PRIORITY_META[t.priority].cls}>{PRIORITY_META[t.priority].label}</Badge>
        {t.dueDate && <Badge cls={overdue ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}>{overdue ? 'Terlambat · ' : ''}{fmtDate(t.dueDate)}</Badge>}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <div className="flex -space-x-1.5">{t.assignees.map((a) => <Avatar key={a.id} name={a.name} size={22} />)}</div>
        {t.commentCount > 0 && <span className="flex items-center gap-1 text-xs text-muted"><MessageSquare className="size-3.5" />{t.commentCount}</span>}
      </div>
    </div>
  );
}

function Column({ status, tasks, onOpen, onAdd, canAdd }: { status: string; tasks: Task[]; onOpen: (id: string) => void; onAdd: () => void; canAdd: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} aria-label={STATUS_META[status].label} className={clsx('flex w-72 shrink-0 flex-col rounded-2xl bg-slate-100/70 p-2.5 sm:w-80', isOver && 'ring-2 ring-primary/40')}>
      <header className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-2"><Badge cls={STATUS_META[status].cls}>{STATUS_META[status].label}</Badge><span className="text-xs text-muted">{tasks.length}</span></div>
        {canAdd && <button aria-label={`Tambah tugas di ${STATUS_META[status].label}`} onClick={onAdd} className="rounded p-1.5 text-muted hover:bg-white"><Plus className="size-4" /></button>}
      </header>
      <div className="flex min-h-24 flex-1 flex-col gap-2">
        {tasks.map((t) => <Card key={t.id} t={t} onOpen={() => onOpen(t.id)} />)}
        {!tasks.length && <p className="px-2 py-6 text-center text-xs text-muted">Belum ada tugas</p>}
      </div>
    </section>
  );
}

export default function ProjectDetail() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [priority, setPriority] = useState('');
  const [assignee, setAssignee] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [addMember, setAddMember] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const openTask = sp.get('task');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }));

  const project = useQuery({ queryKey: ['project', id], queryFn: () => api('GET', `/projects/${id}`) });
  const members = useQuery({ queryKey: ['pmembers', id], queryFn: () => api<any[]>('GET', `/projects/${id}/members`) });
  const tasksKey = ['tasks', id, q, priority, assignee];
  const tasks = useQuery({
    queryKey: tasksKey,
    queryFn: () => api<Task[]>('GET', `/projects/${id}/tasks?q=${encodeURIComponent(q)}${priority ? `&priority=${priority}` : ''}${assignee ? `&assigneeId=${assignee}` : ''}`),
  });

  useEffect(() => {
    const inv = () => { qc.invalidateQueries({ queryKey: ['tasks', id] }); qc.invalidateQueries({ queryKey: ['task'] }); qc.invalidateQueries({ queryKey: ['project', id] }); };
    return watchProject(id!, { 'task:created': inv, 'task:updated': inv, 'task:deleted': inv, 'task:status_changed': inv, 'task:assigned': inv, 'comment:created': inv, 'project:updated': inv }, inv);
  }, [id, qc]);

  const move = useMutation({
    mutationFn: (v: { id: string; status: string }) => api('PATCH', `/tasks/${v.id}`, { status: v.status }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ['tasks', id] });
      const prev = qc.getQueryData<Task[]>(tasksKey);
      qc.setQueryData<Task[]>(tasksKey, (old) => old?.map((t) => (t.id === v.id ? { ...t, status: v.status } : t)));
      return { prev };
    },
    onError: (e, _v, ctx) => { qc.setQueryData(tasksKey, ctx?.prev); toast.error(`Gagal memindahkan tugas: ${errMsg(e)}`); },
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks', id] }),
  });

  if (project.isLoading) return <Spinner />;
  if (project.error || !project.data) return <ErrorBox message={errMsg(project.error) || 'Proyek tidak ditemukan'} onRetry={() => nav('/projects')} />;
  const p = project.data;
  const list = tasks.data ?? [];
  const dragged = list.find((t) => t.id === dragId);
  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null);
    const t = list.find((x) => x.id === e.active.id);
    if (t && e.over && e.over.id !== t.status) move.mutate({ id: t.id, status: String(e.over.id) });
  };
  const pct = p.taskCount ? Math.round((p.doneCount / p.taskCount) * 100) : 0;

  return (
    <>
      <PageHeader
        title={p.name}
        desc={p.description || undefined}
        actions={<>
          {p.canManage && <Button variant="secondary" onClick={() => setEditing(true)}>Ubah</Button>}
          {p.canManage && <Button variant="ghost" aria-label="Hapus proyek" onClick={() => setDeleting(true)}><Trash2 className="size-4" /></Button>}
          <Button onClick={() => setAdding('TODO')}><Plus className="size-4" />Tugas</Button>
        </>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted">
        <Badge cls="bg-indigo-50 text-indigo-700">{PROJECT_STATUS[p.status]}</Badge>
        <span>{fmtDate(p.startDate)} → {fmtDate(p.dueDate)}</span>
        <span>{p.doneCount}/{p.taskCount} selesai ({pct}%)</span>
        <div className="flex items-center gap-1">{members.data?.map((m) => <Avatar key={m.id} name={m.user.name} size={24} />)}
          {p.canManage && <button aria-label="Tambah anggota proyek" onClick={() => setAddMember(true)} className="ml-1 rounded-full border border-dashed border-slate-300 p-1 hover:bg-slate-100"><Plus className="size-3.5" /></button>}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input aria-label="Cari tugas" className="!w-56" placeholder="Cari tugas…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Filter prioritas" className="!w-40" value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">Semua prioritas</option>{Object.entries(PRIORITY_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <Select aria-label="Filter penanggung jawab" className="!w-60" value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">Semua penanggung jawab</option><option value="me">Tugas saya</option>{members.data?.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}</Select>
      </div>
      {tasks.isLoading ? <Spinner /> : tasks.error ? <ErrorBox message="Gagal memuat tugas" onRetry={() => tasks.refetch()} /> : (
        <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setDragId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)}>
          <div className="flex gap-3 overflow-x-auto pb-4">
            {STATUSES.map((s) => <Column key={s} status={s} tasks={list.filter((t) => t.status === s)} onOpen={(tid) => setSp({ task: tid })} onAdd={() => setAdding(s)} canAdd />)}
          </div>
          <DragOverlay>{dragged && <Card t={dragged} onOpen={() => {}} overlay />}</DragOverlay>
        </DndContext>
      )}
      {adding && <NewTask projectId={id!} status={adding} members={members.data ?? []} canAssign={p.canManage || p.myRole === 'PROJECT_MANAGER'} onClose={() => setAdding(null)} onSaved={() => qc.invalidateQueries({ queryKey: ['tasks', id] })} />}
      {openTask && <TaskDrawer taskId={openTask} members={members.data ?? []} onClose={() => setSp({})} onChanged={() => { qc.invalidateQueries({ queryKey: ['tasks', id] }); qc.invalidateQueries({ queryKey: ['project', id] }); }} />}
      {editing && <ProjectForm project={p} onClose={() => setEditing(false)} onSaved={() => qc.invalidateQueries({ queryKey: ['project', id] })} />}
      {deleting && <Confirm title="Hapus proyek" text="Semua tugas dan komentar di proyek ini akan dihapus permanen." onCancel={() => setDeleting(false)} onConfirm={async () => { try { await api('DELETE', `/projects/${id}`); toast.success('Proyek dihapus'); qc.invalidateQueries({ queryKey: ['projects'] }); nav('/projects'); } catch (e) { toast.error(errMsg(e)); } }} />}
      {addMember && <AddMember projectId={id!} existing={members.data ?? []} onClose={() => setAddMember(false)} onSaved={() => qc.invalidateQueries({ queryKey: ['pmembers', id] })} />}
    </>
  );
}

function NewTask({ projectId, status, members, canAssign, onClose, onSaved }: { projectId: string; status: string; members: any[]; canAssign: boolean; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ title: '', description: '', priority: 'MEDIUM', status, dueDate: '', assigneeId: '' });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal wide title="Tugas baru" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErrs({});
        try {
          await api('POST', `/projects/${projectId}/tasks`, { title: v.title, description: v.description, priority: v.priority, status: v.status, dueDate: v.dueDate, assigneeIds: v.assigneeId ? [v.assigneeId] : [] });
          toast.success('Tugas dibuat'); onSaved(); onClose();
        } catch (x: any) { setErrs(x.fieldErrors?.() ?? {}); if (!x.errors?.length) toast.error(errMsg(x)); } finally { setBusy(false); }
      }}>
        <Field label="Judul" error={errs.title}><Input autoFocus value={v.title} onChange={set('title')} placeholder="Apa yang perlu dikerjakan?" /></Field>
        <Field label="Deskripsi"><Textarea rows={3} value={v.description} onChange={set('description')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status"><Select value={v.status} onChange={set('status')}>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}</Select></Field>
          <Field label="Prioritas"><Select value={v.priority} onChange={set('priority')}>{Object.entries(PRIORITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</Select></Field>
          <Field label="Tenggat" error={errs.dueDate}><DatePicker value={v.dueDate} onChange={(x) => setV({ ...v, dueDate: x })} /></Field>
          <Field label="Penanggung jawab" error={errs.assigneeIds}><Select value={v.assigneeId} onChange={set('assigneeId')}><option value="">Belum ditugaskan</option>{members.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}</Select></Field>
        </div>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy}>Buat tugas</Button></div>
      </form>
    </Modal>
  );
}

function AddMember({ projectId, existing, onClose, onSaved }: { projectId: string; existing: any[]; onClose: () => void; onSaved: () => void }) {
  const { data: wsl } = useQuery({ queryKey: ['workspaces'], queryFn: () => api<any[]>('GET', '/workspaces') });
  const wsId = localStorage.getItem('tf_ws') ?? wsl?.[0]?.id;
  const { data } = useQuery({ queryKey: ['members', wsId], enabled: !!wsId, queryFn: () => api('GET', `/workspaces/${wsId}/members`) });
  const have = new Set(existing.map((m) => m.userId));
  const candidates = (data?.members ?? []).filter((m: any) => !have.has(m.userId));
  const add = async (userId: string) => { try { await api('POST', `/projects/${projectId}/members`, { userId }); toast.success('Anggota ditambahkan'); onSaved(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <Modal title="Tambah anggota proyek" onClose={onClose}>
      {!candidates.length ? <p className="text-sm text-muted">Semua anggota workspace sudah ada di proyek ini.</p> : candidates.map((m: any) => (
        <div key={m.id} className="flex items-center justify-between py-2"><span className="flex items-center gap-2 text-sm"><Avatar name={m.user.name} />{m.user.name}</span><Button size="sm" variant="secondary" onClick={() => add(m.userId)}>Tambah</Button></div>
      ))}
    </Modal>
  );
}

function TaskDrawer({ taskId, members, onClose, onChanged }: { taskId: string; members: any[]; onClose: () => void; onChanged: () => void }) {
  const me = useAuth((s) => s.user)!;
  const qc = useQueryClient();
  const [comment, setComment] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const task = useQuery({ queryKey: ['task', taskId], queryFn: () => api('GET', `/tasks/${taskId}`) });
  const comments = useQuery({ queryKey: ['comments', taskId], queryFn: () => api<any[]>('GET', `/tasks/${taskId}/comments`) });
  useEffect(() => { qc.invalidateQueries({ queryKey: ['comments', taskId] }); }, [task.dataUpdatedAt, taskId, qc]);
  const t = task.data;
  const patch = async (body: object, assignees?: string[]) => {
    try {
      await api('PATCH', `/tasks/${taskId}`, assignees ? { assigneeIds: assignees } : body);
      qc.invalidateQueries({ queryKey: ['task', taskId] }); onChanged();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const send = async () => {
    if (!comment.trim()) return;
    try { await api('POST', `/tasks/${taskId}/comments`, { body: comment }); setComment(''); qc.invalidateQueries({ queryKey: ['comments', taskId] }); qc.invalidateQueries({ queryKey: ['task', taskId] }); onChanged(); } catch (e) { toast.error(errMsg(e)); }
  };
  const delComment = async (cid: string) => { try { await api('DELETE', `/comments/${cid}`); qc.invalidateQueries({ queryKey: ['comments', taskId] }); onChanged(); } catch (e) { toast.error(errMsg(e)); } };
  const assigneeIds: string[] = t?.assignees.map((a: any) => a.id) ?? [];
  const canAssign = t?.canEdit && t?.canAssign !== false;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onMouseDown={onClose}>
      <aside role="dialog" aria-label="Detail tugas" onMouseDown={(e) => e.stopPropagation()} className="slide-in flex h-full w-full max-w-lg flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-semibold">Detail tugas</h2>
          <button aria-label="Tutup" onClick={onClose} className="rounded p-1.5 hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        {task.isLoading ? <Spinner /> : task.error || !t ? <div className="p-5"><ErrorBox message={errMsg(task.error)} /></div> : (
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            <TitleEdit key={t.id + t.title} value={t.title} disabled={!t.canEdit} onSave={(title) => patch({ title })} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Status"><Select disabled={!t.canEdit} value={t.status} onChange={(e) => patch({ status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}</Select></Field>
              <Field label="Prioritas"><Select disabled={!t.canEdit} value={t.priority} onChange={(e) => patch({ priority: e.target.value })}>{Object.entries(PRIORITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</Select></Field>
              <Field label="Tanggal mulai"><DatePicker disabled={!t.canEdit} value={toInput(t.startDate)} onChange={(x) => patch({ startDate: x })} /></Field>
              <Field label="Tenggat"><DatePicker disabled={!t.canEdit} value={toInput(t.dueDate)} onChange={(x) => patch({ dueDate: x })} /></Field>
            </div>
            <Field label="Deskripsi"><Textarea rows={4} disabled={!t.canEdit} defaultValue={t.description ?? ''} placeholder="Tambahkan deskripsi…" onBlur={(e) => e.target.value !== (t.description ?? '') && patch({ description: e.target.value })} /></Field>
            <div>
              <p className="mb-1.5 text-sm font-medium">Penanggung jawab</p>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const on = assigneeIds.includes(m.userId);
                  return (
                    <button key={m.userId} disabled={!canAssign} aria-pressed={on}
                      onClick={() => patch({}, on ? assigneeIds.filter((x) => x !== m.userId) : [...assigneeIds, m.userId])}
                      className={clsx('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs disabled:cursor-not-allowed', on ? 'border-primary bg-indigo-50 text-indigo-700' : 'border-line text-muted hover:bg-slate-50')}>
                      <Avatar name={m.user.name} size={18} />{m.user.name}{on && ' ✓'}
                    </button>
                  );
                })}
              </div>
              {!canAssign && <p className="mt-1 text-xs text-muted">Hanya pengelola proyek yang dapat mengubah penanggung jawab.</p>}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Komentar ({comments.data?.length ?? 0})</h3>
              <div className="space-y-3">
                {comments.data?.map((c) => (
                  <div key={c.id} className="flex gap-2">
                    <Avatar name={c.user.name} />
                    <div className="min-w-0 flex-1 rounded-lg bg-slate-50 p-2.5">
                      <p className="text-xs"><b>{c.user.name}</b> <span className="text-muted">· {ago(c.createdAt)}</span></p>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{c.body}</p>
                    </div>
                    {(c.userId === me.id || t.canDelete) && <button aria-label="Hapus komentar" onClick={() => delComment(c.id)} className="self-start rounded p-1 text-muted hover:text-danger"><Trash2 className="size-3.5" /></button>}
                  </div>
                ))}
                {!comments.data?.length && <p className="text-sm text-muted">Belum ada komentar.</p>}
              </div>
              <div className="mt-3 flex gap-2">
                <Textarea aria-label="Tulis komentar" rows={2} placeholder="Tulis komentar…" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }} />
                <Button onClick={send} disabled={!comment.trim()}>Kirim</Button>
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Riwayat</h3>
              {t.activities.map((a: any) => <p key={a.id} className="py-1 text-xs text-muted"><b className="text-ink">{a.actorName}</b> {ACTION_TEXT[a.action] ?? a.action}{a.metadata?.to ? ` → ${STATUS_META[a.metadata.to]?.label}` : ''} · {ago(a.createdAt)}</p>)}
            </div>
            {t.canDelete && <Button variant="destructive" onClick={() => setConfirmDel(true)}>Hapus tugas</Button>}
          </div>
        )}
        {confirmDel && <Confirm title="Hapus tugas" text="Tugas dan komentarnya akan dihapus permanen." onCancel={() => setConfirmDel(false)} onConfirm={async () => { try { await api('DELETE', `/tasks/${taskId}`); toast.success('Tugas dihapus'); onChanged(); onClose(); } catch (e) { toast.error(errMsg(e)); } }} />}
      </aside>
    </div>
  );
}

function TitleEdit({ value, disabled, onSave }: { value: string; disabled: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <Input aria-label="Judul tugas" disabled={disabled} className="!border-transparent !px-0 !text-xl !font-semibold hover:!border-line" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && v !== value && onSave(v)} />;
}


