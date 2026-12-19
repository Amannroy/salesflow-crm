import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { configureApp, setupSwagger } from './../src/app.setup';

describe('App (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    setupSwagger(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health returns ok', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);

    expect(res.body).toMatchObject({
      status: 'ok',
      service: 'salesflow-crm-api',
    });
  });

  it('GET /api/health/ready queries PostgreSQL through Prisma', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect(200);

    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('serves routes only under the /api prefix', () => {
    return request(app.getHttpServer()).get('/health').expect(404);
  });

  it('allows CORS for the configured frontend origin', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .set('Origin', 'http://localhost:3000')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );
  });

  it('exposes the OpenAPI document with the health route', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    expect(res.body.paths).toHaveProperty('/api/health');
  });
});
