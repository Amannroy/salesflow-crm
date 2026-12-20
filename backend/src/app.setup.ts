import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { RestrictedOriginIoAdapter } from './notifications/socket-io.adapter';

export const API_PREFIX = 'api';
export const SWAGGER_PATH = `${API_PREFIX}/docs`;

/**
 * Applies the cross-cutting HTTP configuration. Shared by main.ts and the
 * e2e tests so both exercise the same request pipeline.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  app.setGlobalPrefix(API_PREFIX);

  applyTrustProxy(app, config.getOrThrow<number>('TRUST_PROXY'));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const origins = config
    .getOrThrow<string>('FRONTEND_ORIGIN')
    .split(',')
    .map((origin) => origin.trim());

  app.enableCors({
    origin: origins,
    credentials: true,
  });

  // Socket.IO (real-time notifications) uses the same origin allow-list.
  app.useWebSocketAdapter(new RestrictedOriginIoAdapter(app, origins));
}

/**
 * Behind a reverse proxy (e.g. Render), every request arrives from the
 * proxy, so the per-IP login rate limit would be shared by all visitors.
 * Trusting exactly `hops` proxies makes req.ip the address the outermost
 * trusted proxy saw. Entries a client adds further left in
 * X-Forwarded-For are ignored, so a forged header cannot reset the limit.
 */
export function applyTrustProxy(app: INestApplication, hops: number): void {
  if (hops > 0) {
    (app as NestExpressApplication).set('trust proxy', hops);
  }
}

export function setupSwagger(app: INestApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('SalesFlow CRM API')
      .setDescription('REST API for SalesFlow CRM')
      .setVersion('0.1.0')
      .addBearerAuth({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token from POST /api/auth/login',
      })
      .build(),
  );

  // Served at /api/docs (UI) and /api/docs-json (OpenAPI document).
  SwaggerModule.setup(SWAGGER_PATH, app, document);
}
