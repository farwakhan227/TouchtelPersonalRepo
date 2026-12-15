CREATE TABLE `vouchers` (
  `id` varchar(80) NOT NULL PRIMARY KEY,
  `code` varchar(40) NOT NULL,
  `percent` int NOT NULL,
  `applicability` varchar(20) NOT NULL,
  `state` varchar(20) NOT NULL DEFAULT 'active',
  `starts_at` varchar(32) NOT NULL,
  `ends_at` varchar(32) NOT NULL,
  `created_at` varchar(32) NOT NULL,
  `updated_at` varchar(32) NOT NULL,
  UNIQUE KEY `vouchers_code_unique` (`code`),
  KEY `vouchers_active_idx` (`state`, `starts_at`, `ends_at`),
  CONSTRAINT `vouchers_percent_check` CHECK (`percent` BETWEEN 1 AND 99),
  CONSTRAINT `vouchers_dates_check` CHECK (`ends_at` > `starts_at`),
  CONSTRAINT `vouchers_scope_check` CHECK (`applicability` IN ('all', 'non-sale', 'stacking')),
  CONSTRAINT `vouchers_state_check` CHECK (`state` IN ('active', 'inactive', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE `orders`
  ADD COLUMN `voucher_code` varchar(40) NULL,
  ADD COLUMN `voucher_percent` int NULL,
  ADD COLUMN `voucher_discount_cents` int NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE `order_items` ADD COLUMN `voucher_discount_cents` int NOT NULL DEFAULT 0;
