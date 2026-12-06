import http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { RealtimeEvent, UserRole } from '../src/types/sipena';
import { verifySessionToken } from './auth';
import { db } from './db';

interface AuthenticatedSocketMeta {
  userId: string;
  userName: string;
  role: UserRole;
  waliKelasIds: Set<string>;
  assignmentKeys: Set<string>; // `${subjectId}|${classId}`
  isAlive: boolean;
}

const clientMeta = new Map<WebSocket, AuthenticatedSocketMeta>();
let wssInstance: WebSocketServer | null = null;

function loadSocketPermissions(userId: string): AuthenticatedSocketMeta | null {
  const row = db
    .prepare(`SELECT id, name, role, is_active FROM users WHERE id = ?`)
    .get(userId) as { id: string; name: string; role: UserRole; is_active: number } | undefined;
  if (!row || row.is_active !== 1) return null;

  const waliRows = db
    .prepare(`SELECT id FROM classes WHERE wali_kelas_user_id = ?`)
    .all(userId) as Array<{ id: string }>;
  const assignRows = db
    .prepare(`SELECT subject_id, class_id FROM subject_assignments WHERE teacher_id = ?`)
    .all(userId) as Array<{ subject_id: string; class_id: string }>;

  const effectiveRole: UserRole =
    row.role === 'ADMIN' ? 'ADMIN' : waliRows.length > 0 ? 'WALI_KELAS' : 'GURU';

  return {
    userId: row.id,
    userName: row.name,
    role: effectiveRole,
    waliKelasIds: new Set(waliRows.map((w) => w.id)),
    assignmentKeys: new Set(assignRows.map((a) => `${a.subject_id}|${a.class_id}`)),
    isAlive: true,
  };
}

export function attachWebSocketServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });
  wssInstance = wss;

  server.on('upgrade', (request, socket, head) => {
    if (request.headers['sec-websocket-protocol'] === 'vite-hmr') {
      return;
    }
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath !== '/ws') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    // Require auth handshake within 10 seconds
    const authTimeout = setTimeout(() => {
      if (!clientMeta.has(ws)) {
        ws.close(4001, 'Autentikasi WebSocket diperlukan.');
      }
    }, 10000);

    ws.on('pong', () => {
      const meta = clientMeta.get(ws);
      if (meta) meta.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'auth' && typeof msg.token === 'string') {
          const payload = verifySessionToken(msg.token);
          if (!payload) {
            ws.close(4001, 'Token sesi tidak valid.');
            return;
          }
          const perms = loadSocketPermissions(payload.userId);
          if (!perms) {
            ws.close(4003, 'Akun tidak aktif.');
            return;
          }
          clearTimeout(authTimeout);
          clientMeta.set(ws, perms);
          ws.send(JSON.stringify({ type: 'auth:ok', userId: perms.userId }));
          return;
        }
        if (msg?.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong' }));
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      clientMeta.delete(ws);
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      clientMeta.delete(ws);
    });
  });

  // Periodic dead-connection cleanup (every 30s)
  const heartbeat = setInterval(() => {
    for (const [ws, meta] of clientMeta.entries()) {
      if (!meta.isAlive) {
        clientMeta.delete(ws);
        ws.terminate();
        continue;
      }
      meta.isAlive = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}

function canReceiveEvent(meta: AuthenticatedSocketMeta, event: RealtimeEvent): boolean {
  if (meta.role === 'ADMIN') return true;
  if (event.type === 'period:updated') return true;

  if (event.type === 'grade:updated') {
    if (meta.waliKelasIds.has(event.classId)) return true;
    if (meta.assignmentKeys.has(`${event.subjectId}|${event.classId}`)) return true;
    return false;
  }

  if (event.type === 'kktp:updated') {
    return event.classIds.some(
      (cid) => meta.waliKelasIds.has(cid) || meta.assignmentKeys.has(`${event.subjectId}|${cid}`)
    );
  }

  return false;
}

export function broadcastRealtime(event: RealtimeEvent): void {
  if (!wssInstance) return;
  const serialized = JSON.stringify(event);

  for (const [ws, meta] of clientMeta.entries()) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (!canReceiveEvent(meta, event)) continue;
    try {
      ws.send(serialized);
    } catch {
      // Skip broken socket; cleanup handles removal
    }
  }
}
