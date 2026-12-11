import { Router } from 'express';
import { HttpError, ok, prisma, requireAuth, wrap } from '../lib.js';

export const misc = Router();
misc.use(requireAuth);

misc.get(
  '/notifications',
  wrap(async (req, res) => {
    const where = { userId: req.userId, ...(req.query.unread === 'true' ? { isRead: false } : {}) };
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: Math.min(Number(req.query.limit) || 50, 100) }),
      prisma.notification.count({ where: { userId: req.userId, isRead: false } }),
    ]);
    ok(res, { items, unread });
  }),
);

misc.post(
  '/notifications/read-all',
  wrap(async (req, res) => {
    await prisma.notification.updateMany({ where: { userId: req.userId, isRead: false }, data: { isRead: true } });
    ok(res, null, 'Semua notifikasi ditandai dibaca');
  }),
);

misc.patch(
  '/notifications/:id/read',
  wrap(async (req, res) => {
    const r = await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.userId }, data: { isRead: true } });
    if (!r.count) throw new HttpError(404, 'Notifikasi tidak ditemukan');
    ok(res, null);
  }),
);

misc.get(
  '/dashboard',
  wrap(async (req, res) => {
    const wid = req.query.workspaceId ? String(req.query.workspaceId) : undefined;
    const memberships = await prisma.workspaceMember.findMany({ where: { userId: req.userId, ...(wid ? { workspaceId: wid } : {}) } });
    if (wid && !memberships.length) throw new HttpError(404, 'Workspace tidak ditemukan');
    const adminWs = memberships.filter((m) => m.role === 'OWNER' || m.role === 'ADMIN').map((m) => m.workspaceId);
    const wsIds = memberships.map((m) => m.workspaceId);
    const projectWhere = {
      workspaceId: { in: wsIds },
      OR: [{ workspaceId: { in: adminWs } }, { members: { some: { userId: req.userId } } }],
    };
    const projects = await prisma.project.findMany({ where: projectWhere, select: { id: true, status: true } });
    const pids = projects.map((p) => p.id);
    const tasks = await prisma.task.findMany({
      where: { projectId: { in: pids } },
      select: { id: true, status: true, dueDate: true },
    });
    const byStatus = { TODO: 0, IN_PROGRESS: 0, REVIEW: 0, DONE: 0 } as Record<string, number>;
    tasks.forEach((t) => (byStatus[t.status] = (byStatus[t.status] ?? 0) + 1));
    const include = { project: { select: { id: true, name: true } } };
    const myTasks = await prisma.task.findMany({
      where: { projectId: { in: pids }, assignees: { some: { userId: req.userId } }, status: { not: 'DONE' } },
      include, orderBy: [{ dueDate: 'asc' }], take: 10,
    });
    const soon = new Date(Date.now() + 7 * 864e5);
    const dueSoon = await prisma.task.findMany({
      where: { projectId: { in: pids }, status: { not: 'DONE' }, dueDate: { not: null, lte: soon } },
      include, orderBy: { dueDate: 'asc' }, take: 10,
    });
    const acts = await prisma.activityLog.findMany({ where: { workspaceId: { in: wsIds } }, orderBy: { createdAt: 'desc' }, take: 60 });
    const accessible = new Set(pids);
    const recent = acts
      .filter((a) => {
        const pid = a.metadata ? (JSON.parse(a.metadata) as { projectId?: string }).projectId : undefined;
        return pid ? accessible.has(pid) : true;
      })
      .slice(0, 10)
      .map((a) => ({ ...a, metadata: a.metadata ? JSON.parse(a.metadata) : null }));
    ok(res, {
      workspaceCount: wid ? 1 : memberships.length,
      activeProjects: projects.filter((p) => p.status === 'ACTIVE').length,
      tasksByStatus: byStatus,
      totalTasks: tasks.length,
      myTasks,
      dueSoon,
      recentActivities: recent,
    });
  }),
);

