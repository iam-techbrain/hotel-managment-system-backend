import { Server } from 'socket.io';

let ioInstance = null;

export function initSocket(httpServer) {
  if (ioInstance) return ioInstance;

  ioInstance = new Server(httpServer, {
    cors: {
      origin: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  ioInstance.on('connection', (socket) => {
    socket.on('join:role', (role) => {
      if (role && typeof role === 'string') {
        socket.join(`role:${role.toLowerCase()}`);
      }
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function closeSocket() {
  if (ioInstance) {
    ioInstance.close();
    ioInstance = null;
  }
}

/**
 * Broadcasts a real-time update to all connected clients.
 * Emits both `<entity>:updated` and a unified `pms:update` event.
 */
export function emitRealtimeEvent(entity, action = 'updated', data = null) {
  if (!ioInstance) return;

  const payload = {
    entity,
    action,
    data,
    timestamp: new Date().toISOString(),
  };

  ioInstance.emit(`${entity}:updated`, payload);
  ioInstance.emit('pms:update', payload);
}
