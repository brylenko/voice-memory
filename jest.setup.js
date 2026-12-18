// Under native ESM Jest no longer injects the `jest` object as a global.
// Restore it so specs keep using `jest.fn()` with @types/jest typings.
globalThis.jest = import.meta.jest;
