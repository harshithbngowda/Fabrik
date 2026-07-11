// ---------------------------------------------------------------------------
// Fabrik RTC — WebSocket signaling server
//
// Architecture:
//   - Single HTTP server on port 4001
//   - GET /health  → HTTP JSON response (used by health probe)
//   - WebSocket upgrades handled by 'ws' library
//
// State Model:
//   - rooms: Map<room_id, Set<user_id>>
//   - connections: Map<user_id, WebSocket>
// ---------------------------------------------------------------------------

import * as http from 'http';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = parseInt(process.env.RTC_PORT ?? '4001', 10);

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

// rooms: Map<roomId, Set<userId>>
const rooms = new Map<string, Set<string>>();

// connections: Map<userId, WebSocket>
const connections = new Map<string, WebSocket>();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getRoomMemberIds(roomId: string): string[] {
  const roomUsers = rooms.get(roomId);
  return roomUsers ? Array.from(roomUsers) : [];
}

function send(ws: WebSocket, msg: object): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastToRoom(roomId: string, msg: object, excludeUserId?: string): void {
  const roomUsers = rooms.get(roomId);
  if (!roomUsers) return;

  for (const uid of roomUsers) {
    if (uid !== excludeUserId) {
      const socket = connections.get(uid);
      if (socket) {
        send(socket, msg);
      }
    }
  }
}

function removeUserFromAllRooms(userId: string): void {
  for (const [roomId, userSet] of rooms.entries()) {
    if (userSet.has(userId)) {
      userSet.delete(userId);
      // Notify remaining members
      broadcastToRoom(roomId, { type: 'member_left', user_id: userId });
      // Clean up empty room Map entries
      if (userSet.size === 0) {
        rooms.delete(roomId);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// HTTP Server (Handles GET /health and WebSocket upgrade)
// ---------------------------------------------------------------------------

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    const body = JSON.stringify({
      status:      'healthy',
      rooms:       rooms.size,
      connections: connections.size,
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(body);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

// ---------------------------------------------------------------------------
// WebSocket Server
// ---------------------------------------------------------------------------

const wss = new WebSocketServer({ server });

wss.on('connection', (ws: WebSocket) => {
  let currentUserId: string | null = null;

  ws.on('message', (raw: Buffer) => {
    let msg: any;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      send(ws, { type: 'error', message: 'Invalid JSON' });
      return;
    }

    const { type, room, user_id } = msg;

    switch (type) {
      // ── join ──────────────────────────────────────────────────────────────
      case 'join': {
        if (!room || !user_id) {
          send(ws, { type: 'error', message: 'join requires room and user_id' });
          return;
        }

        // Register user's connection socket
        connections.set(user_id, ws);
        currentUserId = user_id;

        // Initialize room if not exists
        if (!rooms.has(room)) {
          rooms.set(room, new Set());
        }

        const roomUsers = rooms.get(room)!;

        // Broadcast member_joined only if the user is new to this room (idempotent join check)
        if (!roomUsers.has(user_id)) {
          broadcastToRoom(room, { type: 'member_joined', user_id }, user_id);
          roomUsers.add(user_id);
        }

        // Send joined confirmation with current members (excluding sender)
        const members = Array.from(roomUsers).filter(id => id !== user_id);
        send(ws, { type: 'joined', room, members });
        break;
      }

      // ── leave ─────────────────────────────────────────────────────────────
      case 'leave': {
        if (!room || !user_id) {
          send(ws, { type: 'error', message: 'leave requires room and user_id' });
          return;
        }

        const roomUsers = rooms.get(room);
        if (roomUsers && roomUsers.has(user_id)) {
          roomUsers.delete(user_id);
          broadcastToRoom(room, { type: 'member_left', user_id });

          // Clean up empty room Map entries
          if (roomUsers.size === 0) {
            rooms.delete(room);
          }
        }
        break;
      }

      // ── signal (unicast) ────────────────────────────────----------------──
      case 'signal': {
        if (!room || !user_id || !msg.to) {
          send(ws, { type: 'error', message: 'signal requires room, user_id, and to' });
          return;
        }

        const targetSocket = connections.get(msg.to);
        const roomUsers = rooms.get(room);

        // Ensure recipient exists and is currently in the specified room
        if (!targetSocket || !roomUsers || !roomUsers.has(msg.to)) {
          send(ws, { type: 'error', message: `User ${msg.to} not found in room ${room}` });
          return;
        }

        send(targetSocket, { type: 'signal', from: user_id, payload: msg.payload ?? {} });
        break;
      }

      // ── broadcast (all other members in the room) ─────────────────────────
      case 'broadcast': {
        if (!room || !user_id) {
          send(ws, { type: 'error', message: 'broadcast requires room and user_id' });
          return;
        }

        broadcastToRoom(room, { type: 'broadcast', from: user_id, payload: msg.payload ?? {} }, user_id);
        break;
      }

      default:
        send(ws, { type: 'error', message: `Unknown message type: ${type}` });
    }
  });

  // Helper cleanup on close
  const cleanup = () => {
    if (currentUserId) {
      // Only clean up if this closing socket is the active connection for the user_id
      if (connections.get(currentUserId) === ws) {
        connections.delete(currentUserId);
        removeUserFromAllRooms(currentUserId);
      }
    }
  };

  ws.on('close', cleanup);

  ws.on('error', (err) => {
    console.error('[rtc] WebSocket error:', err.message);
    cleanup();
  });
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[rtc] HTTP + WebSocket server listening on port ${PORT}`);
});
