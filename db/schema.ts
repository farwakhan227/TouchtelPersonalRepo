import { boolean, check, index, int, mediumtext, mysqlTable, text, varchar } from "drizzle-orm/mysql-core";
import { sql } from 'drizzle-orm';
import type { RepairStatus } from "@/lib/repairs/status";

/**
 * MySQL / MariaDB schema. Timestamps stay UTC ISO-8601 strings so existing
 * lexical comparisons (expires_at > now, sessions, rate limits) keep working.
 * There is no SQL CURRENT_TIMESTAMP default on these columns.
 * Money stays integer millicents (1 dollar = 1000). Stock stays integers.
 */

const ID = { length: 80 } as const;
const ISO = { length: 32 } as const;

function iso(name: string) {
  return varchar(name, ISO).notNull().$defaultFn(() => new Date().toISOString());
}

export const adminRoles = ["owner", "admin", "staff"] as const;
export type AdminRole = (typeof adminRoles)[number];

export const admins = mysqlTable("admins", {
  id: varchar("id", ID).primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  email: varchar("email", { length: 180 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  role: varchar("role", { length: 20 }).$type<AdminRole>().notNull().default("staff"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: varchar("last_login_at", ISO),
  createdAt: iso("created_at"),
  updatedAt: iso("updated_at"),
});

export const adminSessions = mysqlTable(
  "admin_sessions",
  {
    id: varchar("id", ID).primaryKey(),
    adminId: varchar("admin_id", ID).notNull().references(() => admins.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_sessions_admin_id_idx").on(table.adminId)],
);

export const adminPasswordResetTokens = mysqlTable(
  "admin_password_reset_tokens",
  {
    id: varchar("id", ID).primaryKey(),
    adminId: varchar("admin_id", ID).notNull().references(() => admins.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    usedAt: varchar("used_at", ISO),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_password_reset_tokens_admin_id_idx").on(table.adminId)],
);

/** One-time email code that authorizes a logged-in administrator to set a new password. */
/** Email code checked after a correct admin password, before a session is created. */
export const adminLoginCodes = mysqlTable(
  "admin_login_codes",
  {
    id: varchar("id", ID).primaryKey(),
    adminId: varchar("admin_id", ID).notNull().references(() => admins.id, { onDelete: "cascade" }),
    challengeHash: varchar("challenge_hash", { length: 64 }).notNull().unique(),
    codeHash: varchar("code_hash", { length: 255 }).notNull(),
    nextPath: varchar("next_path", { length: 255 }),
    attempts: int("attempts").notNull().default(0),
    sentAt: varchar("sent_at", ISO).notNull(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_login_codes_admin_id_idx").on(table.adminId)],
);

export const adminPasswordOtps = mysqlTable(
  "admin_password_otps",
  {
    id: varchar("id", ID).primaryKey(),
    adminId: varchar("admin_id", ID).notNull().references(() => admins.id, { onDelete: "cascade" }),
    codeHash: varchar("code_hash", { length: 255 }).notNull(),
    proofHash: varchar("proof_hash", { length: 64 }).unique(),
    attempts: int("attempts").notNull().default(0),
    expiresAt: varchar("expires_at", ISO).notNull(),
    verifiedAt: varchar("verified_at", ISO),
    usedAt: varchar("used_at", ISO),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_password_otps_admin_id_idx").on(table.adminId)],
);

export const adminEmailChangeTokens = mysqlTable(
  "admin_email_change_tokens",
  {
    id: varchar("id", ID).primaryKey(),
    adminId: varchar("admin_id", ID).notNull().references(() => admins.id, { onDelete: "cascade" }),
    newEmail: varchar("new_email", { length: 180 }).notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    usedAt: varchar("used_at", ISO),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_email_change_tokens_admin_id_idx").on(table.adminId)],
);

export const adminSecurityEvents = mysqlTable(
  "admin_security_events",
  {
    id: varchar("id", ID).primaryKey(),
    adminId: varchar("admin_id", ID).notNull().references(() => admins.id, { onDelete: "cascade" }),
    event: varchar("event", { length: 80 }).notNull(),
    targetAdminId: varchar("target_admin_id", ID),
    targetInviteId: varchar("target_invite_id", ID),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_security_events_admin_id_idx").on(table.adminId)],
);

export const adminRateLimits = mysqlTable(
  "admin_rate_limits",
  {
    id: varchar("id", ID).primaryKey(),
    action: varchar("action", { length: 40 }).notNull(),
    subjectHash: varchar("subject_hash", { length: 64 }).notNull(),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_rate_limits_lookup_idx").on(table.action, table.subjectHash, table.createdAt)],
);

export const assignableAdminRoles = ["admin", "staff"] as const;
export type AssignableAdminRole = (typeof assignableAdminRoles)[number];

export const adminInvitations = mysqlTable(
  "admin_invitations",
  {
    id: varchar("id", ID).primaryKey(),
    email: varchar("email", { length: 180 }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    role: varchar("role", { length: 20 }).$type<AssignableAdminRole>().notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    acceptedAt: varchar("accepted_at", ISO),
    revokedAt: varchar("revoked_at", ISO),
    invitedByAdminId: varchar("invited_by_admin_id", ID).notNull().references(() => admins.id, { onDelete: "no action" }),
    createdAt: iso("created_at"),
  },
  (table) => [index("admin_invitations_email_idx").on(table.email)],
);

export const customers = mysqlTable("customers", {
  id: varchar("id", ID).primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  email: varchar("email", { length: 180 }).notNull().unique(),
  phone: varchar("phone", { length: 40 }),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  googleSub: varchar("google_sub", { length: 255 }).unique(),
  emailVerifiedAt: varchar("email_verified_at", ISO),
  active: boolean("active").notNull().default(true),
  street: varchar("street", { length: 200 }),
  unit: varchar("unit", { length: 80 }),
  city: varchar("city", { length: 80 }),
  region: varchar("region", { length: 80 }),
  postalCode: varchar("postal_code", { length: 20 }),
  country: varchar("country", { length: 80 }),
  createdAt: iso("created_at"),
  updatedAt: iso("updated_at"),
});

/** In-store customers. Login accounts stay in customers; these records do not get a password. */
export const storeCustomers = mysqlTable(
  "store_customers",
  {
    id: varchar("id", ID).primaryKey(),
    name: varchar("name", { length: 200 }).notNull(),
    phone: varchar("phone", { length: 40 }),
    email: varchar("email", { length: 180 }),
    createdAt: iso("created_at"),
    updatedAt: iso("updated_at"),
  },
  (table) => [
    index("store_customers_name_idx").on(table.name),
    index("store_customers_phone_idx").on(table.phone),
    index("store_customers_email_idx").on(table.email),
  ],
);

export const customerSessions = mysqlTable(
  "customer_sessions",
  {
    id: varchar("id", ID).primaryKey(),
    customerId: varchar("customer_id", ID).notNull().references(() => customers.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    createdAt: iso("created_at"),
  },
  (table) => [index("customer_sessions_customer_id_idx").on(table.customerId)],
);

export const customerEmailVerifications = mysqlTable(
  "customer_email_verifications",
  {
    id: varchar("id", ID).primaryKey(),
    customerId: varchar("customer_id", ID).notNull().references(() => customers.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    usedAt: varchar("used_at", ISO),
    createdAt: iso("created_at"),
  },
  (table) => [index("customer_email_verifications_customer_id_idx").on(table.customerId)],
);

/** One-time email code that authorizes a logged-in customer to set a new password. */
export const customerPasswordOtps = mysqlTable(
  "customer_password_otps",
  {
    id: varchar("id", ID).primaryKey(),
    customerId: varchar("customer_id", ID).notNull().references(() => customers.id, { onDelete: "cascade" }),
    codeHash: varchar("code_hash", { length: 255 }).notNull(),
    proofHash: varchar("proof_hash", { length: 64 }).unique(),
    attempts: int("attempts").notNull().default(0),
    expiresAt: varchar("expires_at", ISO).notNull(),
    verifiedAt: varchar("verified_at", ISO),
    usedAt: varchar("used_at", ISO),
    createdAt: iso("created_at"),
  },
  (table) => [index("customer_password_otps_customer_id_idx").on(table.customerId)],
);

export const productConditions = ["new", "used", "open-box", "mint", "refurbished", "for-parts"] as const;
export type ProductCondition = (typeof productConditions)[number];

export const categories = mysqlTable("categories", {
  id: varchar("id", ID).primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 200 }).notNull().unique(),
  imageUrl: varchar("image_url", { length: 500 }),
  sortOrder: int("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: iso("created_at"),
  updatedAt: iso("updated_at"),
  archivedAt: varchar("archived_at", ISO),
});

export const brands = mysqlTable("brands", {
  id: varchar("id", ID).primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 200 }).notNull().unique(),
  active: boolean("active").notNull().default(true),
  createdAt: iso("created_at"),
  updatedAt: iso("updated_at"),
  archivedAt: varchar("archived_at", ISO),
});

export const products = mysqlTable(
  "products",
  {
    id: varchar("id", ID).primaryKey(),
    name: varchar("name", { length: 200 }).notNull(),
    slug: varchar("slug", { length: 200 }).notNull().unique(),
    shortDescription: text("short_description").notNull().$defaultFn(() => ""),
    description: text("description").notNull().$defaultFn(() => ""),
    condition: varchar("condition", { length: 20 }).$type<ProductCondition>().notNull(),
    priceCents: int("price_cents").notNull(),
    taxRate: int("tax_rate").notNull().default(0),
    taxIncluded: boolean("tax_included").notNull().default(false),
    compareAtPriceCents: int("compare_at_price_cents"),
    sku: varchar("sku", { length: 80 }).notNull().unique(),
    device: varchar("device", { length: 120 }),
    supplier: varchar("supplier", { length: 200 }),
    supplierSkus: varchar("supplier_skus", { length: 1000 }),
    upcBarcode: varchar("upc_barcode", { length: 80 }),
    physicalLocation: varchar("physical_location", { length: 200 }),
    warranty: varchar("warranty", { length: 500 }),
    warrantyTimeFrame: varchar("warranty_time_frame", { length: 120 }),
    taxClass: varchar("tax_class", { length: 120 }),
    costPriceCents: int("cost_price_cents"),
    retailPriceCents: int("retail_price_cents"),
    onlinePriceCents: int("online_price_cents"),
    promotionalPriceCents: int("promotional_price_cents"),
    minimumPriceCents: int("minimum_price_cents"),
    commissionAmountCents: int("commission_amount_cents"),
    serialTracking: boolean("serial_tracking"),
    stockWarning: boolean("stock_warning"),
    displayOnPos: boolean("display_on_pos"),
    reorderLevel: int("reorder_level"),
    commissionPercentBps: int("commission_percent_bps"),
    stockQuantity: int("stock_quantity").notNull().default(0),
    trackInventory: boolean("track_inventory").notNull().default(true),
    lowStockThreshold: int("low_stock_threshold").notNull().default(5),
    featured: boolean("featured").notNull().default(false),
    published: boolean("published").notNull().default(false),
    specificationsJson: text("specifications_json").notNull().$defaultFn(() => "{}"),
    categoryId: varchar("category_id", ID).references(() => categories.id, { onDelete: "set null" }),
    brandId: varchar("brand_id", ID).references(() => brands.id, { onDelete: "set null" }),
    createdAt: iso("created_at"),
    updatedAt: iso("updated_at"),
    archivedAt: varchar("archived_at", ISO),
  },
  (table) => [index("products_category_id_idx").on(table.categoryId), index("products_brand_id_idx").on(table.brandId)],
);

export const productImages = mysqlTable(
  "product_images",
  {
    id: varchar("id", ID).primaryKey(),
    productId: varchar("product_id", ID).notNull().references(() => products.id, { onDelete: "cascade" }),
    imageUrl: varchar("image_url", { length: 500 }).notNull(),
    altText: varchar("alt_text", { length: 200 }),
    sortOrder: int("sort_order").notNull().default(0),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: iso("created_at"),
  },
  (table) => [index("product_images_product_id_idx").on(table.productId)],
);

export const inventoryAdjustments = mysqlTable(
  "inventory_adjustments",
  {
    id: varchar("id", ID).primaryKey(),
    productId: varchar("product_id", ID).notNull().references(() => products.id, { onDelete: "cascade" }),
    adminId: varchar("admin_id", ID).references(() => admins.id, { onDelete: "set null" }),
    changeAmount: int("change_amount").notNull(),
    quantityAfter: int("quantity_after").notNull(),
    reason: varchar("reason", { length: 80 }).notNull(),
    note: text("note"),
    createdAt: iso("created_at"),
  },
  (table) => [
    index("inventory_adjustments_product_id_idx").on(table.productId),
    index("inventory_adjustments_admin_id_idx").on(table.adminId),
  ],
);

export const vouchers = mysqlTable("vouchers", {
  id: varchar("id", ID).primaryKey(),
  code: varchar("code", { length: 40 }).notNull().unique(),
  percent: int("percent").notNull(),
  /** Public homepage offer line, e.g. "20% off your first online order". */
  headline: varchar("headline", { length: 120 }),
  applicability: varchar("applicability", { length: 20 }).$type<"all" | "non-sale" | "stacking">().notNull(),
  state: varchar("state", { length: 20 }).$type<"active" | "inactive" | "cancelled">().notNull().default("active"),
  startsAt: varchar("starts_at", ISO).notNull(),
  endsAt: varchar("ends_at", ISO).notNull(),
  createdAt: iso("created_at"),
  updatedAt: iso("updated_at"),
}, table => [
  index("vouchers_active_idx").on(table.state, table.startsAt, table.endsAt),
  check('vouchers_percent_check', sql`${table.percent} BETWEEN 1 AND 99`),
  check('vouchers_dates_check', sql`${table.endsAt} > ${table.startsAt}`),
  check('vouchers_scope_check', sql`${table.applicability} IN ('all', 'non-sale', 'stacking')`),
  check('vouchers_state_check', sql`${table.state} IN ('active', 'inactive', 'cancelled')`),
]);

export const orders = mysqlTable(
  "orders",
  {
    id: varchar("id", ID).primaryKey(),
    orderNumber: varchar("order_number", { length: 20 }).notNull().unique(),
    customerId: varchar("customer_id", ID).references(() => customers.id, { onDelete: "set null" }),
    storeCustomerId: varchar("store_customer_id", ID).references(() => storeCustomers.id, { onDelete: "set null" }),
    customerName: varchar("customer_name", { length: 200 }).notNull(),
    customerEmail: varchar("customer_email", { length: 180 }).notNull(),
    customerPhone: varchar("customer_phone", { length: 40 }).notNull(),
    addressLine1: varchar("address_line_1", { length: 200 }).notNull(),
    addressLine2: varchar("address_line_2", { length: 120 }),
    city: varchar("city", { length: 80 }).notNull(),
    region: varchar("region", { length: 80 }).notNull(),
    postalCode: varchar("postal_code", { length: 20 }).notNull(),
    country: varchar("country", { length: 80 }).notNull(),
    fulfillmentStatus: varchar("fulfillment_status", { length: 20 })
      .$type<"pending" | "confirmed" | "processing" | "ready" | "shipped" | "completed" | "cancelled">()
      .notNull()
      .default("pending"),
    paymentStatus: varchar("payment_status", { length: 20 })
      .$type<"unpaid" | "pending" | "paid" | "refunded" | "failed">()
      .notNull()
      .default("unpaid"),
    paymentMethod: varchar("payment_method", { length: 20 }).$type<"cod" | "card" | "etransfer">().notNull().default("cod"),
    source: varchar("source", { length: 20 }).$type<"online" | "walk-in">().notNull().default("online"),
    paymentProvider: varchar("payment_provider", { length: 40 }),
    providerPaymentId: varchar("provider_payment_id", { length: 255 }).unique(),
    checkoutKey: varchar("checkout_key", { length: 80 }).unique(),
    paymentCurrency: varchar("payment_currency", { length: 3 }).notNull().default("CAD"),
    stripeStatus: varchar("stripe_status", { length: 40 }),
    cardBrand: varchar("card_brand", { length: 40 }),
    cardLast4: varchar("card_last4", { length: 4 }),
    paymentVerifiedAt: varchar("payment_verified_at", ISO),
    paymentPaidAt: varchar("payment_paid_at", ISO),
    subtotalCents: int("subtotal_cents").notNull(),
    deliveryCents: int("delivery_cents").notNull().default(0),
    taxCents: int("tax_cents").notNull().default(0),
    totalCents: int("total_cents").notNull(),
    voucherCode: varchar("voucher_code", { length: 40 }),
    voucherPercent: int("voucher_percent"),
    voucherDiscountCents: int("voucher_discount_cents").notNull().default(0),
    customerNote: text("customer_note"),
    internalNote: text("internal_note"),
    createdAt: iso("created_at"),
    updatedAt: iso("updated_at"),
  },
  (table) => [
    index("orders_customer_id_idx").on(table.customerId),
    index("orders_store_customer_id_idx").on(table.storeCustomerId),
    index("orders_fulfillment_status_idx").on(table.fulfillmentStatus),
    index("orders_payment_status_idx").on(table.paymentStatus),
    index("orders_created_at_idx").on(table.createdAt),
    index("orders_source_idx").on(table.source),
    check("orders_source_check", sql`${table.source} IN ('online', 'walk-in')`),
  ],
);

export const orderItems = mysqlTable(
  "order_items",
  {
    id: varchar("id", ID).primaryKey(),
    orderId: varchar("order_id", ID).notNull().references(() => orders.id, { onDelete: "cascade" }),
    productId: varchar("product_id", ID).references(() => products.id, { onDelete: "set null" }),
    productName: varchar("product_name", { length: 200 }).notNull(),
    sku: varchar("sku", { length: 80 }).notNull(),
    imageUrl: varchar("image_url", { length: 500 }),
    taxRate: int("tax_rate").notNull().default(0),
    taxIncluded: boolean("tax_included").notNull().default(false),
    taxCents: int("tax_cents").notNull().default(0),
    unitPriceCents: int("unit_price_cents").notNull(),
    originalUnitPriceCents: int("original_unit_price_cents"),
    voucherDiscountCents: int("voucher_discount_cents").notNull().default(0),
    trackInventory: boolean("track_inventory").notNull().default(true),
    quantity: int("quantity").notNull(),
    lineTotalCents: int("line_total_cents").notNull(),
  },
  (table) => [index("order_items_order_id_idx").on(table.orderId), index("order_items_product_id_idx").on(table.productId)],
);

export const orderPayments = mysqlTable(
  "order_payments",
  {
    id: varchar("id", ID).primaryKey(),
    orderId: varchar("order_id", ID).notNull().references(() => orders.id, { onDelete: "cascade" }),
    method: varchar("method", { length: 20 }).$type<"cash" | "card" | "etransfer">().notNull(),
    amountCents: int("amount_cents").notNull(),
    providerPaymentId: varchar("provider_payment_id", { length: 255 }),
    note: text("note"),
    createdAt: iso("created_at"),
  },
  (table) => [
    index("order_payments_order_id_idx").on(table.orderId),
    check("order_payments_amount_check", sql`${table.amountCents} > 0`),
    check("order_payments_method_check", sql`${table.method} IN ('cash', 'card', 'etransfer')`),
  ],
);

export const etransferSubmissions = mysqlTable(
  "etransfer_submissions",
  {
    id: varchar("id", ID).primaryKey(),
    orderId: varchar("order_id", ID).notNull().references(() => orders.id, { onDelete: "cascade" }),
    senderName: varchar("sender_name", { length: 200 }).notNull(),
    senderEmail: varchar("sender_email", { length: 180 }),
    amountCents: int("amount_cents").notNull(),
    referenceNumber: varchar("reference_number", { length: 80 }).notNull(),
    transferDate: varchar("transfer_date", { length: 40 }).notNull(),
    proofFilePath: varchar("proof_file_path", { length: 500 }).notNull(),
    customerNote: text("customer_note"),
    reviewStatus: varchar("review_status", { length: 20 }).$type<"submitted" | "approved" | "rejected">().notNull().default("submitted"),
    submittedAt: iso("submitted_at"),
    reviewedByAdminId: varchar("reviewed_by_admin_id", ID).references(() => admins.id, { onDelete: "set null" }),
    reviewedAt: varchar("reviewed_at", ISO),
    reviewNote: text("review_note"),
  },
  (table) => [index("etransfer_submissions_order_id_idx").on(table.orderId)],
);

export const orderAccessGrants = mysqlTable(
  "order_access_grants",
  {
    id: varchar("id", ID).primaryKey(),
    orderId: varchar("order_id", ID).notNull().references(() => orders.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    createdAt: iso("created_at"),
  },
  (table) => [index("order_access_grants_order_id_idx").on(table.orderId)],
);

export const orderStatusHistory = mysqlTable(
  "order_status_history",
  {
    id: varchar("id", ID).primaryKey(),
    orderId: varchar("order_id", ID).notNull().references(() => orders.id, { onDelete: "cascade" }),
    adminId: varchar("admin_id", ID).references(() => admins.id, { onDelete: "set null" }),
    status: varchar("status", { length: 20 })
      .$type<"pending" | "confirmed" | "processing" | "ready" | "shipped" | "completed" | "cancelled">()
      .notNull(),
    note: text("note"),
    createdAt: iso("created_at"),
  },
  (table) => [index("order_status_history_order_id_idx").on(table.orderId)],
);

export const repairBookings = mysqlTable(
  "repair_bookings",
  {
    id: varchar("id", ID).primaryKey(),
    repairNumber: varchar("repair_number", { length: 24 }).notNull().unique(),
    customerId: varchar("customer_id", ID).references(() => customers.id, { onDelete: "set null" }),
    storeCustomerId: varchar("store_customer_id", ID).references(() => storeCustomers.id, { onDelete: "set null" }),
    customerName: varchar("customer_name", { length: 200 }).notNull(),
    customerEmail: varchar("customer_email", { length: 180 }).notNull(),
    customerPhone: varchar("customer_phone", { length: 40 }).notNull(),
    deviceType: varchar("device_type", { length: 80 }).notNull(),
    brand: varchar("brand", { length: 80 }).notNull(),
    model: varchar("model", { length: 120 }).notNull(),
    serialNumber: varchar("serial_number", { length: 120 }),
    serviceType: varchar("service_type", { length: 255 }).notNull(),
    issueDescription: text("issue_description").notNull(),
    urgency: varchar("urgency", { length: 40 }).notNull(),
    preferredDate: varchar("preferred_date", { length: 40 }),
    photoPath: varchar("photo_path", { length: 500 }),
    shippingAddress: text("shipping_address"),
    estimatedCostCents: int("estimated_cost_cents"),
    finalCostCents: int("final_cost_cents"),
    paidDate: varchar("paid_date", { length: 10 }),
    repairCostCents: int("repair_cost_cents"),
    taxMode: varchar("tax_mode", { length: 10 }).$type<"add" | "included" | null>(),
    taxRateBps: int("tax_rate_bps"),
    subtotalCents: int("subtotal_cents"),
    taxCents: int("tax_cents"),
    paymentMode: varchar("payment_mode", { length: 20 }).$type<"cash" | "card" | "etransfer" | "split" | null>(),
    paymentNote: text("payment_note"),
    status: varchar("status", { length: 40 }).$type<RepairStatus>().notNull().default("submitted"),
    source: varchar("source", { length: 20 }).$type<"online" | "walk-in">().notNull().default("online"),
    assignedAdminId: varchar("assigned_admin_id", ID).references(() => admins.id, { onDelete: "set null" }),
    customerNote: text("customer_note"),
    internalNote: text("internal_note"),
    createdAt: iso("created_at"),
    updatedAt: iso("updated_at"),
    completedAt: varchar("completed_at", ISO),
  },
  (table) => [
    index("repair_bookings_customer_id_idx").on(table.customerId),
    index("repair_bookings_store_customer_id_idx").on(table.storeCustomerId),
    index("repair_bookings_status_idx").on(table.status),
    index("repair_bookings_assigned_admin_id_idx").on(table.assignedAdminId),
    index("repair_bookings_created_at_idx").on(table.createdAt),
    index("repair_bookings_source_idx").on(table.source),
    check("repair_bookings_source_check", sql`${table.source} IN ('online', 'walk-in')`),
    check("repair_bookings_payment_mode_check", sql`${table.paymentMode} IS NULL OR ${table.paymentMode} IN ('cash', 'card', 'etransfer', 'split')`),
  ],
);

export const repairPayments = mysqlTable(
  "repair_payments",
  {
    id: varchar("id", ID).primaryKey(),
    repairId: varchar("repair_id", ID).notNull().references(() => repairBookings.id, { onDelete: "cascade" }),
    method: varchar("method", { length: 20 }).$type<"cash" | "card" | "etransfer">().notNull(),
    amountCents: int("amount_cents").notNull(),
    note: text("note"),
    createdAt: iso("created_at"),
  },
  (table) => [
    index("repair_payments_repair_id_idx").on(table.repairId),
    check("repair_payments_amount_check", sql`${table.amountCents} > 0`),
    check("repair_payments_method_check", sql`${table.method} IN ('cash', 'card', 'etransfer')`),
  ],
);

export const repairStatusHistory = mysqlTable(
  "repair_status_history",
  {
    id: varchar("id", ID).primaryKey(),
    repairId: varchar("repair_id", ID).notNull().references(() => repairBookings.id, { onDelete: "cascade" }),
    adminId: varchar("admin_id", ID).references(() => admins.id, { onDelete: "set null" }),
    status: varchar("status", { length: 40 }).$type<RepairStatus>().notNull(),
    customerVisibleNote: text("customer_visible_note"),
    internalNote: text("internal_note"),
    createdAt: iso("created_at"),
  },
  (table) => [index("repair_status_history_repair_id_idx").on(table.repairId)],
);

export const repairAccessGrants = mysqlTable(
  "repair_access_grants",
  {
    id: varchar("id", ID).primaryKey(),
    repairId: varchar("repair_id", ID).notNull().references(() => repairBookings.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: varchar("expires_at", ISO).notNull(),
    createdAt: iso("created_at"),
  },
  (table) => [index("repair_access_grants_repair_id_idx").on(table.repairId)],
);

export const blogPosts = mysqlTable("blog_posts", {
  id: varchar("id", ID).primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 200 }).notNull().unique(),
  category: varchar("category", { length: 80 }).notNull(),
  excerpt: text("excerpt").notNull(),
  imageUrl: varchar("image_url", { length: 500 }),
  bodyHtml: mediumtext("body_html").notNull(),
  published: boolean("published").notNull().default(false),
  publishedAt: varchar("published_at", ISO),
  createdAt: iso("created_at"),
  updatedAt: iso("updated_at"),
});

export const storeSettings = mysqlTable("store_settings", {
  id: int("id").primaryKey(),
  defaultTaxRate: int("default_tax_rate").notNull().default(0),
  freeShippingThresholdCents: int("free_shipping_threshold_cents").notNull().default(50000),
  deliveryFeeCents: int("delivery_fee_cents").notNull().default(10000),
  deliveryRuleEnabled: boolean("delivery_rule_enabled").notNull().default(true),
  salesInvoiceFooter: varchar("sales_invoice_footer", { length: 300 }),
  repairInvoiceFooter: varchar("repair_invoice_footer", { length: 300 }),
});

export const announcementSettings = mysqlTable("announcement_settings", {
  id: int("id").primaryKey(),
  messages: mediumtext("messages").notNull(),
});

/** Single-row cash vault for in-store cash only. */
export const cashVault = mysqlTable("cash_vault", {
  id: int("id").primaryKey(),
  cashCents: int("cash_cents").notNull().default(0),
  updatedAt: iso("updated_at"),
});

export const expenses = mysqlTable(
  "expenses",
  {
    id: varchar("id", ID).primaryKey(),
    expenseDate: varchar("expense_date", { length: 10 }).notNull(),
    type: varchar("type", { length: 120 }).notNull(),
    note: text("note"),
    amountCents: int("amount_cents").notNull(),
    vaultBeforeCents: int("vault_before_cents").notNull(),
    vaultAfterCents: int("vault_after_cents").notNull(),
    /** When true, this expense is subtracted from the totals on the Stats page. */
    deductFromStats: boolean("deduct_from_stats").notNull().default(false),
    /** cash, card, etransfer or split. The three amounts below always add up to amountCents. */
    paymentMethod: varchar("payment_method", { length: 10 }).notNull().default("cash"),
    cashCents: int("cash_cents").notNull().default(0),
    cardCents: int("card_cents").notNull().default(0),
    etransferCents: int("etransfer_cents").notNull().default(0),
    adminId: varchar("admin_id", ID).references(() => admins.id, { onDelete: "set null" }),
    createdAt: iso("created_at"),
    updatedAt: iso("updated_at"),
  },
  (table) => [
    index("expenses_expense_date_idx").on(table.expenseDate),
    check("expenses_amount_check", sql`${table.amountCents} > 0`),
  ],
);
