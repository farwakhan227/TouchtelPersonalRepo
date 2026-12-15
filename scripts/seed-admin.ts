import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { closePool, getPool } from "../db/connection.ts";
import { hashPassword } from "../lib/server/password.ts";

const root = process.cwd();

function loadEnvFile(filename: string) {
  const path = resolve(root, filename);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === "") process.env[key] = value;
  }
}

function requireEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}. Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD before seeding.`);
    process.exit(1);
  }
  return value;
}

loadEnvFile(".env");
loadEnvFile(".env.local");

const name = requireEnv("ADMIN_NAME");
const email = requireEnv("ADMIN_EMAIL").toLowerCase();
const password = requireEnv("ADMIN_PASSWORD");

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("ADMIN_EMAIL must be an email address.");
  process.exit(1);
}
if (password.length < 10) {
  console.error("ADMIN_PASSWORD must be at least 10 characters.");
  process.exit(1);
}

const passwordHash = await hashPassword(password);
const now = new Date().toISOString();

try {
  const pool = getPool();
  const [ownerRows] = await pool.query("SELECT id FROM admins WHERE role = 'owner' LIMIT 1");
  const owner = Array.isArray(ownerRows) ? ownerRows[0] : undefined;
  if (owner) {
    console.log("An owner account already exists. Seed made no changes.");
  } else {
    const [emailRows] = await pool.query("SELECT id FROM admins WHERE email = ? LIMIT 1", [email]);
    const taken = Array.isArray(emailRows) ? emailRows[0] : undefined;
    if (taken) {
      console.error("ADMIN_EMAIL already belongs to an account. Seed made no changes.");
      process.exitCode = 1;
    } else {
      await pool.execute(
        `INSERT INTO admins (id, name, email, password_hash, role, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'owner', 1, ?, ?)`,
        [randomUUID(), name, email, passwordHash, now, now],
      );
      console.log(`Owner account created for ${email}.`);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Owner seed failed.");
  process.exitCode = 1;
} finally {
  await closePool();
}

if (process.exitCode) process.exit(process.exitCode);
