import { getPool } from "@/db/connection";
import { stripeConfig } from "@/lib/server/payments/config";
import { configuredAppOrigin } from "@/lib/server/public-url";
import { storageRoot } from "@/lib/server/storage";

/**
 * Checks configuration when the Node server starts.
 * Stripe pair mismatches fail in every environment.
 * Production also requires HTTPS APP_URL, STORAGE_ROOT, and a reachable database.
 */
export async function assertRuntimeConfig() {
  try {
    stripeConfig();
    if (process.env.NODE_ENV !== "production") return;
    if (!configuredAppOrigin()) throw new Error("APP_URL is required in production.");
    storageRoot();
    await getPool().query("SELECT 1");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Runtime configuration is invalid.");
    throw error;
  }
}
