import { io, Socket } from 'socket.io-client';
import { create } from 'zustand';
import { useAuth } from './lib';

let socket: Socket | null = null;
export const useConn = create<{ connected: boolean }>(() => ({ connected: true }));

export function connectSocket(onNotification: () => void): () => void {
  const token = useAuth.getState().token;
  if (!token) return () => {};
  const isServerlessSameOrigin = !import.meta.env.VITE_API_URL && typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
  if (isServerlessSameOrigin) {
    useConn.setState({ connected: true });
    const t = setInterval(onNotification, 10000);
    return () => clearInterval(t);
  }
  socket = io(import.meta.env.VITE_API_URL || undefined, { auth: { token }, reconnection: true });
  socket.on('connect', () => useConn.setState({ connected: true }));
  socket.on('disconnect', () => useConn.setState({ connected: false }));
  socket.on('notification:created', onNotification);
  return () => {
    socket?.disconnect();
    socket = null;
  };
}

/** Bergabung ke room proyek dan dengarkan event; mengembalikan fungsi cleanup. */
export function watchProject(projectId: string, handlers: Record<string, (p: any) => void>, onResync: () => void) {
  const s = socket;
  if (!s) {
    const t = setInterval(onResync, 8000);
    return () => clearInterval(t);
  }
  const join = () => s.emit('project:join', projectId);
  const resync = () => { join(); onResync(); };
  if (s.connected) join();
  s.on('connect', resync); // refetch setelah tersambung kembali
  Object.entries(handlers).forEach(([e, h]) => s.on(e, h));
  return () => {
    s.emit('project:leave', projectId);
    s.off('connect', resync);
    Object.entries(handlers).forEach(([e, h]) => s.off(e, h));
  };
}
