import 'reflect-metadata';

type Provider = { provide?: unknown; useClass?: unknown; useFactory?: (...args: never[]) => unknown; inject?: unknown[] };

/** The provider a Nest module declares for `token`, read from its @Module metadata (nothing is instantiated). */
export function providerFor(module: object, token: symbol): Provider {
  const providers = (Reflect.getMetadata('providers', module) ?? []) as Provider[];
  const found = providers.find((p) => p.provide === token);
  if (!found) throw new Error(`${String(token)} is not provided by ${(module as { name?: string }).name}`);
  return found;
}
