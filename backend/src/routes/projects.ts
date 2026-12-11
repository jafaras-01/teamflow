import { Router } from 'express';
import { z } from 'zod';
import {
  HttpError, PRIORITIES, STATUSES, currentUser, emitTo, logActivity, notify, ok, parse, prisma, projectAccess,
  requireAuth, requireWs, taskAccess, userSelect, wrap, wsRole,
} from '../lib.js';

export const projects = Router();
projects.use(requireAuth);

const date = z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.date().nullable()).optional();
const projectInput = z.object({
  name: z.string().trim().min(2, 'Nama proyek minimal 2 karakter').max(100),
  description: z.string().max(2000).nullable().optional(),
  startDate: date,
  dueDate: date,
  status: z.enum(['ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED']).optional(),
});
const checkDates = (s?: Date | null, d?: Date | null) => {
  if (s && d && d < s) throw new HttpError(400, 'Tenggat tidak valid', [{ field: 'dueDate', message: 'Tenggat tidak boleh sebelum tanggal mulai' }]);
};

const taskInclude = {
  assignees: { include: { user: { select: userSelect } } },
  _count: { select: { comments: true } },
} as const;
const shapeTask = (t: any) => ({
  ...t,
  assignees: t.assignees.map((a: any) => a.user),
  commentCount: t._count.comments,
  _count: undefined,
});

// ---------- projects ----------
projects.get(
  '/workspaces/:wid/projects',
  wrap(async (req, res) => {
    const role = await requireWs(req.userId, req.params.wid);
    const isAdmin = role === 'OWNER' || role === 'ADMIN';
    const q = String(req.query.q ?? '').trim();
    const list = await prisma.project.findMany({
      where: {
        workspaceId: req.params.wid,
        ...(isAdmin ? {} : { members: { some: { userId: req.userId } } }),
        ...(req.query.status ? { status: String(req.query.status) } : {}),
        ...(q ? { name: { contains: q } } : {}),
      },
      include: { tasks: { select: { status: true } }, _count: { select: { members: true } } },
      orderBy: { createdAt: 'desc' },
    });
    ok(res, list.map(({ tasks, ...p }) => ({ ...p, taskCount: tasks.length, doneCount: tasks.filter((t) => t.status === 'DONE').length })));
  }),
);

projects.post(
  '/workspaces/:wid/projects',
  wrap(async (req, res) => {
    await requireWs(req.userId, req.params.wid, ['OWNER', 'ADMIN', 'PROJECT_MANAGER']);
    const d = parse(projectInput, req.body);
    checkDates(d.startDate, d.dueDate);
    const p = await prisma.project.create({
      data: { ...d, workspaceId: req.params.wid, createdBy: req.userId, members: { create: { userId: req.userId, role: 'MANAGER' } } },
    });
    await logActivity(req.params.wid, await currentUser(req.userId), 'PROJECT_CREATED', 'project', p.id, { name: p.name, projectId: p.id });
    ok(res, p, 'Proyek dibuat', 201);
  }),
);

projects.get(
  '/projects/:id',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    const tasks = await prisma.task.findMany({ where: { projectId: a.project.id }, select: { status: true } });
    ok(res, {
      ...a.project,
      myRole: a.wsRole,
      myProjectRole: a.projectRole,
      canManage: a.canManage,
      canCreateTask: true,
      taskCount: tasks.length,
      doneCount: tasks.filter((t) => t.status === 'DONE').length,
    });
  }),
);

projects.patch(
  '/projects/:id',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    if (!a.canManage) throw new HttpError(403, 'Anda tidak memiliki izin mengubah proyek');
    const d = parse(projectInput.partial(), req.body);
    checkDates(d.startDate ?? a.project.startDate, d.dueDate ?? a.project.dueDate);
    const p = await prisma.project.update({ where: { id: a.project.id }, data: d });
    await logActivity(p.workspaceId, await currentUser(req.userId), 'PROJECT_UPDATED', 'project', p.id, { name: p.name, projectId: p.id });
    emitTo(`project:${p.id}`, 'project:updated', p);
    ok(res, p, 'Proyek diperbarui');
  }),
);

projects.delete(
  '/projects/:id',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    if (!(a.isAdmin || a.projectRole === 'MANAGER')) throw new HttpError(403, 'Anda tidak memiliki izin menghapus proyek');
    await prisma.project.delete({ where: { id: a.project.id } });
    await logActivity(a.project.workspaceId, await currentUser(req.userId), 'PROJECT_DELETED', 'project', a.project.id, { name: a.project.name });
    res.status(204).end();
  }),
);

projects.get(
  '/projects/:id/members',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    const ms = await prisma.projectMember.findMany({ where: { projectId: a.project.id }, include: { user: { select: userSelect } } });
    ok(res, ms);
  }),
);

projects.post(
  '/projects/:id/members',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    if (!a.canManage) throw new HttpError(403, 'Anda tidak memiliki izin');
    const d = parse(z.object({ userId: z.string(), role: z.enum(['MANAGER', 'MEMBER']).default('MEMBER') }), req.body);
    if (!(await wsRole(d.userId, a.project.workspaceId))) throw new HttpError(400, 'Pengguna bukan anggota workspace');
    const m = await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: a.project.id, userId: d.userId } },
      update: { role: d.role },
      create: { projectId: a.project.id, userId: d.userId, role: d.role },
    });
    await notify([d.userId], req.userId, {
      type: 'PROJECT_ADDED', message: `Anda ditambahkan ke proyek "${a.project.name}"`, entityType: 'project', entityId: a.project.id, link: `/projects/${a.project.id}`,
    });
    await logActivity(a.project.workspaceId, await currentUser(req.userId), 'PROJECT_MEMBER_ADDED', 'project', a.project.id, { projectId: a.project.id });
    ok(res, m, 'Anggota proyek ditambahkan', 201);
  }),
);

projects.delete(
  '/projects/:id/members/:userId',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    if (!a.canManage) throw new HttpError(403, 'Anda tidak memiliki izin');
    await prisma.$transaction([
      prisma.taskAssignee.deleteMany({ where: { userId: req.params.userId, task: { projectId: a.project.id } } }),
      prisma.projectMember.deleteMany({ where: { projectId: a.project.id, userId: req.params.userId } }),
    ]);
    res.status(204).end();
  }),
);

// ---------- tasks ----------
projects.get(
  '/projects/:id/tasks',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    const { q, status, priority, assigneeId } = req.query as Record<string, string | undefined>;
    const tasks = await prisma.task.findMany({
      where: {
        projectId: a.project.id,
        ...(q ? { title: { contains: q } } : {}),
        ...(status && STATUSES.includes(status as any) ? { status } : {}),
        ...(priority && PRIORITIES.includes(priority as any) ? { priority } : {}),
        ...(assigneeId ? { assignees: { some: { userId: assigneeId === 'me' ? req.userId : assigneeId } } } : {}),
      },
      include: taskInclude,
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
      take: Math.min(Number(req.query.limit) || 500, 500),
    });
    ok(res, tasks.map(shapeTask));
  }),
);

const taskInput = z.object({
  title: z.string().trim().min(1, 'Judul tugas wajib diisi').max(200),
  description: z.string().max(5000).nullable().optional(),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  startDate: date,
  dueDate: date,
  assigneeIds: z.array(z.string()).max(20).optional(),
});

async function validateAssignees(project: { id: string; workspaceId: string }, ids: string[]) {
  for (const id of ids) {
    const role = await wsRole(id, project.workspaceId);
    const pm = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId: id } } });
    if (!role || !(pm || role === 'OWNER' || role === 'ADMIN'))
      throw new HttpError(400, 'Penanggung jawab harus memiliki akses ke proyek', [{ field: 'assigneeIds', message: 'Penanggung jawab harus memiliki akses ke proyek' }]);
  }
}

projects.post(
  '/projects/:id/tasks',
  wrap(async (req, res) => {
    const a = await projectAccess(req.userId, req.params.id);
    const { assigneeIds = [], ...d } = parse(taskInput, req.body);
    checkDates(d.startDate, d.dueDate);
    await validateAssignees(a.project, assigneeIds);
    const max = await prisma.task.aggregate({ where: { projectId: a.project.id, status: d.status ?? 'TODO' }, _max: { position: true } });
    const task = await prisma.task.create({
      data: { ...d, projectId: a.project.id, createdBy: req.userId, position: (max._max.position ?? -1) + 1, assignees: { create: assigneeIds.map((userId) => ({ userId })) } },
      include: taskInclude,
    });
    const actor = await currentUser(req.userId);
    await logActivity(a.project.workspaceId, actor, 'TASK_CREATED', 'task', task.id, { title: task.title, projectId: a.project.id });
    await notify(assigneeIds, req.userId, {
      type: 'TASK_ASSIGNED', message: `${actor.name} menugaskan Anda: "${task.title}"`, entityType: 'task', entityId: task.id, link: `/projects/${a.project.id}?task=${task.id}`,
    });
    const shaped = shapeTask(task);
    emitTo(`project:${a.project.id}`, 'task:created', shaped);
    ok(res, shaped, 'Tugas dibuat', 201);
  }),
);

projects.get(
  '/tasks/:id',
  wrap(async (req, res) => {
    const t = await taskAccess(req.userId, req.params.id);
    const full = await prisma.task.findUniqueOrThrow({ where: { id: t.task.id }, include: taskInclude });
    const activities = await prisma.activityLog.findMany({ where: { workspaceId: t.project.workspaceId, entityId: t.task.id, entityType: 'task' }, orderBy: { createdAt: 'desc' }, take: 20 });
    ok(res, { ...shapeTask(full), canEdit: t.canEdit, canAssign: t.canManage || t.wsRole === 'PROJECT_MANAGER', canDelete: t.canManage || t.wsRole === 'PROJECT_MANAGER' || t.task.createdBy === req.userId, activities: activities.map((a) => ({ ...a, metadata: a.metadata ? JSON.parse(a.metadata) : null })) });
  }),
);

projects.patch(
  '/tasks/:id',
  wrap(async (req, res) => {
    const t = await taskAccess(req.userId, req.params.id);
    if (!t.canEdit) throw new HttpError(403, 'Anda tidak memiliki izin mengubah tugas ini');
    const { assigneeIds, ...d } = parse(taskInput.partial().extend({ position: z.number().int().min(0).optional() }), req.body);
    checkDates(d.startDate ?? t.task.startDate, d.dueDate ?? t.task.dueDate);
    if (assigneeIds && !(t.canManage || t.wsRole === 'PROJECT_MANAGER')) throw new HttpError(403, 'Hanya pengelola yang dapat mengubah penanggung jawab');
    if (assigneeIds) await validateAssignees(t.project, assigneeIds);
    const prev = t.task;
    const task = await prisma.task.update({ where: { id: prev.id }, data: d, include: taskInclude });
    const actor = await currentUser(req.userId);
    const meta = { title: task.title, projectId: task.projectId };
    const watchers = [prev.createdBy, ...prev.assignees.map((x) => x.userId)];
    if (d.status && d.status !== prev.status) {
      await logActivity(t.project.workspaceId, actor, 'TASK_STATUS_CHANGED', 'task', task.id, { ...meta, from: prev.status, to: d.status });
      await notify(watchers, req.userId, { type: 'TASK_STATUS', message: `${actor.name} memindahkan "${task.title}" ke ${d.status}`, entityType: 'task', entityId: task.id, link: `/projects/${task.projectId}?task=${task.id}` });
      emitTo(`project:${task.projectId}`, 'task:status_changed', shapeTask(task));
    } else if (Object.keys(d).length) {
      await logActivity(t.project.workspaceId, actor, 'TASK_UPDATED', 'task', task.id, meta);
    }
    let final = task;
    if (assigneeIds) {
      const before = new Set(prev.assignees.map((x) => x.userId));
      await prisma.$transaction([
        prisma.taskAssignee.deleteMany({ where: { taskId: task.id } }),
        prisma.taskAssignee.createMany({ data: assigneeIds.map((userId) => ({ taskId: task.id, userId })) }),
      ]);
      final = await prisma.task.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude });
      const added = assigneeIds.filter((u) => !before.has(u));
      await logActivity(t.project.workspaceId, actor, 'TASK_ASSIGNEES_CHANGED', 'task', task.id, meta);
      await notify(added, req.userId, { type: 'TASK_ASSIGNED', message: `${actor.name} menugaskan Anda: "${task.title}"`, entityType: 'task', entityId: task.id, link: `/projects/${task.projectId}?task=${task.id}` });
      emitTo(`project:${task.projectId}`, 'task:assigned', shapeTask(final));
    }
    emitTo(`project:${task.projectId}`, 'task:updated', shapeTask(final));
    ok(res, shapeTask(final), 'Tugas diperbarui');
  }),
);

projects.put(
  '/tasks/:id/assignees',
  wrap(async (req, res) => {
    const t = await taskAccess(req.userId, req.params.id);
    if (!(t.canManage || t.wsRole === 'PROJECT_MANAGER')) throw new HttpError(403, 'Hanya pengelola yang dapat mengubah penanggung jawab');
    const { userIds } = parse(z.object({ userIds: z.array(z.string()).max(20) }), req.body);
    await validateAssignees(t.project, userIds);
    const before = new Set(t.task.assignees.map((x) => x.userId));
    await prisma.$transaction([
      prisma.taskAssignee.deleteMany({ where: { taskId: t.task.id } }),
      prisma.taskAssignee.createMany({ data: userIds.map((userId) => ({ taskId: t.task.id, userId })) }),
    ]);
    const actor = await currentUser(req.userId);
    await logActivity(t.project.workspaceId, actor, 'TASK_ASSIGNEES_CHANGED', 'task', t.task.id, { title: t.task.title, projectId: t.task.projectId });
    await notify(userIds.filter((u) => !before.has(u)), req.userId, { type: 'TASK_ASSIGNED', message: `${actor.name} menugaskan Anda: "${t.task.title}"`, entityType: 'task', entityId: t.task.id, link: `/projects/${t.task.projectId}?task=${t.task.id}` });
    const full = shapeTask(await prisma.task.findUniqueOrThrow({ where: { id: t.task.id }, include: taskInclude }));
    emitTo(`project:${t.task.projectId}`, 'task:assigned', full);
    ok(res, full, 'Penanggung jawab diperbarui');
  }),
);

projects.delete(
  '/tasks/:id',
  wrap(async (req, res) => {
    const t = await taskAccess(req.userId, req.params.id);
    if (!(t.canManage || t.wsRole === 'PROJECT_MANAGER' || t.task.createdBy === req.userId)) throw new HttpError(403, 'Anda tidak memiliki izin menghapus tugas');
    await prisma.task.delete({ where: { id: t.task.id } });
    await logActivity(t.project.workspaceId, await currentUser(req.userId), 'TASK_DELETED', 'task', t.task.id, { title: t.task.title, projectId: t.task.projectId });
    emitTo(`project:${t.task.projectId}`, 'task:deleted', { id: t.task.id });
    res.status(204).end();
  }),
);

// ---------- comments ----------
projects.get(
  '/tasks/:id/comments',
  wrap(async (req, res) => {
    await taskAccess(req.userId, req.params.id);
    ok(res, await prisma.taskComment.findMany({ where: { taskId: req.params.id }, include: { user: { select: userSelect } }, orderBy: { createdAt: 'asc' } }));
  }),
);

projects.post(
  '/tasks/:id/comments',
  wrap(async (req, res) => {
    const t = await taskAccess(req.userId, req.params.id);
    const { body } = parse(z.object({ body: z.string().trim().min(1, 'Komentar tidak boleh kosong').max(2000) }), req.body);
    const c = await prisma.taskComment.create({ data: { taskId: t.task.id, userId: req.userId, body }, include: { user: { select: userSelect } } });
    const actor = await currentUser(req.userId);
    await logActivity(t.project.workspaceId, actor, 'COMMENT_ADDED', 'task', t.task.id, { title: t.task.title, projectId: t.task.projectId });
    await notify([t.task.createdBy, ...t.task.assignees.map((x) => x.userId)], req.userId, {
      type: 'COMMENT', message: `${actor.name} berkomentar pada "${t.task.title}"`, entityType: 'task', entityId: t.task.id, link: `/projects/${t.task.projectId}?task=${t.task.id}`,
    });
    emitTo(`project:${t.task.projectId}`, 'comment:created', c);
    ok(res, c, 'Komentar ditambahkan', 201);
  }),
);

async function commentAccess(userId: string, id: string) {
  const c = await prisma.taskComment.findUnique({ where: { id } });
  if (!c) throw new HttpError(404, 'Komentar tidak ditemukan');
  const t = await taskAccess(userId, c.taskId);
  return { c, t, own: c.userId === userId, moderator: t.canManage || t.wsRole === 'PROJECT_MANAGER' };
}

projects.patch(
  '/comments/:id',
  wrap(async (req, res) => {
    const { c, own } = await commentAccess(req.userId, req.params.id);
    if (!own) throw new HttpError(403, 'Anda hanya dapat mengubah komentar sendiri');
    const { body } = parse(z.object({ body: z.string().trim().min(1).max(2000) }), req.body);
    ok(res, await prisma.taskComment.update({ where: { id: c.id }, data: { body }, include: { user: { select: userSelect } } }), 'Komentar diperbarui');
  }),
);

projects.delete(
  '/comments/:id',
  wrap(async (req, res) => {
    const { c, own, moderator } = await commentAccess(req.userId, req.params.id);
    if (!own && !moderator) throw new HttpError(403, 'Anda tidak memiliki izin menghapus komentar ini');
    await prisma.taskComment.delete({ where: { id: c.id } });
    res.status(204).end();
  }),
);
