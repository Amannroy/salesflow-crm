import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
