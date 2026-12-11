import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { HttpError, JWT_SECRET, notify, ok, parse, prisma, requireAuth, signToken, userSelect, wrap } from '../lib.js';

export const auth = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'test' ? 10000 : 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Terlalu banyak percobaan, coba lagi nanti' },
});

const password = z.string().min(8, 'Kata sandi minimal 8 karakter').max(100);
const email = z.string().trim().toLowerCase().email('Email tidak valid');

auth.post(
  '/register',
  limiter,
  wrap(async (req, res) => {
    const d = parse(z.object({ name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(80), email, password }), req.body);
    if (await prisma.user.findUnique({ where: { email: d.email } }))
      throw new HttpError(409, 'Email sudah digunakan', [{ field: 'email', message: 'Email sudah digunakan' }]);
    const user = await prisma.user.create({
      data: { name: d.name, email: d.email, passwordHash: await bcrypt.hash(d.password, 10) },
      select: userSelect,
    });
    ok(res, { user, token: signToken(user.id) }, 'Registrasi berhasil', 201);
  }),
);

auth.post(
  '/login',
  limiter,
  wrap(async (req, res) => {
    const d = parse(z.object({ email, password: z.string().min(1, 'Kata sandi wajib diisi') }), req.body);
    const u = await prisma.user.findUnique({ where: { email: d.email } });
    if (!u || !(await bcrypt.compare(d.password, u.passwordHash))) throw new HttpError(401, 'Email atau kata sandi salah');
    const { passwordHash, createdAt, ...user } = u;
    ok(res, { user, token: signToken(u.id) }, 'Login berhasil');
  }),
);

// Token bersifat stateless; logout dilakukan klien dengan membuang token.
auth.post('/logout', (_req, res) => ok(res, null, 'Logout berhasil'));

auth.post(
  '/refresh',
  requireAuth,
  wrap(async (req, res) => ok(res, { token: signToken(req.userId) })),
);

auth.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => ok(res, await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, select: userSelect }))),
);

auth.patch(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const d = parse(
      z.object({
        name: z.string().trim().min(2).max(80).optional(),
        avatarUrl: z.string().url().max(500).nullable().optional(),
      }),
      req.body,
    );
    ok(res, await prisma.user.update({ where: { id: req.userId }, data: d, select: userSelect }), 'Profil diperbarui');
  }),
);

auth.post(
  '/change-password',
  requireAuth,
  limiter,
  wrap(async (req, res) => {
    const d = parse(z.object({ currentPassword: z.string().min(1), newPassword: password }), req.body);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
    if (!(await bcrypt.compare(d.currentPassword, u.passwordHash)))
      throw new HttpError(400, 'Kata sandi saat ini salah', [{ field: 'currentPassword', message: 'Kata sandi saat ini salah' }]);
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(d.newPassword, 10) } });
    ok(res, null, 'Kata sandi diperbarui');
  }),
);

// Reset kata sandi: email belum dikonfigurasi, sehingga token dikembalikan hanya di non-production.
auth.post(
  '/forgot-password',
  limiter,
  wrap(async (req, res) => {
    const d = parse(z.object({ email }), req.body);
    const u = await prisma.user.findUnique({ where: { email: d.email } });
    const msg = 'Jika email terdaftar, instruksi reset telah dikirim';
    if (!u) return ok(res, null, msg);
    const resetToken = jwt.sign({ sub: u.id, fp: u.passwordHash.slice(-10), purpose: 'reset' }, JWT_SECRET, { expiresIn: '30m' });
    ok(res, process.env.NODE_ENV === 'production' ? null : { resetToken }, msg);
  }),
);

auth.post(
  '/reset-password',
  limiter,
  wrap(async (req, res) => {
    const d = parse(z.object({ token: z.string().min(1), newPassword: password }), req.body);
    let p: { sub: string; fp: string; purpose: string };
    try {
      p = jwt.verify(d.token, JWT_SECRET) as typeof p;
    } catch {
      throw new HttpError(400, 'Token reset tidak valid atau kedaluwarsa');
    }
    const u = await prisma.user.findUnique({ where: { id: p.sub } });
    if (!u || p.purpose !== 'reset' || p.fp !== u.passwordHash.slice(-10)) throw new HttpError(400, 'Token reset tidak valid atau kedaluwarsa');
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(d.newPassword, 10) } });
    await notify([u.id], null, { type: 'SECURITY', message: 'Kata sandi Anda telah diatur ulang' });
    ok(res, null, 'Kata sandi berhasil diatur ulang');
  }),
);

