import { MemoryController } from '../../../src/memory/memory.controller.ts';

function setup() {
  const days = { getDay: jest.fn().mockResolvedValue({ items: [] }) };
  const users = { resolve: jest.fn().mockResolvedValue({ id: 'u1' }) };
  const ai = { status: jest.fn().mockReturnValue({ available: true, retryAfterSeconds: 0 }) };
  const probe = { ensureFresh: jest.fn().mockResolvedValue(undefined) };
  return { days, users, ai, probe, controller: new MemoryController(days as never, users as never, ai as never, probe as never) };
}

describe('MemoryController', () => {
  it('refreshes the quota probe before reporting AI status', async () => {
    const { ai, probe, controller } = setup();

    await expect(controller.status()).resolves.toEqual({ ai: { available: true, retryAfterSeconds: 0 } });
    expect(probe.ensureFresh.mock.invocationCallOrder[0]).toBeLessThan(ai.status.mock.invocationCallOrder[0]);
  });

  it("returns the day for the device's user", async () => {
    const { days, users, controller } = setup();
    const query = { date: '2026-11-05', tzOffsetMinutes: 120 };

    await controller.day(query as never, { deviceSerial: 'SN1' } as never);

    expect(users.resolve).toHaveBeenCalledWith('SN1');
    expect(days.getDay).toHaveBeenCalledWith('u1', query);
  });
});
