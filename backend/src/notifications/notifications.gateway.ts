import { Logger, OnModuleDestroy } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { AccessTokenVerifier } from '../auth/access-token.verifier';
import type { AuthenticatedUser } from '../auth/interfaces/auth.types';
import { NotificationsService } from './notifications.service';

export const NOTIFICATIONS_NAMESPACE = '/notifications';
export const WsEvent = {
  Notification: 'notification',
  SessionExpired: 'session_expired',
} as const;

/** Server-controlled room per user; clients can never choose or join rooms. */
export const userRoom = (userId: string) => `user:${userId}`;

interface SocketData {
  user: AuthenticatedUser;
  expiresAt: number;
  expiryTimer?: NodeJS.Timeout;
}
const dataOf = (socket: Socket): SocketData => socket.data as SocketData;

/** Accepts `auth: { token }` (preferred) or an `Authorization: Bearer` header. */
function extractToken(socket: Socket): string | undefined {
  const fromAuth: unknown = (
    socket.handshake.auth as Record<string, unknown> | undefined
  )?.token;
  const raw =
    typeof fromAuth === 'string'
      ? fromAuth
      : socket.handshake.headers.authorization;
  if (typeof raw !== 'string') return undefined;
  return raw.startsWith('Bearer ') ? raw.slice(7) : raw;
}

/**
 * Real-time notification delivery.
 *
 * - Connections must present a valid access token; the user must still
 *   exist. Rejected connections get a `connect_error` with "Unauthorized".
 * - Each socket joins only its own user room, so a notification reaches
 *   every connection of its recipient and nobody else.
 * - Notifications are pushed after the database transaction commits; a
 *   failed push never affects the stored notification.
 * - Token expiry: when the token used to connect expires, the server emits
 *   `session_expired` and disconnects. The client reconnects with a fresh
 *   token and loads anything it missed from GET /api/notifications.
 */
@WebSocketGateway({ namespace: NOTIFICATIONS_NAMESPACE })
export class NotificationsGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  private readonly logger = new Logger(NotificationsGateway.name);
  private unsubscribe?: () => void;

  @WebSocketServer() private server!: Namespace;

  constructor(
    private readonly tokens: AccessTokenVerifier,
    private readonly notifications: NotificationsService,
  ) {}

  afterInit(namespace: Namespace): void {
    namespace.use((socket, next) => {
      this.tokens
        .verify(extractToken(socket))
        .then(({ user, expiresAt }) => {
          const data = dataOf(socket);
          data.user = user;
          data.expiresAt = expiresAt;
          next();
        })
        .catch(() => next(new Error('Unauthorized')));
    });

    this.unsubscribe = this.notifications.onCreated((notification) => {
      try {
        this.server
          .to(userRoom(notification.userId))
          .emit(WsEvent.Notification, notification);
      } catch (error) {
        this.logger.warn(
          `Socket delivery failed for notification ${notification.id}: ${String(error)}`,
        );
      }
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    const data = dataOf(socket);
    const { user, expiresAt } = data;
    await socket.join(userRoom(user.id));
    // setTimeout is limited to ~24.8 days; access tokens last one hour.
    const delay = Math.max(0, Math.min(expiresAt - Date.now(), 2 ** 31 - 1));
    data.expiryTimer = setTimeout(() => {
      socket.emit(WsEvent.SessionExpired);
      socket.disconnect(true);
    }, delay);
  }

  handleDisconnect(socket: Socket): void {
    const timer = dataOf(socket).expiryTimer;
    if (timer) clearTimeout(timer);
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
