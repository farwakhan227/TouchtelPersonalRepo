ALTER TABLE `customers` ADD `email_verified_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `payment_provider` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `provider_payment_id` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `payment_currency` text DEFAULT 'CAD' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `orders_provider_payment_id_unique` ON `orders` (`provider_payment_id`);--> statement-breakpoint
CREATE TABLE `customer_email_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `customer_email_verifications_token_hash_unique` ON `customer_email_verifications` (`token_hash`);--> statement-breakpoint
CREATE INDEX `customer_email_verifications_customer_id_idx` ON `customer_email_verifications` (`customer_id`);
