# Deployment

TouchTel / Fix Your Phone runs as a normal Next.js Node.js application. It does not need Cloudflare, Wrangler, Vinext, Vercel, or Supabase.

Copy names from `.env.example`. Put real values only in the host environment or an uncommitted `.env.local`. Never commit passwords, API keys, or database dumps.

## 1. Architecture

- Next.js server routes handle the storefront, checkout, admin, and customer accounts.
- MySQL or MariaDB stores catalog, orders, payments, repairs, and sessions.
- `STORAGE_ROOT` stores product images, repair photos, and E-Transfer proofs on disk.
- Stripe and E-Transfer are optional payment methods. Google sign-in and SMTP email are optional.
- `npm start` serves the production build. A reverse proxy can terminate HTTPS in front of it.

## 2. Requirements

- Node.js 24 LTS. Node.js 22.13 or newer also satisfies `package.json`.
- npm
- MySQL 8 or MariaDB with `utf8mb4`
- A persistent disk directory for uploads
- HTTPS on the public site

Commands:

```sh
npm install
npm run db:migrate
npm run db:seed-admin
npm run build
npm start
```

`npm run dev` is for local development. `npm run test:security` runs the MySQL security suite and must point at a database whose name ends with `_test`.

## 3. Environment variables

The host environment wins over `.env` and `.env.local`.

| Name | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Yes in production | `production` when serving the built app. `npm start` sets this. |
| `APP_URL` | Yes in production | Public HTTPS origin, such as `https://www.touchtel.ca`. No username, password, or trailing path. |
| `DB_HOST` | Yes | Database host. |
| `DB_PORT` | No | Defaults to `3306`. |
| `DB_NAME` | Yes | Database name. |
| `DB_USER` | Yes | Database user. |
| `DB_PASSWORD` | Yes | Database password. An empty password is allowed only if the server permits it. |
| `DB_POOL_SIZE` | No | Integer from 1 to 100. Defaults to 10. |
| `DATABASE_URL` | No | Used only when `DB_HOST` is unset. Prefer the `DB_*` variables. |
| `STORAGE_ROOT` | Yes in production | Absolute path to the persistent upload directory. |
| `STRIPE_PUBLISHABLE_KEY` | For card payments | `pk_test_...` or `pk_live_...`. Safe to expose to the browser. |
| `STRIPE_SECRET_KEY` | For card payments | Matching `sk_test_...` or `sk_live_...`. Server only. |
| `ETRANSFER_BUSINESS_NAME` | For E-Transfer | Name shown in payment instructions. 2–80 characters. |
| `ETRANSFER_EMAIL` | For E-Transfer | Address shown to customers. |
| `GOOGLE_CLIENT_ID` | For Google sign-in | OAuth client id. |
| `GOOGLE_CLIENT_SECRET` | For Google sign-in | OAuth client secret. Server only. |
| `SMTP_HOST` | For email | SMTP server. Defaults to `smtp.titan.email`. |
| `SMTP_PORT` | For email | Defaults to `465` (SSL). |
| `SMTP_USER` | For email | Full mailbox address used to sign in. |
| `SMTP_PASSWORD` | For email | Mailbox password. Server only. |
| `EMAIL_FROM` | For email | From address, for example `TouchTel <support@touchtel.ca>`. Must belong to the mailbox. |
| `ADMIN_RECOVERY_EMAIL` | For admin recovery | Mailbox that receives admin recovery messages. |
| `ADMIN_NAME` | First seed only | Owner display name. |
| `ADMIN_EMAIL` | First seed only | Owner sign-in email. |
| `ADMIN_PASSWORD` | First seed only | At least 10 characters. Remove it after seeding. |

Leave Stripe, E-Transfer, Google, or the SMTP email settings empty to keep that feature off. A Stripe pair that mixes test and live keys stops the server.

## 4. Local production test

Use a test database and test Stripe keys.

```sh
npm install
npm run db:migrate
npm run build
npm start
```

Set `APP_URL` to an HTTPS origin before starting in production mode. Set `STORAGE_ROOT` to a directory that survives restarts. Open the site and a product image URL under `/media/products/`. No Wrangler or Vinext process is involved.

Do not point this test at the production database.

## 5. Database setup

1. Create a database with `utf8mb4`.
2. Create a user that can reach it from the application host.
3. Grant only that database. Migration needs `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `INDEX`, and `REFERENCES`. The running app needs `SELECT`, `INSERT`, `UPDATE`, and `DELETE`. One user may hold both sets.
4. Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`.
5. Apply migrations:

```sh
npm run db:migrate
```

6. On the first deployment, create the owner:

```sh
npm run db:seed-admin
```

Example SQL for a VPS. Replace the names and password. Do not reuse this password.

```sql
CREATE DATABASE touchtel CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'touchtel'@'localhost' IDENTIFIED BY 'choose-a-long-password';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
  ON touchtel.* TO 'touchtel'@'localhost';
FLUSH PRIVILEGES;
```

Migration order:

1. `0000_mysql_baseline`
2. `0001_guest_grant_expiry`
3. `0002_checkout_key`

Do not edit those files. `npm run db:generate` is for development. A clean tree reports no schema changes.

## 6. Storage setup

`STORAGE_ROOT` is the permanent upload root. Production refuses to start without it. Development falls back to `./storage` only when `NODE_ENV` is not `production`.

Use a path outside the directory that a deploy replaces, for example:

```text
/home/USER/touchtel-storage
```

The host may give you a different persistent path. Use that path if it survives restarts and deploys.

```text
STORAGE_ROOT/
  products/
  repairs/
  etransfer-proofs/
```

- The Node process must be able to create and read files there.
- Do not put this directory inside `public/`.
- Do not delete it when updating the application.
- Product images are served only through `/media/products/[filename]`.
- Repair photos and E-Transfer proofs are private. The application checks the customer, guest grant, or staff permission before reading them.

## 7. First production deployment

1. Put the repository on the server. Do not upload `.env.local`, `node_modules`, or `.next`.
2. Select Node.js 24 LTS, or another release that is 22.13 or newer.
3. Set the environment variables from section 3.
4. Create the database and user.
5. Create `STORAGE_ROOT` and grant the app user read/write access.
6. `npm install`
7. `npm run db:migrate`
8. `npm run db:seed-admin`
9. Remove `ADMIN_PASSWORD` from the environment after the owner exists.
10. `npm run build`
11. `npm start`
12. Point the domain at the Node process, with HTTPS in front of it.
13. Set `APP_URL` to the final `https://` origin and restart.

Pass the admin password into the seed command without leaving it in shell history when the host allows that, for example by reading it from a prompt into the environment for that one command. Do not write it into a committed file.

## 8. Hostinger

Hostinger Node.js hosting can run this app when the plan keeps a Node process running and provides MySQL. Panel labels change, so use the host’s current Node.js and database screens rather than a fixed click path.

1. Upload the project or connect the Git repository where the plan supports it.
2. Select a Node.js LTS release. Prefer Node.js 24. The minimum is 22.13.
3. Set the application root to this project, not a `public_html` folder by itself.
4. Add the environment variables.
5. Create a MySQL database and user in the hosting panel. Use the host name, database name, user, and password the panel shows. `DB_HOST` is often `localhost` on this kind of plan. Use the port the panel shows, usually `3306`.
6. Set `STORAGE_ROOT` to a persistent directory outside the folder Hostinger replaces on deploy.
7. Run `npm install`, then `npm run db:migrate`, then `npm run db:seed-admin` once.
8. Run `npm run build`.
9. Start with `npm start`. If the panel has its own start command, set that command to `npm start`.
10. Connect the domain and enable HTTPS.
11. Set `APP_URL` to the final HTTPS origin, including `www` if that is the canonical host.
12. Restart after any environment change.

## 9. Bluehost and a VPS

### Case A — the plan runs a persistent Node.js process

Use the same sequence as Hostinger: Node.js 24 LTS (22.13 or newer is accepted), MySQL, environment variables, `npm install`, `npm run db:migrate`, one admin seed, `npm run build`, and `npm start`. Put uploads in a persistent `STORAGE_ROOT`. Put HTTPS in front of the Node port.

### Case B — the plan is only PHP or cPanel static hosting

This application cannot be deployed as files in `public_html`. Checkout, sign-in, MySQL, Stripe, and private uploads all run in the Node server. Use a Bluehost product that runs Node.js, a Bluehost VPS, or another Node host. Do not convert the app to PHP.

### Generic Linux VPS

1. Install Node.js 24 LTS, or 22.13 or newer, and MySQL or MariaDB.
2. Create the database, user, and `STORAGE_ROOT` as above.
3. Clone or upload the release.
4. Export the environment variables for the service user.
5. `npm install`, `npm run db:migrate`, `npm run db:seed-admin` once, `npm run build`.
6. Keep the process running with a system service. systemd is a typical choice. PM2 is another option. The app does not require either one.
7. Point a reverse proxy such as nginx or Caddy at the Node port if the host is not already doing that.
8. Terminate HTTPS at the proxy or the host’s load balancer.
9. Set `APP_URL` to that HTTPS origin and restart.

`npm start` listens on port `3000` unless `PORT` is set. The proxy should forward to that port.

## 10. Stripe

No code change is required to move from test to live.

Test:

```text
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_SECRET_KEY=sk_test_...
```

Live:

```text
STRIPE_PUBLISHABLE_KEY=pk_live_...
STRIPE_SECRET_KEY=sk_live_...
```

The server rejects `pk_live` with `sk_test`, `pk_test` with `sk_live`, and a single key without its pair. Both keys empty disables card checkout. The publishable key is sent to the browser. The secret key is read only on the server. Restart after changing keys.

This repository does not require a Stripe webhook for the current card flow. Do not add live keys to the repo, and do not run a live charge while verifying a deploy.

## 11. Google OAuth

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `APP_URL`. In Google’s OAuth client, add this authorized redirect URI:

```text
https://www.touchtel.ca/api/customer/google/callback
```

Replace the origin with the real `APP_URL`. The path is `/api/customer/google/callback`. If either Google variable is empty, Google sign-in stays unavailable.

## 12. Email (SMTP)

The app sends mail through SMTP with nodemailer (Resend is not used). Set `SMTP_USER`, `SMTP_PASSWORD`, and `EMAIL_FROM`. `SMTP_HOST` and `SMTP_PORT` default to `smtp.titan.email` and `465`. `EMAIL_FROM` must be an address on the same mailbox or domain as `SMTP_USER`. `ADMIN_RECOVERY_EMAIL` is the mailbox for admin recovery.

If the password contains `#`, `$`, spaces, or quotes, wrap the value in double quotes in the env file. Restart the Node process after changing any env value.

To test on the server, run `npm run email:test -- you@example.com`. It checks the SMTP login, sends one message, and prints the exact error if it fails. The app also logs `Email not configured: ...` or `Email was not accepted { code, responseCode, response }` to the process log.

Production verification, password reset, and staff invite links are emailed only when SMTP is configured. In development, a missing mail setup can show a preview link. Production does not send that preview. Customer repair-status notices use the same SMTP settings.

## 13. Backups

Back up both of these. A database dump alone is not enough.

- The MySQL database
- The whole `STORAGE_ROOT` directory

The disk backup contains product images, repair photos, and E-Transfer proofs. Proofs and repair photos are private. Keep backup copies access-controlled. There is no cloud backup client in this app.

## 14. Updating an existing deployment

1. Back up the database and `STORAGE_ROOT`.
2. Upload or pull the new release. Do not delete `STORAGE_ROOT` or the database.
3. `npm install`
4. `npm run db:migrate` before the new build starts serving.
5. `npm run build`
6. Restart the Node process.

Do not run `db:seed-admin` on an update. An owner already exists, so the seed makes no changes, but it still requires `ADMIN_PASSWORD` to be present.

## 15. Rollback

1. Stop the new process.
2. Restore the previous application release.
3. Restore the database only if the new migration cannot stay in place. Prefer restoring a backup taken immediately before that migration.
4. Leave `STORAGE_ROOT` in place unless the release also changed files on disk. Restore the storage backup if files were damaged.
5. `npm install` and `npm run build` for the restored release, then start it.
6. Point `APP_URL` and the proxy back at the restored site if those changed.

Do not drop the production database as a rollback step.

## 16. Troubleshooting

- The process exits at startup with an `APP_URL` error: set `APP_URL` to the HTTPS origin with no path, then restart.
- `STORAGE_ROOT is required in production`: set a persistent absolute path and restart.
- `Stripe keys must be a matching pair`: set both test keys or both live keys. Do not mix them.
- Card checkout is missing: both Stripe keys are empty, so the method is off.
- E-Transfer is missing: `ETRANSFER_EMAIL` or `ETRANSFER_BUSINESS_NAME` is empty or invalid, so the method is off.
- Google sign-in fails: the redirect URI in Google must match `{APP_URL}/api/customer/google/callback`.
- Mail links are not sent: run `npm run email:test -- you@example.com` on the server and read the error. Check `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, and that the host allows outbound port 465.
- Database errors at startup: check `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and that the user can reach that database.
- Uploads disappear after a deploy: `STORAGE_ROOT` points inside a directory the deploy replaced. Move it outside that directory and restart.

## 17. Production checklist

- Node.js is 24 LTS, or at least 22.13.
- `APP_URL` is the final `https://` origin.
- Database user is limited to the application database.
- Migrations have been applied, including `0002_checkout_key`.
- The first owner was seeded once, and `ADMIN_PASSWORD` is no longer in the environment.
- `STORAGE_ROOT` is persistent, writable, and outside the deploy directory.
- Stripe is either unset or a matching test or live pair. The secret key is not in client code.
- E-Transfer, Google, and SMTP email are either complete or intentionally empty.
- HTTPS is on, and the domain reaches `npm start`.
- A database backup and a `STORAGE_ROOT` backup exist.
- The site was not started with Wrangler, Vinext, or a Cloudflare Worker.
