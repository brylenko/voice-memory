// Under native ESM Jest no longer injects the `jest` object as a global.
// Restore it so specs keep using `jest.fn()` with @types/jest typings.
globalThis.jest = import.meta.jest;

// jest.mock() is not hoisted above ESM imports: the spec would quietly run against
// the real module. Fail loudly instead.
globalThis.jest.mock = (moduleName) => {
  throw new Error(
    `jest.mock('${moduleName}') does not work under native ESM. ` +
      "Use `import { jest } from '@jest/globals'`, `jest.unstable_mockModule()` and then `await import()` " +
      '(see local-disk-storage.adapter.spec.ts).',
  );
};
