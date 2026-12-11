import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();
const api = (m: 'get' | 'post' | 'patch' | 'put' | 'delete', url: string, token?: string, body?: object) => {
  const r = request(app)[m]('/api/v1' + url);
  if (token) r.set('Authorization', `Bearer ${token}`);
  return body ? r.send(body) : r;
};
const sfx = Date.now();
const mk = async (name: string) => {
  const r = await api('post', '/auth/register', undefined, { name, email: `${name}${sfx}@t.com`.toLowerCase(), password: 'password123' });
  return { token: r.body.data.token as string, id: r.body.data.user.id as string, email: `${name}${sfx}@t.com`.toLowerCase() };
};

let owner: any, pm: any, member: any, outsider: any;
let wsId: string, projectId: string, taskId: string;

describe('TeamFlow E2E', () => {
  beforeAll(async () => {
    [owner, pm, member, outsider] = await Promise.all(['owner', 'pm', 'member', 'outsider'].map(mk));
  });

  it('auth: duplicate email, wrong password, protected route', async () => {
    expect((await api('post', '/auth/register', undefined, { name: 'dup', email: owner.email, password: 'password123' })).status).toBe(409);
    expect((await api('post', '/auth/login', undefined, { email: owner.email, password: 'salah-salah' })).status).toBe(401);
    expect((await api('get', '/workspaces')).status).toBe(401);
    expect((await api('post', '/auth/register', undefined, { name: 'x', email: 'bad', password: '1' })).status).toBe(400);
  });

  it('workspace + invitation flow', async () => {
    const w = await api('post', '/workspaces', owner.token, { name: 'Tim A' });
    expect(w.status).toBe(201);
    wsId = w.body.data.id;
    for (const [u, role] of [[pm, 'PROJECT_MANAGER'], [member, 'MEMBER']] as const) {
      const inv = await api('post', `/workspaces/${wsId}/invitations`, owner.token, { email: u.email, role });
      expect(inv.status).toBe(201);
      const token = inv.body.data.inviteLink.split('/').pop();
      expect((await api('post', `/invitations/${token}/accept`, outsider.token)).status).toBe(403); // email tidak cocok
      expect((await api('post', `/invitations/${token}/accept`, u.token)).status).toBe(200);
    }
    expect((await api('get', `/workspaces/${wsId}`, outsider.token)).status).toBe(404);
    expect((await api('post', `/workspaces/${wsId}/invitations`, member.token, { email: 'a@b.com' })).status).toBe(403);
  });

  it('projects & tasks with permissions', async () => {
    expect((await api('post', `/workspaces/${wsId}/projects`, member.token, { name: 'Nope' })).status).toBe(403);
    const p = await api('post', `/workspaces/${wsId}/projects`, pm.token, { name: 'Proyek 1' });
    expect(p.status).toBe(201);
    projectId = p.body.data.id;
    // member belum jadi anggota proyek -> 403
    expect((await api('get', `/projects/${projectId}`, member.token)).status).toBe(403);
    expect((await api('get', `/projects/${projectId}`, outsider.token)).status).toBe(404);
    expect((await api('post', `/projects/${projectId}/members`, pm.token, { userId: member.id })).status).toBe(201);
    // assignee harus punya akses proyek
    const bad = await api('post', `/projects/${projectId}/tasks`, pm.token, { title: 'T', assigneeIds: [outsider.id] });
    expect(bad.status).toBe(400);
    const t = await api('post', `/projects/${projectId}/tasks`, pm.token, { title: 'Tugas 1', priority: 'HIGH', assigneeIds: [member.id] });
    expect(t.status).toBe(201);
    taskId = t.body.data.id;
    expect((await api('post', `/projects/${projectId}/tasks`, pm.token, { title: '' })).status).toBe(400);
    expect((await api('post', `/projects/${projectId}/tasks`, pm.token, { title: 'x', startDate: '2026-12-10', dueDate: '2026-12-01' })).status).toBe(400);
  });

  it('kanban status change, comments, notifications, activity', async () => {
    expect((await api('patch', `/tasks/${taskId}`, outsider.token, { status: 'DONE' })).status).toBe(404);
    const mv = await api('patch', `/tasks/${taskId}`, member.token, { status: 'IN_PROGRESS' });
    expect(mv.status).toBe(200);
    expect((await api('patch', `/tasks/${taskId}`, member.token, { status: 'NGAWUR' })).status).toBe(400);
    const c = await api('post', `/tasks/${taskId}/comments`, member.token, { body: 'Halo' });
    expect(c.status).toBe(201);
    expect((await api('delete', `/comments/${c.body.data.id}`, outsider.token)).status).toBe(404);
    const n = await api('get', '/notifications', pm.token);
    expect(n.body.data.unread).toBeGreaterThan(0);
    // member tidak bisa baca notifikasi pm
    expect((await api('patch', `/notifications/${n.body.data.items[0].id}/read`, member.token)).status).toBe(404);
    expect((await api('patch', `/notifications/${n.body.data.items[0].id}/read`, pm.token)).status).toBe(200);
    const acts = await api('get', `/workspaces/${wsId}/activities`, owner.token);
    expect(acts.body.data.length).toBeGreaterThan(3);
    expect((await api('get', `/workspaces/${wsId}/activities`, outsider.token)).status).toBe(404);
    const dash = await api('get', '/dashboard', member.token);
    expect(dash.body.data.tasksByStatus.IN_PROGRESS).toBe(1);
    const list = await api('get', `/projects/${projectId}/tasks?q=Tugas&status=IN_PROGRESS`, member.token);
    expect(list.body.data).toHaveLength(1);
  });

  it('owner rules', async () => {
    const ms = await api('get', `/workspaces/${wsId}/members`, owner.token);
    const ownerM = ms.body.data.members.find((m: any) => m.role === 'OWNER');
    expect((await api('patch', `/workspaces/${wsId}/members/${ownerM.id}`, owner.token, { role: 'MEMBER' })).status).toBe(403);
    expect((await api('delete', `/workspaces/${wsId}/members/${ownerM.id}`, owner.token)).status).toBe(403);
    expect((await api('delete', `/workspaces/${wsId}`, pm.token)).status).toBe(403);
    expect((await api('delete', `/projects/${projectId}`, member.token)).status).toBe(403);
    expect((await api('delete', `/projects/${projectId}`, owner.token)).status).toBe(204);
  });
});
