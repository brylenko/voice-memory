import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bull';
import { getDataSourceToken } from '@nestjs/typeorm';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from '../../../src/health/health.controller.ts';
import { EventLoopMonitorService } from '../../../src/health/event-loop-monitor.service.ts';

type Dep = 'up' | 'hangs' | Error;

function pingMock(state: Dep) {
  if (state === 'up') return jest.fn().mockResolvedValue('ok');
  if (state === 'hangs') return jest.fn(() => new Promise(() => {}));
  return jest.fn().mockRejectedValue(state);
}

async function makeController(opts: { db?: Dep; redis?: Dep }) {
  const moduleRef = await Test.createTestingModule({
    imports: [TerminusModule.forRoot({ logger: false })],
    controllers: [HealthController],
    providers: [
      { provide: getDataSourceToken(), useValue: { query: pingMock(opts.db ?? 'up') } },
      { provide: getQueueToken('audio-processing'), useValue: { client: { ping: pingMock(opts.redis ?? 'up') } } },
      { provide: EventLoopMonitorService, useValue: { latest: { p50: 1, p95: 2, p99: 3, max: 4 } } },
    ],
  }).compile();

  return moduleRef.get(HealthController);
}

describe('HealthController', () => {
  it('reports ok with db, redis and event-loop details when everything is up', async () => {
    const controller = await makeController({});

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.info).toMatchObject({
      database: { status: 'up' },
      redis: { status: 'up' },
      eventLoop: { status: 'up', p50: 1, p95: 2, p99: 3, max: 4 },
    });
  });

  it('fails with 503 and names redis when Redis does not answer', async () => {
    const controller = await makeController({ redis: new Error('ECONNREFUSED') });

    const err = await controller.check().catch((e) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err.getResponse().error).toMatchObject({ redis: { status: 'down', message: 'unavailable' } });
  });

  it('fails with 503 instead of hanging when the Redis ping never settles', async () => {
    const controller = await makeController({ redis: 'hangs' });

    const err = await controller.check().catch((e) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(err.getResponse().error).toMatchObject({ redis: { status: 'down', message: 'unavailable' } });
  });

  it('fails with 503 when the database is down', async () => {
    const controller = await makeController({ db: new Error('Connection terminated') });

    const err = await controller.check().catch((e) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(Object.keys(err.getResponse().error)).toEqual(['database']);
  });

  it('keeps driver error text (internal hosts, DB user) out of the public response', async () => {
    const controller = await makeController({
      db: new Error('password authentication failed for user "plaud"'),
      redis: new Error('connect ECONNREFUSED 10.0.0.5:6379'),
    });

    const err = await controller.check().catch((e) => e);

    const body = JSON.stringify(err.getResponse());
    expect(body).not.toContain('10.0.0.5');
    expect(body).not.toContain('plaud');
  });
});
