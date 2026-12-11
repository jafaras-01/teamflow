import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const day = (n: number) => new Date(Date.now() + n * 864e5);

async function main() {
  const passwordHash = await bcrypt.hash('password123', 10);
  const mk = (name: string, email: string) => prisma.user.upsert({ where: { email }, update: {}, create: { name, email, passwordHash } });
  const [owner, pm, andi, sari] = await Promise.all([
    mk('Budi Owner', 'owner@teamflow.test'),
    mk('Citra PM', 'pm@teamflow.test'),
    mk('Andi Member', 'andi@teamflow.test'),
    mk('Sari Member', 'sari@teamflow.test'),
  ]);
  if (await prisma.workspace.findFirst({ where: { name: 'Tim Kampus Demo' } })) return console.log('Seed sudah ada');
  const ws = await prisma.workspace.create({
    data: {
      name: 'Tim Kampus Demo', description: 'Workspace contoh untuk prototype', ownerId: owner.id,
      members: { create: [
        { userId: owner.id, role: 'OWNER' }, { userId: pm.id, role: 'PROJECT_MANAGER' },
        { userId: andi.id, role: 'MEMBER' }, { userId: sari.id, role: 'MEMBER' },
      ] },
    },
  });
  const project = await prisma.project.create({
    data: {
      workspaceId: ws.id, name: 'Website Organisasi', description: 'Membuat website resmi organisasi.', startDate: day(-7), dueDate: day(30), createdBy: pm.id,
      members: { create: [{ userId: pm.id, role: 'MANAGER' }, { userId: andi.id }, { userId: sari.id }] },
    },
  });
  const tasks: [string, string, string, number | null, string[]][] = [
    ['Riset kebutuhan pengguna', 'DONE', 'MEDIUM', -3, [sari.id]],
    ['Desain wireframe halaman utama', 'REVIEW', 'HIGH', 2, [sari.id]],
    ['Implementasi halaman login', 'IN_PROGRESS', 'HIGH', 3, [andi.id]],
    ['Setup database', 'IN_PROGRESS', 'URGENT', 1, [andi.id, pm.id]],
    ['Menulis dokumentasi', 'TODO', 'LOW', 14, []],
    ['Uji coba dengan pengguna', 'TODO', 'MEDIUM', 21, [sari.id]],
  ];
  let pos = 0;
  for (const [title, status, priority, due, as] of tasks)
    await prisma.task.create({
      data: { projectId: project.id, title, status, priority, dueDate: due == null ? null : day(due), createdBy: pm.id, position: pos++, assignees: { create: as.map((userId) => ({ userId })) } },
    });
  await prisma.activityLog.create({ data: { workspaceId: ws.id, actorId: pm.id, actorName: pm.name, action: 'PROJECT_CREATED', entityType: 'project', entityId: project.id, metadata: JSON.stringify({ name: project.name, projectId: project.id }) } });
  console.log('Seed selesai. Login: owner@ / pm@ / andi@ / sari@teamflow.test, password: password123');
}
main().finally(() => prisma.$disconnect());
