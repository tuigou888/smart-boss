import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';
import { projectAudience } from './permissions.js';

const clients = new Map<string, Set<WebSocket>>();

export function attachRealtime(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const token = new URL(req.url ?? '/ws', 'http://localhost').searchParams.get('token') ?? '';
    const claims = verifyToken(token);
    if (!claims) {
      socket.close(4001, 'unauthorized');
      return;
    }

    const set = clients.get(claims.sub) ?? new Set<WebSocket>();
    set.add(socket);
    clients.set(claims.sub, set);
    socket.send(JSON.stringify({ type: 'hello', payload: { userId: claims.sub } }));

    socket.on('message', (data) => {
      if (data.toString() === 'ping') socket.send(JSON.stringify({ type: 'pong' }));
    });
    socket.on('close', () => {
      set.delete(socket);
      if (set.size === 0) clients.delete(claims.sub);
    });
  });
}

export function sendToUser(userId: string, type: string, payload: unknown) {
  const set = clients.get(userId);
  if (!set) return;
  const message = JSON.stringify({ type, payload, at: new Date().toISOString() });
  for (const socket of set) {
    if (socket.readyState === WebSocket.OPEN) socket.send(message);
  }
}

export function sendToProject(projectId: string, type: string, payload: unknown, exceptUserId?: string) {
  for (const userId of projectAudience(projectId)) {
    if (userId !== exceptUserId) sendToUser(userId, type, payload);
  }
}
