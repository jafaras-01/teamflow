import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodTypeAny, z } from 'zod';
import type { Server } from 'socket.io';

export const prisma = new PrismaClient();
export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
if (process.env.NODE_ENV === 'production' && JWT_SECRET === 'dev-secret-change-me') {
  throw new Error('JWT_SECRET wajib diatur pada production');
}

export const STATUSES = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'] as const;
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export const ROLES = ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'MEMBER'] as const;

export class HttpError extends Error {
  constructor(public status: number, message: string, public errors?: { field: string; message: string }[]) {
    super(message);
  }
}

export interface AuthedRequest extends Request<Record<string, string>> {
  userId: string;
}

export const ok = (res: Response, data: unknown, message = 'Berhasil', status = 200) =>
  res.status(status).json({ success: true, message, data });

export const wrap =
  (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedRequest, res).catch(next);

export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw zodToHttp(r.error);
  return r.data;
}
export const zodToHttp = (e: ZodError) =>
  new HttpError(
    400,
    'Validasi gagal',
    e.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
  );

export const signToken = (userId: string) => jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '7d' });
export const verifyToken = (t: string): string | null => {
  try {
    return (jwt.verify(t, JWT_SECRET) as { sub: string }).sub;
  } catch {
    return null;
  }
};

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const h = req.headers.authorization;
    const uid = h?.startsWith('Bearer ') ? verifyToken(h.slice(7)) : null;
    if (!uid) throw new HttpError(401, 'Silakan login terlebih dahulu');
    const u = await prisma.user.findUnique({ where: { id: uid }, select: { id: true } });
    if (!u) throw new HttpError(401, 'Sesi tidak valid');
    (req as AuthedRequest).userId = uid;
    next();
  } catch (e) {
    next(e);
  }
}

// ---------- real-time ----------
let io: Server | null = null;
export const setIO = (s: Server) => (io = s);
export const emitTo = (room: string, event: string, payload: unknown) => io?.to(room).emit(event, payload);

// ---------- access control ----------
export type Role = (typeof ROLES)[number];

export async function wsRole(userId: string, workspaceId: string): Promise<Role | null> {
  const m = await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId } } });
  return (m?.role as Role) ?? null;
}
export async function requireWs(userId: string, workspaceId: string, allowed?: Role[]) {
  const role = await wsRole(userId, workspaceId);
  if (!role) throw new HttpError(404, 'Workspace tidak ditemukan');
  if (allowed && !allowed.includes(role)) throw new HttpError(403, 'Anda tidak memiliki izin');
  return role;
}

export interface ProjectAccess {
  project: NonNullable<Awaited<ReturnType<typeof prisma.project.findUnique>>>;
  wsRole: Role;
  projectRole: 'MANAGER' | 'MEMBER' | null;
  isAdmin: boolean;
  canManage: boolean;
}
export async function projectAccess(userId: string, projectId: string): Promise<ProjectAccess> {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new HttpError(404, 'Proyek tidak ditemukan');
  const role = await wsRole(userId, project.workspaceId);
  if (!role) throw new HttpError(404, 'Proyek tidak ditemukan');
  const isAdmin = role === 'OWNER' || role === 'ADMIN';
  const pm = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } });
  if (!isAdmin && !pm) throw new HttpError(403, 'Anda tidak memiliki akses ke proyek ini');
  const projectRole = (pm?.role as 'MANAGER' | 'MEMBER') ?? null;
  return { project, wsRole: role, projectRole, isAdmin, canManage: isAdmin || projectRole === 'MANAGER' };
}

export async function taskAccess(userId: string, taskId: string) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, include: { assignees: true } });
  if (!task) throw new HttpError(404, 'Tugas tidak ditemukan');
  const acc = await projectAccess(userId, task.projectId);
  const isAssignee = task.assignees.some((a) => a.userId === userId);
  const canEdit = acc.canManage || (acc.wsRole === 'PROJECT_MANAGER') || isAssignee || task.createdBy === userId;
  return { task, ...acc, isAssignee, canEdit };
}

// ---------- activity & notifications ----------
export async function logActivity(
  workspaceId: string,
  actor: { id: string; name: string },
  action: string,
  entityType: string,
  entityId: string,
  metadata?: Record<string, unknown>,
) {
  await prisma.activityLog.create({
    data: {
      workspaceId,
      actorId: actor.id,
      actorName: actor.name,
      action,
      entityType,
      entityId,
      metadata: metadata ? JSON.stringify(metadata) : null,
    },
  });
}

export async function notify(
  userIds: string[],
  exceptUserId: string | null,
  n: { type: string; message: string; entityType?: string; entityId?: string; link?: string },
) {
  const targets = [...new Set(userIds)].filter((u) => u !== exceptUserId);
  for (const userId of targets) {
    const created = await prisma.notification.create({ data: { userId, ...n } });
    emitTo(`user:${userId}`, 'notification:created', created);
  }
}

export const currentUser = (id: string) => prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } });

export const userSelect = { id: true, name: true, email: true, avatarUrl: true } as const;

