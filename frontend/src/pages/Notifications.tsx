import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { api, ago, errMsg, toast } from '../lib';
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner } from '../components/ui';

export default function NotificationsPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: any[]; unread: number }>('GET', '/notifications') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const readAll = useMutation({ mutationFn: () => api('POST', '/notifications/read-all'), onSuccess: refresh, onError: (e) => toast.error(errMsg(e)) });
  const readOne = useMutation({ mutationFn: (id: string) => api('PATCH', `/notifications/${id}/read`), onSuccess: refresh });
  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorBox message="Gagal memuat notifikasi" onRetry={refetch} />;
  return (
    <>
      <PageHeader title="Notifikasi" desc={`${data.unread} belum dibaca`} actions={<Button variant="secondary" disabled={!data.unread} onClick={() => readAll.mutate()}>Tandai semua dibaca</Button>} />
      <Card>
        {!data.items.length ? <Empty title="Belum ada notifikasi" text="Anda akan diberi tahu saat ada penugasan, komentar, atau perubahan status." /> : data.items.map((n) => (
          <div key={n.id} className={clsx('flex items-start gap-3 border-b border-line px-4 py-3 last:border-0', !n.isRead && 'bg-indigo-50/50')}>
            <span className={clsx('mt-1.5 size-2 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-primary')} aria-label={n.isRead ? 'Sudah dibaca' : 'Belum dibaca'} />
            <button className="min-w-0 flex-1 text-left" onClick={() => { if (!n.isRead) readOne.mutate(n.id); if (n.link) nav(n.link); }}>
              <p className="text-sm">{n.message}</p><p className="text-xs text-muted">{ago(n.createdAt)}</p>
            </button>
            {!n.isRead && <Button variant="ghost" size="sm" onClick={() => readOne.mutate(n.id)}>Tandai dibaca</Button>}
          </div>
        ))}
      </Card>
    </>
  );
}
