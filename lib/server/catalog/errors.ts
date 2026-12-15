export class CatalogError extends Error {
  constructor(
    readonly code: string,
    readonly redirectTo: string,
  ) {
    super(code);
  }
}

export function catalogError(code: string, redirectTo: string): never {
  throw new CatalogError(code, redirectTo);
}
