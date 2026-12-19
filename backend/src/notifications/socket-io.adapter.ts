import { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

/**
 * Socket.IO server restricted to the configured frontend origins.
 * - `cors` covers the HTTP long-polling transport.
 * - `allowRequest` also checks the Origin header of WebSocket upgrades,
 *   which browsers do not subject to CORS. Requests without an Origin
 *   (non-browser clients) still need a valid access token to connect.
 */
export class RestrictedOriginIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    const restricted: Partial<ServerOptions> = {
      cors: { origin: this.origins, credentials: true },
      allowRequest: (req, callback) => {
        const origin = req.headers.origin;
        callback(null, !origin || this.origins.includes(origin));
      },
    };
    return super.createIOServer(port, {
      ...options,
      ...restricted,
    } as ServerOptions);
  }
}
