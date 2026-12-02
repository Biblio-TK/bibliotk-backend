import request from 'supertest';
import { createE2eApp, type E2eContext } from './e2e-helpers';

interface HealthCheckPayload {
  status: string;
  database: string;
  timestamp: string;
}

describe('AppController (e2e)', () => {
  let ctx: E2eContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('GET / debe responder 200 con saludo base', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get('/')
      .expect(200);

    expect(response.text).toBe('Hello World!');
  });

  it('GET /health debe responder 200 con conectividad activa a PostgreSQL', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get('/health')
      .expect(200);

    const body = response.body as HealthCheckPayload;
    expect(body.status).toBe('ok');
    expect(body.database).toBe('up');
    expect(typeof body.timestamp).toBe('string');
  });
});
