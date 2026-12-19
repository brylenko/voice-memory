import { MockBalanceCheckerAdapter } from '../../../../src/billing/adapters/mock-balance-checker.adapter.ts';

describe('MockBalanceCheckerAdapter', () => {
  it('always reports 999 minutes', async () => {
    await expect(new MockBalanceCheckerAdapter().getRemainingMinutes('u1')).resolves.toBe(999);
  });

  it('only logs consumption, so the balance never goes down', async () => {
    const adapter = new MockBalanceCheckerAdapter();

    await adapter.consumeMinutes('u1', 5);

    await expect(adapter.getRemainingMinutes('u1')).resolves.toBe(999);
  });
});
