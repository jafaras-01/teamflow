import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, errMsg, toast, useAuth } from '../lib';
import { Button, Card, Field, Input, PageHeader } from '../components/ui';

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState(user!.name);
  const [nameErr, setNameErr] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwErrs, setPwErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault(); setNameErr('');
    try { setUser(await api('PATCH', '/auth/me', { name })); toast.success('Profil diperbarui'); } catch (x) { setNameErr(errMsg(x)); }
  };
  const savePw = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setPwErrs({});
    try { await api('POST', '/auth/change-password', pw); toast.success('Kata sandi diperbarui'); setPw({ currentPassword: '', newPassword: '' }); }
    catch (x) { if (x instanceof ApiError) setPwErrs(x.fieldErrors()); toast.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Profil" desc="Kelola informasi akun Anda" />
      <div className="grid max-w-3xl gap-4">
        <Card className="p-5">
          <form onSubmit={saveProfile} className="space-y-4">
            <Field label="Nama tampilan" error={nameErr}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Email" hint="Email tidak dapat diubah"><Input value={user!.email} disabled /></Field>
            <Button>Simpan profil</Button>
          </form>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Keamanan</h2>
          <form onSubmit={savePw} className="space-y-4">
            <Field label="Kata sandi saat ini" error={pwErrs.currentPassword}><Input type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
            <Field label="Kata sandi baru" error={pwErrs.newPassword} hint="Minimal 8 karakter"><Input type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
            <Button loading={busy}>Ubah kata sandi</Button>
          </form>
        </Card>
        <div><Button variant="secondary" onClick={async () => { await api('POST', '/auth/logout').catch(() => {}); logout(); nav('/login'); }}>Keluar</Button></div>
      </div>
    </>
  );
}
