import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errMsg, ROLE_LABEL, toast, useAuth } from '../lib';
import { Button, ErrorBox, Spinner } from '../components/ui';
import { useWs } from '../components/Layout';

export default function InvitePage() {
  const { token } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const auth = useAuth((s) => s.token);
  const [busy, setBusy] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['invite', token], queryFn: () => api('GET', `/invitations/${token}`) });
  const accept = async () => {
    setBusy(true);
    try {
      const r = await api('POST', `/invitations/${token}/accept`);
      await qc.invalidateQueries({ queryKey: ['workspaces'] });
      useWs.getState().set(r.workspaceId);
      toast.success('Berhasil bergabung ke workspace'); nav('/');
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-card border border-line bg-white p-6 text-center shadow-sm">
        {isLoading ? <Spinner /> : error ? <ErrorBox message="Undangan tidak ditemukan" /> : (
          <>
            <h1 className="text-xl font-bold">Undangan workspace</h1>
            <p className="mt-2 text-sm text-muted">Anda diundang ke <b>{data.workspaceName}</b> sebagai {ROLE_LABEL[data.role]} (untuk {data.email}).</p>
            {data.status !== 'PENDING' ? <p className="mt-4 text-sm text-danger">Undangan ini sudah tidak berlaku ({data.status}).</p>
              : auth ? <Button className="mt-5 w-full" loading={busy} onClick={accept}>Terima undangan</Button>
              : <div className="mt-5 space-y-2"><Link to="/login" state={{ from: `/invite/${token}` }}><Button className="w-full">Masuk untuk menerima</Button></Link><Link to="/register" state={{ from: `/invite/${token}` }}><Button variant="secondary" className="w-full">Daftar akun baru</Button></Link></div>}
          </>
        )}
      </div>
    </div>
  );
}
