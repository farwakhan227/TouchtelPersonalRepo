import { assertRuntimeConfig } from "./lib/server/deploy-check";
import { ensureCatalogDefaults } from "./lib/server/catalog/defaults";

export async function registerNodeInstrumentation() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  // Skip startup DB/bootstrap checks during local development
  if (process.env.NODE_ENV !== "production") return;

  await assertRuntimeConfig();
  await ensureCatalogDefaults();
}