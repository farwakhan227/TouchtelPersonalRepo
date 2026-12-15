export class RepairError extends Error {
  code: string;

  constructor(code: string) {
    super(code);
    this.name = "RepairError";
    this.code = code;
  }
}
