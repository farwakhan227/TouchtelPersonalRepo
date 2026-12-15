export class CustomerAuthError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "CustomerAuthError";
    this.code = code;
  }
}
