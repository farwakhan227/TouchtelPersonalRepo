export function affectedRows(result: unknown): number {
  if (Array.isArray(result)) return affectedRows(result[0]);
  if (!result || typeof result !== "object") return 0;
  if ("affectedRows" in result && typeof result.affectedRows === "number") return result.affectedRows;
  if ("rowsAffected" in result && typeof result.rowsAffected === "number") return result.rowsAffected;
  return 0;
}

function errorText(error: unknown): string {
  if (!error || typeof error !== "object") return String(error ?? "");
  const current = error instanceof Error ? error.message : "";
  const errno = "errno" in error && typeof error.errno === "number" ? String(error.errno) : "";
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  const cause = "cause" in error ? errorText(error.cause) : "";
  return `${current} ${code} ${errno} ${cause}`;
}

export function isDuplicateKey(error: unknown, column?: string) {
  const message = errorText(error);
  if (!/duplicate|unique/i.test(message)) return false;
  if (!column) return true;
  return message.toLowerCase().includes(column.toLowerCase());
}

export function isRetryableLock(error: unknown) {
  const message = errorText(error);
  return /\b1213\b|\b1205\b|ER_LOCK_DEADLOCK|ER_LOCK_WAIT_TIMEOUT|deadlock|lock wait timeout/i.test(message);
}
