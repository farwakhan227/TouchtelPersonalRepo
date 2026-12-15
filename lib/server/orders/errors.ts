export class OrderError extends Error {
  constructor(readonly code: string, readonly totalCents?: number) {
    super(code);
  }
}
