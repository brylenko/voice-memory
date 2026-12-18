// Imported, not the global from jest.setup.js: @types/jest lacks unstable_mockModule.
import { jest } from '@jest/globals';

const dataSource = {
  initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  runMigrations: jest.fn<() => Promise<Array<{ name: string }>>>(),
  destroy: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
};
jest.unstable_mockModule('../../../src/data-source.ts', () => ({ dataSource }));

const flush = () => new Promise((r) => setImmediate(r));

describe('run-migrations script', () => {
  it('applies pending migrations, reports them and closes the connection', async () => {
    dataSource.runMigrations.mockResolvedValue([{ name: 'OutboxSchema1700000000013' }]);
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    await import('../../../src/scripts/run-migrations.ts');
    await flush();

    expect(dataSource.initialize).toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('Applied 1 migration(s): OutboxSchema1700000000013');
    expect(dataSource.destroy).toHaveBeenCalled();
  });
});
