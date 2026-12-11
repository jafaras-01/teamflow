import { Link, useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ACTION_TEXT, ago, fmtDate, PRIORITY_META, STATUS_META, STATUSES } from '../lib';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner, Button } from '../components/ui';

export default function Dashboard() {
  const { ws } = useOutletContext<{ ws: { id: string; name: string } }>();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard', ws.id], queryFn: () => api('GET', `/dashboard?workspaceId=${ws.id}`) });
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorBox message="Gagal memuat dashboard" onRetry={refetch} />;
  const stats = [
    { label: 'Proyek aktif', value: data.activeProjects },
    { label: 'Total tugas', value: data.totalTasks },
    ...STATUSES.map((s) => ({ label: STATUS_META[s].label, value: data.tasksByStatus[s], cls: STATUS_META[s].cls })),
  ];
  const TaskRow = ({ t }: { t: any }) => (
    <Link to={`/projects/${t.project.id}?task=${t.id}`} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 hover:bg-slate-50">
      <div className="min-w-0"><p className="truncate text-sm font-medium">{t.title}</p><p className="text-xs text-muted">{t.project.name} · Tenggat {fmtDate(t.dueDate)}</p></div>
      <Badge cls={PRIORITY_META[t.priority].cls}>{PRIORITY_META[t.priority].label}</Badge>
    </Link>
  );
  return (
    <>
      <PageHeader title="Dashboard" desc={`Ringkasan ${ws.name}`} />
      {data.activeProjects === 0 && data.totalTasks === 0 ? (
        <Card><Empty title="Belum ada proyek" text="Buat proyek pertama Anda untuk mulai mengelola tugas." action={<Link to="/projects"><Button>Ke halaman proyek</Button></Link>} /></Card>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {stats.map((s) => (
              <Card key={s.label} className="p-4"><p className="text-sm text-muted">{s.label}</p><p className="mt-1 text-2xl font-bold">{s.value}</p></Card>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4"><h2 className="mb-2 font-semibold">Tugas saya</h2>{data.myTasks.length ? data.myTasks.map((t: any) => <TaskRow key={t.id} t={t} />) : <Empty title="Tidak ada tugas untuk Anda" />}</Card>
            <Card className="p-4"><h2 className="mb-2 font-semibold">Mendekati tenggat (7 hari)</h2>{data.dueSoon.length ? data.dueSoon.map((t: any) => <TaskRow key={t.id} t={t} />) : <Empty title="Tidak ada tenggat dekat" />}</Card>
            <Card className="p-4 lg:col-span-2">
              <h2 className="mb-2 font-semibold">Aktivitas terbaru</h2>
              {data.recentActivities.length ? data.recentActivities.map((a: any) => (
                <p key={a.id} className="border-b border-line py-2 text-sm last:border-0"><b>{a.actorName}</b> {ACTION_TEXT[a.action] ?? a.action}{a.metadata?.title || a.metadata?.name ? <> <span className="text-muted">"{a.metadata.title ?? a.metadata.name}"</span></> : null} <span className="text-xs text-muted">· {ago(a.createdAt)}</span></p>
              )) : <Empty title="Belum ada aktivitas" />}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
