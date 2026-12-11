import http from 'http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { prisma, projectAccess, setIO, verifyToken } from './lib.js';

const app = createApp();
const server = http.createServer(app);
const origins = (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim());
const io = new Server(server, { cors: { origin: origins } });
setIO(io);

io.use(async (socket, next) => {
  const uid = verifyToken(String(socket.handshake.auth?.token ?? ''));
  if (!uid || !(await prisma.user.findUnique({ where: { id: uid } }))) return next(new Error('unauthorized'));
  socket.data.userId = uid;
  next();
});

io.on('connection', (socket) => {
  const uid = socket.data.userId as string;
  socket.join(`user:${uid}`);
  socket.on('project:join', async (projectId: string, ack?: (r: boolean) => void) => {
    try {
      await projectAccess(uid, projectId); // validasi izin sebelum join room
      socket.join(`project:${projectId}`);
      ack?.(true);
    } catch {
      ack?.(false);
    }
  });
  socket.on('project:leave', (projectId: string) => socket.leave(`project:${projectId}`));
});

const port = Number(process.env.PORT) || 4000;
server.listen(port, () => console.log(`TeamFlow API berjalan di port ${port}`));
