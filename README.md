# TouchTel / Fix Your Phone

Next.js and Node.js storefront for phones, accessories, repairs, and checkout. Customers can place Cash on Pickup, E-Transfer, and card orders. Staff manage catalog, orders, and repairs in the admin panel.

## Stack

- Next.js 16 and React 19 on Node.js
- MySQL or MariaDB with Drizzle
- Files stored on disk under `STORAGE_ROOT`
- Custom customer and admin accounts
- Stripe, E-Transfer, optional Google sign-in, optional Resend email

## Requirements

Node.js 24 LTS is the recommended runtime. Node.js 22.13 or newer also satisfies `package.json`.

## Local development

```sh
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and fill in local values. Do not commit `.env.local`.

## Production

```sh
npm install
npm run db:migrate
npm run db:seed-admin
npm run build
npm start
```

Run the admin seed only for the first owner. Deployment, hosting, backups, and updates are in [DEPLOYMENT.md](DEPLOYMENT.md).

## Checks

```sh
npx tsc --noEmit
npm run test:security
```
