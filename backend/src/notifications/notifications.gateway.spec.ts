import { Logger } from '@nestjs/common';
import type { Namespace, Socket } from 'socket.io';
import type { AccessTokenVerifier } from '../auth/access-token.verifier';
import { NotificationsGateway, userRoom } from './notifications.gateway';
import type { NotificationsService } from './notifications.service';

describe('NotificationsGateway', () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('emits each notification only to its recipient room and survives emit failures', () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    let listener: (n: { id: string; userId: string }) => void = () => undefined;
    const notifications = {
      onCreated: (fn: typeof listener) => ((listener = fn), () => undefined),
    };
    const emit = jest.fn();
    const to = jest.fn(() => ({ emit }));
    const namespace = { use: jest.fn(), to } as unknown as Namespace;

    const gateway = new NotificationsGateway(
      {} as AccessTokenVerifier,
      notifications as unknown as NotificationsService,
    );
    (gateway as unknown as { server: Namespace }).server = namespace;
    gateway.afterInit(namespace);

    listener({ id: 'n1', userId: 'u1' });
    expect(to).toHaveBeenCalledWith(userRoom('u1'));
    expect(emit).toHaveBeenCalledWith('notification', {
      id: 'n1',
      userId: 'u1',
    });

    emit.mockImplementation(() => {
      throw new Error('transport closed');
    });
    expect(() => listener({ id: 'n2', userId: 'u1' })).not.toThrow();
  });

  it('rejects the handshake when the token cannot be verified', async () => {
    const verify = jest.fn().mockRejectedValue(new Error('bad'));
    let middleware: (
      socket: Socket,
      next: (err?: Error) => void,
    ) => void = () => undefined;
    const namespace = {
      use: (fn: typeof middleware) => (middleware = fn),
      to: jest.fn(),
    } as unknown as Namespace;
    const gateway = new NotificationsGateway(
      { verify } as unknown as AccessTokenVerifier,
      {
        onCreated: () => () => undefined,
      } as unknown as NotificationsService,
    );
    gateway.afterInit(namespace);

    const next = jest.fn();
    middleware(
      {
        handshake: { auth: { token: 'x' }, headers: {} },
        data: {},
      } as unknown as Socket,
      next,
    );
    await flush();
    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Unauthorized' }),
    );
  });
});
