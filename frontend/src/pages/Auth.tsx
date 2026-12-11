import { FormEvent, ReactNode, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, toast, useAuth } from '../lib';
import { Button, Field, Input } from '../components/ui';

function Shell({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-primary text-xl font-bold text-white">T</span>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted">{sub}</p>
        </div>
        <div className="rounded-card border border-line bg-white p-6 shadow-sm">{children}</div>
      </div>
    </div>
  );
}

function useForm<T extends Record<string, string>>(initial: T, submit: (v: T) => Promise<void>) {
  const [v, setV] = useState(initial);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [general, setGeneral] = useState('');
  return {
    v, errs, busy, general,
    bind: (k: keyof T & string) => ({ value: v[k], invalid: !!errs[k], onChange: (e: any) => setV({ ...v, [k]: e.target.value }) }),
    onSubmit: async (e: FormEvent) => {
      e.preventDefault(); setBusy(true); setErrs({}); setGeneral('');
      try { await submit(v); } catch (x) {
        if (x instanceof ApiError) { setErrs(x.fieldErrors()); if (!x.errors?.length) setGeneral(x.message); } else setGeneral('Terjadi kesalahan');
      } finally { setBusy(false); }
    },
  };
}

const useAfterAuth = () => {
  const setAuth = useAuth((s) => s.setAuth);
  const nav = useNavigate();
  const loc = useLocation();
  return (d: any) => { setAuth(d.token, d.user); nav((loc.state as any)?.from || '/', { replace: true }); };
};

export function LoginPage() {
  const after = useAfterAuth();
  const f = useForm({ email: '', password: '' }, async (v) => after(await api('POST', '/auth/login', v)));
  if (useAuth((s) => s.token)) return <Navigate to="/" replace />;
  return (
    <Shell title="Masuk ke TeamFlow" sub="Kelola proyek dan tugas tim Anda">
      <form onSubmit={f.onSubmit} className="space-y-4" noValidate>
        {f.general && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{f.general}</p>}
        <Field label="Email" error={f.errs.email}><Input type="email" autoComplete="email" placeholder="nama@email.com" {...f.bind('email')} /></Field>
        <Field label="Kata sandi" error={f.errs.password}><Input type="password" autoComplete="current-password" placeholder="Kata sandi Anda" {...f.bind('password')} /></Field>
        <Button className="w-full" loading={f.busy}>Masuk</Button>
        <div className="flex justify-between text-sm"><Link className="text-primary" to="/forgot-password">Lupa kata sandi?</Link><Link className="text-primary" to="/register">Daftar</Link></div>
      </form>
    </Shell>
  );
}

export function RegisterPage() {
  const after = useAfterAuth();
  const f = useForm({ name: '', email: '', password: '', confirm: '' }, async (v) => {
    if (v.password !== v.confirm) throw new ApiError(400, 'Validasi gagal', [{ field: 'confirm', message: 'Konfirmasi kata sandi tidak cocok' }]);
    after(await api('POST', '/auth/register', { name: v.name, email: v.email, password: v.password }));
  });
  return (
    <Shell title="Buat akun" sub="Gratis dan hanya butuh satu menit">
      <form onSubmit={f.onSubmit} className="space-y-4" noValidate>
        {f.general && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{f.general}</p>}
        <Field label="Nama" error={f.errs.name}><Input autoComplete="name" placeholder="Nama lengkap" {...f.bind('name')} /></Field>
        <Field label="Email" error={f.errs.email}><Input type="email" autoComplete="email" placeholder="nama@email.com" {...f.bind('email')} /></Field>
        <Field label="Kata sandi" error={f.errs.password} hint="Minimal 8 karakter"><Input type="password" autoComplete="new-password" {...f.bind('password')} /></Field>
        <Field label="Konfirmasi kata sandi" error={f.errs.confirm}><Input type="password" autoComplete="new-password" {...f.bind('confirm')} /></Field>
        <Button className="w-full" loading={f.busy}>Daftar</Button>
        <p className="text-center text-sm text-muted">Sudah punya akun? <Link className="text-primary" to="/login">Masuk</Link></p>
      </form>
    </Shell>
  );
}

export function ForgotPage() {
  const [token, setToken] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const f = useForm({ email: '' }, async (v) => {
    const d = await api('POST', '/auth/forgot-password', v);
    setSent(true); setToken(d?.resetToken ?? null);
  });
  return (
    <Shell title="Lupa kata sandi" sub="Kami akan membantu mengatur ulang">
      {sent ? (
        <div className="space-y-3 text-sm">
          <p>Jika email terdaftar, instruksi reset telah dikirim.</p>
          {token && <p className="rounded-lg bg-amber-50 p-3 text-amber-800">Mode prototype (email belum aktif): <Link className="font-medium underline" to={`/reset-password?token=${token}`}>klik di sini untuk reset</Link></p>}
          <Link className="text-primary" to="/login">Kembali ke login</Link>
        </div>
      ) : (
        <form onSubmit={f.onSubmit} className="space-y-4" noValidate>
          <Field label="Email" error={f.errs.email}><Input type="email" placeholder="nama@email.com" {...f.bind('email')} /></Field>
          <Button className="w-full" loading={f.busy}>Kirim instruksi</Button>
          <Link className="block text-center text-sm text-primary" to="/login">Kembali ke login</Link>
        </form>
      )}
    </Shell>
  );
}

export function ResetPage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const f = useForm({ newPassword: '' }, async (v) => {
    await api('POST', '/auth/reset-password', { token: sp.get('token') ?? '', newPassword: v.newPassword });
    toast.success('Kata sandi diperbarui, silakan login'); nav('/login');
  });
  return (
    <Shell title="Atur ulang kata sandi" sub="Masukkan kata sandi baru Anda">
      <form onSubmit={f.onSubmit} className="space-y-4" noValidate>
        {f.general && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{f.general}</p>}
        <Field label="Kata sandi baru" error={f.errs.newPassword} hint="Minimal 8 karakter"><Input type="password" {...f.bind('newPassword')} /></Field>
        <Button className="w-full" loading={f.busy}>Simpan</Button>
      </form>
    </Shell>
  );
}
