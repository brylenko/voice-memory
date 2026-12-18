/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  // Native ESM (run with --experimental-vm-modules, see the "test" script).
  extensionsToTreatAsEsm: ['.ts'],
  setupFiles: ['<rootDir>/../jest.setup.js'],
  // ts-jest emits './x.js' (rewriteRelativeImportExtensions); on disk the file is './x.ts'.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  transform: { '^.+\\.ts$': ['ts-jest', { useESM: true }] },
  coverageDirectory: '../coverage',
  collectCoverageFrom: ['**/*.ts', '!**/*.spec.ts', '!**/index.ts'],
};
