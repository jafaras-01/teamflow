import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { HttpError, currentUser, emitTo, logActivity, notify, ok, parse, prisma, requireAuth, requireWs, userSelect, wrap } from '../lib.js';

export const workspaces = Router();
workspaces.use(requireAuth);

const hash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const wsInput = z.object({ name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(80), description: z.string().max(500).optional().nullable() });

workspaces.get(
  '/workspaces',
  wrap(async (req, res) => {
    const ms = await prisma.workspaceMember.findMany({
      where: { userId: req.userId },
      include: { workspace: { include: { _count: { select: { members: true, projects: true } } } } },
      orderBy: { joinedAt: 'asc' },
    });
    ok(res, ms.map((m) => ({ ...m.workspace, myRole: m.role })));
  }),
);

workspaces.post(
  '/workspaces',
  wrap(async (req, res) => {
    const d = parse(wsInput, req.body);
    const ws = await prisma.workspace.create({
      data: { ...d, ownerId: req.userId, members: { create: { userId: req.userId, role: 'OWNER' } } },
    });
    await logActivity(ws.id, await currentUser(req.userId), 'WORKSPACE_CREATED', 'workspace', ws.id, { name: ws.name });
    ok(res, { ...ws, myRole: 'OWNER' }, 'Workspace dibuat', 201);
  }),
);

workspaces.get(
  '/workspaces/:id',
  wrap(async (req, res) => {
    const role = await requireWs(req.userId, req.params.id);
    const ws = await prisma.workspace.findUniqueOrThrow({ where: { id: req.params.id } });
    ok(res, { ...ws, myRole: role });
  }),
);

workspaces.patch(
  '/workspaces/:id',
  wrap(async (req, res) => {
    await requireWs(req.userId, req.params.id, ['OWNER', 'ADMIN']);
    const d = parse(wsInput.partial(), req.body);
    const ws = await prisma.workspace.update({ where: { id: req.params.id }, data: d });
    await logActivity(ws.id, await currentUser(req.userId), 'WORKSPACE_UPDATED', 'workspace', ws.id);
    ok(res, ws, 'Workspace diperbarui');
  }),
);

workspaces.delete(
  '/workspaces/:id',
  wrap(async (req, res) => {
    await requireWs(req.userId, req.params.id, ['OWNER']);
    await prisma.workspace.delete({ where: { id: req.params.id } }); // cascade ke proyek, tugas, dll.
    res.status(204).end();
  }),
);

workspaces.get(
  '/workspaces/:id/members',
  wrap(async (req, res) => {
    await requireWs(req.userId, req.params.id);
    const ms = await prisma.workspaceMember.findMany({
      where: { workspaceId: req.params.id },
      include: { user: { select: userSelect } },
      orderBy: { joinedAt: 'asc' },
    });
    const invitations = await prisma.invitation.findMany({
      where: { workspaceId: req.params.id, status: 'PENDING' },
      select: { id: true, email: true, role: true, status: true, expiresAt: true },
    });
    ok(res, { members: ms, invitations });
  }),
);

workspaces.post(
  '/workspaces/:id/invitations',
  wrap(async (req, res) => {
    const myRole = await requireWs(req.userId, req.params.id, ['OWNER', 'ADMIN']);
    const d = parse(
      z.object({ email: z.string().trim().toLowerCase().email('Email tidak valid'), role: z.enum(['ADMIN', 'PROJECT_MANAGER', 'MEMBER']).default('MEMBER') }),
      req.body,
    );
    if (d.role === 'ADMIN' && myRole !== 'OWNER') throw new HttpError(403, 'Hanya Owner yang dapat mengundang Admin');
    const existing = await prisma.user.findUnique({ where: { email: d.email } });
    if (existing && (await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: req.params.id, userId: existing.id } } })))
      throw new HttpError(409, 'Pengguna sudah menjadi anggota');
    await prisma.invitation.updateMany({
      where: { workspaceId: req.params.id, email: d.email, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    const token = crypto.randomBytes(24).toString('hex');
    const inv = await prisma.invitation.create({
      data: { workspaceId: req.params.id, email: d.email, role: d.role, tokenHash: hash(token), expiresAt: new Date(Date.now() + 7 * 864e5) },
    });
    const ws = await prisma.workspace.findUniqueOrThrow({ where: { id: req.params.id } });
    const actor = await currentUser(req.userId);
    await logActivity(ws.id, actor, 'MEMBER_INVITED', 'invitation', inv.id, { email: d.email, role: d.role });
    if (existing)
      await notify([existing.id], req.userId, {
        type: 'INVITATION',
        message: `${actor.name} mengundang Anda ke workspace "${ws.name}"`,
        entityType: 'invitation',
        entityId: inv.id,
        link: `/invite/${token}`,
      });
    // Pengiriman email belum dikonfigurasi: tautan undangan dikembalikan agar dapat dibagikan manual.
    ok(res, { id: inv.id, email: inv.email, role: inv.role, status: inv.status, inviteLink: `/invite/${token}` }, 'Undangan dibuat', 201);
  }),
);

workspaces.delete(
  '/workspaces/:id/invitations/:invId',
  wrap(async (req, res) => {
    await requireWs(req.userId, req.params.id, ['OWNER', 'ADMIN']);
    await prisma.invitation.updateMany({ where: { id: req.params.invId, workspaceId: req.params.id }, data: { status: 'EXPIRED' } });
    res.status(204).end();
  }),
);

workspaces.get(
  '/invitations/:token',
  wrap(async (req, res) => {
    const inv = await prisma.invitation.findUnique({ where: { tokenHash: hash(req.params.token) }, include: { workspace: true } });
    if (!inv) throw new HttpError(404, 'Undangan tidak ditemukan');
    const expired = inv.status !== 'PENDING' || inv.expiresAt < new Date();
    ok(res, { email: inv.email, role: inv.role, workspaceName: inv.workspace.name, status: expired && inv.status === 'PENDING' ? 'EXPIRED' : inv.status });
  }),
);

workspaces.post(
  '/invitations/:token/accept',
  wrap(async (req, res) => {
    const inv = await prisma.invitation.findUnique({ where: { tokenHash: hash(req.params.token) } });
    if (!inv) throw new HttpError(404, 'Undangan tidak ditemukan');
    const me = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
    if (inv.status !== 'PENDING') throw new HttpError(400, 'Undangan sudah tidak berlaku');
    if (inv.expiresAt < new Date()) {
      await prisma.invitation.update({ where: { id: inv.id }, data: { status: 'EXPIRED' } });
      throw new HttpError(400, 'Undangan telah kedaluwarsa');
    }
    if (me.email !== inv.email) throw new HttpError(403, `Undangan ini ditujukan untuk ${inv.email}`);
    await prisma.$transaction([
      prisma.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId: me.id } },
        update: {},
        create: { workspaceId: inv.workspaceId, userId: me.id, role: inv.role },
      }),
      prisma.invitation.update({ where: { id: inv.id }, data: { status: 'ACCEPTED' } }),
    ]);
    await logActivity(inv.workspaceId, me, 'MEMBER_JOINED', 'workspace', inv.workspaceId);
    const admins = await prisma.workspaceMember.findMany({ where: { workspaceId: inv.workspaceId, role: { in: ['OWNER', 'ADMIN'] } } });
    await notify(admins.map((a) => a.userId), me.id, { type: 'MEMBER_JOINED', message: `${me.name} bergabung ke workspace`, entityType: 'workspace', entityId: inv.workspaceId });
    await notify([me.id], null, { type: 'WORKSPACE_ADDED', message: 'Anda ditambahkan ke workspace baru', entityType: 'workspace', entityId: inv.workspaceId });
    ok(res, { workspaceId: inv.workspaceId }, 'Berhasil bergabung');
  }),
);

workspaces.patch(
  '/workspaces/:id/members/:memberId',
  wrap(async (req, res) => {
    const myRole = await requireWs(req.userId, req.params.id, ['OWNER', 'ADMIN']);
    const d = parse(z.object({ role: z.enum(['ADMIN', 'PROJECT_MANAGER', 'MEMBER', 'OWNER']) }), req.body);
    const m = await prisma.workspaceMember.findFirst({ where: { id: req.params.memberId, workspaceId: req.params.id }, include: { user: true } });
    if (!m) throw new HttpError(404, 'Anggota tidak ditemukan');
    if (m.role === 'OWNER' && d.role !== 'OWNER') throw new HttpError(403, 'Owner tidak dapat diturunkan tanpa transfer kepemilikan');
    if (d.role === 'OWNER') {
      // transfer kepemilikan: hanya Owner
      if (myRole !== 'OWNER') throw new HttpError(403, 'Hanya Owner yang dapat mentransfer kepemilikan');
      if (m.userId === req.userId) return ok(res, m);
      await prisma.$transaction([
        prisma.workspaceMember.update({ where: { id: m.id }, data: { role: 'OWNER' } }),
        prisma.workspaceMember.update({ where: { workspaceId_userId: { workspaceId: m.workspaceId, userId: req.userId } }, data: { role: 'ADMIN' } }),
        prisma.workspace.update({ where: { id: m.workspaceId }, data: { ownerId: m.userId } }),
      ]);
    } else {
      if (myRole === 'ADMIN' && (m.role === 'ADMIN' || d.role === 'ADMIN')) throw new HttpError(403, 'Admin tidak dapat mengubah peran Admin');
      await prisma.workspaceMember.update({ where: { id: m.id }, data: { role: d.role } });
    }
    await logActivity(m.workspaceId, await currentUser(req.userId), 'MEMBER_ROLE_CHANGED', 'member', m.id, { user: m.user.name, role: d.role });
    await notify([m.userId], req.userId, { type: 'ROLE_CHANGED', message: `Peran Anda diubah menjadi ${d.role}`, entityType: 'workspace', entityId: m.workspaceId });
    ok(res, null, 'Peran diperbarui');
  }),
);

workspaces.delete(
  '/workspaces/:id/members/:memberId',
  wrap(async (req, res) => {
    const myRole = await requireWs(req.userId, req.params.id);
    const m = await prisma.workspaceMember.findFirst({ where: { id: req.params.memberId, workspaceId: req.params.id }, include: { user: true } });
    if (!m) throw new HttpError(404, 'Anggota tidak ditemukan');
    const self = m.userId === req.userId;
    if (m.role === 'OWNER') throw new HttpError(403, 'Owner tidak dapat dihapus; transfer kepemilikan terlebih dahulu');
    if (!self) {
      if (myRole !== 'OWNER' && myRole !== 'ADMIN') throw new HttpError(403, 'Anda tidak memiliki izin');
      if (myRole === 'ADMIN' && m.role === 'ADMIN') throw new HttpError(403, 'Admin tidak dapat mengeluarkan Admin');
    }
    const projects = await prisma.project.findMany({ where: { workspaceId: m.workspaceId }, select: { id: true } });
    const pids = projects.map((p) => p.id);
    await prisma.$transaction([
      prisma.projectMember.deleteMany({ where: { userId: m.userId, projectId: { in: pids } } }),
      prisma.taskAssignee.deleteMany({ where: { userId: m.userId, task: { projectId: { in: pids } } } }),
      prisma.workspaceMember.delete({ where: { id: m.id } }),
    ]);
    await logActivity(m.workspaceId, await currentUser(req.userId), self ? 'MEMBER_LEFT' : 'MEMBER_REMOVED', 'member', m.id, { user: m.user.name });
    emitTo(`user:${m.userId}`, 'workspace:removed', { workspaceId: m.workspaceId });
    res.status(204).end();
  }),
);

workspaces.get(
  '/workspaces/:id/activities',
  wrap(async (req, res) => {
    const role = await requireWs(req.userId, req.params.id);
    const limit = Math.min(Number(req.query.limit) || 30, 100);
    const all = await prisma.activityLog.findMany({ where: { workspaceId: req.params.id }, orderBy: { createdAt: 'desc' }, take: 300 });
    let visible = all;
    if (role !== 'OWNER' && role !== 'ADMIN') {
      const mine = await prisma.projectMember.findMany({ where: { userId: req.userId, project: { workspaceId: req.params.id } }, select: { projectId: true } });
      const pids = new Set(mine.map((p) => p.projectId));
      visible = all.filter((a) => {
        const pid = a.metadata ? (JSON.parse(a.metadata) as { projectId?: string }).projectId : undefined;
        return pid ? pids.has(pid) : a.entityType === 'workspace' || a.entityType === 'member' || a.entityType === 'invitation';
      });
    }
    ok(res, visible.slice(0, limit).map((a) => ({ ...a, metadata: a.metadata ? JSON.parse(a.metadata) : null })));
  }),
);
