const env = { DB_HOST: 'db.internal', DB_PORT: '6543', DB_USER: 'u', DB_PASSWORD: 'p', DB_NAME: 'n' };
const saved = { ...process.env };
Object.assign(process.env, env);
const { dataSource } = await import('../../src/data-source.ts');
process.env = saved; // other specs in this worker must not see these

describe('dataSource', () => {
  it('connects with the DB_* environment', () => {
    expect(dataSource.options).toMatchObject({
      type: 'postgres', host: 'db.internal', port: 6543, username: 'u', password: 'p', database: 'n',
    });
  });

  it('runs the compiled migrations', () => {
    expect(dataSource.options.migrations).toEqual(['dist/database/migrations/*.js']);
  });

  it('knows every entity the migrations touch', () => {
    const names = (dataSource.options.entities as Array<{ name: string }>).map((e) => e.name);
    expect(names).toEqual(['AudioTrackEntity', 'AudioChunkEntity', 'UserEntity']);
  });
});
