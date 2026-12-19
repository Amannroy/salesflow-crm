import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, Socket } from 'socket.io-client';

const open: Socket[] = [];

export function socketUrl(app: INestApplication): string {
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  return `http://127.0.0.1:${port}/notifications`;
}

/** Connects a real Socket.IO client; resolves on connect, rejects with the server's error message. */
export function connect(
  app: INestApplication,
  auth: Record<string, unknown> = {},
  extraHeaders: Record<string, string> = {},
): Promise<Socket> {
  const socket = io(socketUrl(app), {
    auth,
    extraHeaders,
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  open.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (error) => reject(error));
  });
}

/** Collects events of one type received by a socket. */
export function collect<T>(socket: Socket, event: string): T[] {
  const received: T[] = [];
  socket.on(event, (payload: T) => received.push(payload));
  return received;
}

export const wait = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function closeAll(): void {
  for (const socket of open.splice(0)) socket.close();
}
