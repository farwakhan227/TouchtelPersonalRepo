// Leftover fail-closed stub. The Next.js runtime does not call Wrangler.
// MySQL migrations and seeds use npm run db:migrate, db:seed-admin, and db:seed-catalog.
export function runWrangler() {
  const output = "Wrangler is not part of the Next.js runtime. Use npm run db:migrate for MySQL.";
  console.error(output);
  return Promise.resolve({ code: 1, output });
}
