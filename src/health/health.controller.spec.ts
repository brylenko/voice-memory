import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bull';
import { TerminusModule, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { HealthController } from './health.controller.js';
import { EventLoopMonitorService } from './event-loop-monitor.service.js';

async function makeController(opts: { dbUp: boolean; redisUp: boolean | 'hangs' }) {
  const db = {
    pingCheck: jest.fn(() => ({
      withTimeout: () => Promise.resolve({ database: { status: opts.dbUp ? 'up' : 'down' } }),
    })),
  };
  const ping =
    opts.redisUp === 'hangs' ? jest.fn(() => new Promise(() => {}))
      : opts.redisUp ? jest.fn().mockResolvedValue('PONG')
        : jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
  const queue = { client: { ping } };
  const eventLoop = { latest: { p50: 1, p95: 2, p99: 3, max: 4 } };

  const moduleRef = await Test.createTestingModule({
    imports: [TerminusModule.forRoot({ logger: false })],
    controllers: [HealthController],
    providers: [
      { provide: getQueueToken('audio-processing'), useValue: queue },
      { provide: EventLoopMonitorService, useValue: eventLoop },
    ],
  })
    .overrideProvider(TypeOrmHealthIndicator)
    .useValue(db)
    .compile();

  return moduleRef.get(HealthController);
}

describe('HealthController', () => {
  it('reports ok with db, redis and event-loop details when everything is up', async () => {
    const controller = await makeController({ dbUp: true, redisUp: true });

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.info).toMatchObject({
      database: { status: 'up' },
      redis: { status: 'up' },
      eventLoop: { status: 'up', p50: 1, p95: 2, p99: 3, max: 4 },
    });
  });

  it('fails with 503 and names redis when Redis does not answer', async () => {
    const controller = await makeController({ dbUp: true, redisUp: false });

    const err = await controller.check().catch((e) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err.getResponse().error).toMatchObject({ redis: { status: 'down', message: 'ECONNREFUSED' } });
  });

  it('fails with 503 instead of hanging when the Redis ping never settles', async () => {
    const controller = await makeController({ dbUp: true, redisUp: 'hangs' });

    const err = await controller.check().catch((e) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err.getResponse().error).toMatchObject({ redis: { status: 'down', message: 'timeout of 1500ms exceeded' } });
  });

  it('fails with 503 when the database is down', async () => {
    const controller = await makeController({ dbUp: false, redisUp: true });

    const err = await controller.check().catch((e) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err.getResponse().error).toEqual({ database: { status: 'down' } });
  });
});
