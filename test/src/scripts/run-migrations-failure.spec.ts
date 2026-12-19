// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';

jest.unstable_mockModule('../../../src/data-source.ts', () => ({
  dataSource: { initialize: jest.fn<() => Promise<void>>().mockRejectedValue(new Error('ECONNREFUSED')) },
}));

describe('run-migrations script, database down', () => {
  it('exits 1 so the container does not start the server', async () => {
    const exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await import('../../../src/scripts/run-migrations.ts');
    await new Promise((r) => setImmediate(r));

    expect(exit).toHaveBeenCalledWith(1);
  });
});
