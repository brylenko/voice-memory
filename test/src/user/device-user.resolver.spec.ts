import { DeviceUserResolver } from '../../../src/user/device-user.resolver.ts';

function setup(opts: { inserted: boolean; freeTracksUsed?: number; config?: Record<string, unknown> }) {
  const repo = {
    manager: { query: jest.fn().mockResolvedValue(opts.inserted ? [{ id: 'new-user' }] : []) },
    findOneByOrFail: jest.fn().mockResolvedValue({ id: 'old-user', freeTracksUsed: opts.freeTracksUsed ?? 0 }),
  };
  const config = { get: (k: string) => opts.config?.[k] };
  return { repo, resolver: new DeviceUserResolver(repo as never, config as never) };
}

describe('DeviceUserResolver', () => {
  it('creates a user on first contact with a fresh quota', async () => {
    const { repo, resolver } = setup({ inserted: true, config: { 'payment.required': true, 'payment.freeTracksLimit': 1 } });

    await expect(resolver.resolve('SN-1234')).resolves.toEqual({ id: 'new-user', blocked: false });
    expect(repo.manager.query.mock.calls[0][1]).toEqual(['SN-1234']);
    expect(repo.findOneByOrFail).not.toHaveBeenCalled();
  });

  it('blocks an existing user over the limit when payment is required', async () => {
    const { resolver } = setup({ inserted: false, freeTracksUsed: 10, config: { 'payment.required': true } });

    await expect(resolver.resolve('SN')).resolves.toEqual({ id: 'old-user', blocked: true });
  });

  it('does not block over the limit while payment is off', async () => {
    const { resolver } = setup({ inserted: false, freeTracksUsed: 50 });

    await expect(resolver.resolve('SN')).resolves.toEqual({ id: 'old-user', blocked: false });
  });

  it('treats a limit of 0 as unlimited', async () => {
    const { resolver } = setup({ inserted: false, freeTracksUsed: 50, config: { 'payment.required': true, 'payment.freeTracksLimit': 0 } });

    await expect(resolver.resolve('SN')).resolves.toMatchObject({ blocked: false });
  });

  it('exposes the payment URL', () => {
    expect(setup({ inserted: true, config: { 'payment.url': 'https://pay' } }).resolver.paymentUrl).toBe('https://pay');
  });
});
