/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  // Specs live in test/, mirroring src/: test/src/queue/x.spec.ts tests src/queue/x.ts.
  rootDir: '.',
  roots: ['<rootDir>/test'],
  testRegex: '.*\\.spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  // Native ESM (run with --experimental-vm-modules, see the "test" script).
  extensionsToTreatAsEsm: ['.ts'],
  setupFiles: ['<rootDir>/jest.setup.js'],
  // ts-jest emits './x.js' (rewriteRelativeImportExtensions); on disk the file is './x.ts'.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  transform: { '^.+\\.ts$': ['ts-jest', { useESM: true }] },
  coverageDirectory: 'coverage',
  // json-summary feeds the sdlc verify coverage gate; the rest are Jest's defaults.
  coverageReporters: ['clover', 'json', 'json-summary', 'lcov', 'text'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/index.ts'],
};
