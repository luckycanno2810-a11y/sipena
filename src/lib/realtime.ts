import { RealtimeEvent } from '../types/sipena';

type RealtimeListener = (event: RealtimeEvent) => void;

const listeners = new Set<RealtimeListener>();
let socket: WebSocket | null = null;
let activeToken: string | null = null;
let reconnectTimer: number | null = null;
let reconnectAttempt = 0;

const RECONNECT_DELAYS_MS = [1000, 2000, 5000, 10000];

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function openSocket() {
  if (!activeToken) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  try {
    const ws = new WebSocket(buildWsUrl());
    socket = ws;

    ws.onopen = () => {
      reconnectAttempt = 0;
      if (activeToken && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'auth', token: activeToken }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data));
        if (
          parsed &&
          (parsed.type === 'grade:updated' ||
            parsed.type === 'kktp:updated' ||
            parsed.type === 'period:updated')
        ) {
          for (const listener of listeners) {
            listener(parsed as RealtimeEvent);
          }
        }
      } catch {
        // Ignore non-JSON or internal handshake frames
      }
    };

    ws.onclose = (ev) => {
      if (socket === ws) {
        socket = null;
      }
      // Do not retry if server explicitly rejected credentials (4001/4003)
      if (!activeToken || ev.code === 4001 || ev.code === 4003) {
        return;
      }
      const delay = RECONNECT_DELAYS_MS[Math.min(reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)];
      reconnectAttempt++;
      clearReconnectTimer();
      reconnectTimer = window.setTimeout(() => {
        openSocket();
      }, delay);
    };

    ws.onerror = () => {
      // onclose handles cleanup and exponential backoff reconnect
    };
  } catch {
    // Ignore transient browser socket instantiation errors
  }
}

export function connectRealtime(token: string): void {
  if (activeToken === token && socket && socket.readyState === WebSocket.OPEN) {
    return;
  }
  activeToken = token;
  reconnectAttempt = 0;
  clearReconnectTimer();
  if (socket) {
    const prev = socket;
    socket = null;
    try {
      prev.close(1000, 'Reconnecting');
    } catch {
      // ignore
    }
  }
  openSocket();
}

export function disconnectRealtime(): void {
  activeToken = null;
  reconnectAttempt = 0;
  clearReconnectTimer();
  if (socket) {
    const prev = socket;
    socket = null;
    try {
      prev.close(1000, 'Logout');
    } catch {
      // ignore
    }
  }
}

export function subscribeRealtime(listener: RealtimeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
