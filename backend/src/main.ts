import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp, SWAGGER_PATH, setupSwagger } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const config = app.get(ConfigService);
  configureApp(app);
  const swaggerEnabled = config.getOrThrow<boolean>('SWAGGER_ENABLED');
  if (swaggerEnabled) setupSwagger(app);
  app.enableShutdownHooks();

  const port = config.getOrThrow<number>('PORT');
  await app.listen(port);

  const logger = new Logger('Bootstrap');
  logger.log(`API listening on http://localhost:${port}/api`);
  logger.log(
    swaggerEnabled
      ? `Swagger docs at http://localhost:${port}/${SWAGGER_PATH}`
      : 'Swagger docs disabled (SWAGGER_ENABLED=false)',
  );
}
void bootstrap();
