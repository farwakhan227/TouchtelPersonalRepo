CREATE TABLE `admin_email_change_tokens` (
	`id` varchar(80) NOT NULL,
	`admin_id` varchar(80) NOT NULL,
	`new_email` varchar(180) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` varchar(32) NOT NULL,
	`used_at` varchar(32),
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_email_change_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_email_change_tokens_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `admin_invitations` (
	`id` varchar(80) NOT NULL,
	`email` varchar(180) NOT NULL,
	`name` varchar(200) NOT NULL,
	`role` varchar(20) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` varchar(32) NOT NULL,
	`accepted_at` varchar(32),
	`revoked_at` varchar(32),
	`invited_by_admin_id` varchar(80) NOT NULL,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_invitations_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_invitations_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `admin_password_reset_tokens` (
	`id` varchar(80) NOT NULL,
	`admin_id` varchar(80) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` varchar(32) NOT NULL,
	`used_at` varchar(32),
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_password_reset_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_password_reset_tokens_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `admin_rate_limits` (
	`id` varchar(80) NOT NULL,
	`action` varchar(40) NOT NULL,
	`subject_hash` varchar(64) NOT NULL,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_rate_limits_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `admin_security_events` (
	`id` varchar(80) NOT NULL,
	`admin_id` varchar(80) NOT NULL,
	`event` varchar(80) NOT NULL,
	`target_admin_id` varchar(80),
	`target_invite_id` varchar(80),
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_security_events_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `admin_sessions` (
	`id` varchar(80) NOT NULL,
	`admin_id` varchar(80) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` varchar(32) NOT NULL,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_sessions_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `admins` (
	`id` varchar(80) NOT NULL,
	`name` varchar(200) NOT NULL,
	`email` varchar(180) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`role` varchar(20) NOT NULL DEFAULT 'staff',
	`active` tinyint NOT NULL DEFAULT 1,
	`last_login_at` varchar(32),
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	CONSTRAINT `admins_id` PRIMARY KEY(`id`),
	CONSTRAINT `admins_email_unique` UNIQUE(`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `brands` (
	`id` varchar(80) NOT NULL,
	`name` varchar(200) NOT NULL,
	`slug` varchar(200) NOT NULL,
	`active` tinyint NOT NULL DEFAULT 1,
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	`archived_at` varchar(32),
	CONSTRAINT `brands_id` PRIMARY KEY(`id`),
	CONSTRAINT `brands_slug_unique` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` varchar(80) NOT NULL,
	`name` varchar(200) NOT NULL,
	`slug` varchar(200) NOT NULL,
	`image_url` varchar(500),
	`sort_order` int NOT NULL DEFAULT 0,
	`active` tinyint NOT NULL DEFAULT 1,
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	`archived_at` varchar(32),
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_slug_unique` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `customer_email_verifications` (
	`id` varchar(80) NOT NULL,
	`customer_id` varchar(80) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` varchar(32) NOT NULL,
	`used_at` varchar(32),
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `customer_email_verifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `customer_email_verifications_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `customer_sessions` (
	`id` varchar(80) NOT NULL,
	`customer_id` varchar(80) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`expires_at` varchar(32) NOT NULL,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `customer_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `customer_sessions_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` varchar(80) NOT NULL,
	`name` varchar(200) NOT NULL,
	`email` varchar(180) NOT NULL,
	`phone` varchar(40),
	`password_hash` varchar(255) NOT NULL,
	`google_sub` varchar(255),
	`email_verified_at` varchar(32),
	`active` tinyint NOT NULL DEFAULT 1,
	`street` varchar(200),
	`unit` varchar(80),
	`city` varchar(80),
	`region` varchar(80),
	`postal_code` varchar(20),
	`country` varchar(80),
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	CONSTRAINT `customers_id` PRIMARY KEY(`id`),
	CONSTRAINT `customers_email_unique` UNIQUE(`email`),
	CONSTRAINT `customers_google_sub_unique` UNIQUE(`google_sub`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `etransfer_submissions` (
	`id` varchar(80) NOT NULL,
	`order_id` varchar(80) NOT NULL,
	`sender_name` varchar(200) NOT NULL,
	`sender_email` varchar(180),
	`amount_cents` int NOT NULL,
	`reference_number` varchar(80) NOT NULL,
	`transfer_date` varchar(40) NOT NULL,
	`proof_file_path` varchar(500) NOT NULL,
	`customer_note` text,
	`review_status` varchar(20) NOT NULL DEFAULT 'submitted',
	`submitted_at` varchar(32) NOT NULL,
	`reviewed_by_admin_id` varchar(80),
	`reviewed_at` varchar(32),
	`review_note` text,
	CONSTRAINT `etransfer_submissions_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `inventory_adjustments` (
	`id` varchar(80) NOT NULL,
	`product_id` varchar(80) NOT NULL,
	`admin_id` varchar(80),
	`change_amount` int NOT NULL,
	`quantity_after` int NOT NULL,
	`reason` varchar(80) NOT NULL,
	`note` text,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `inventory_adjustments_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `order_access_grants` (
	`id` varchar(80) NOT NULL,
	`order_id` varchar(80) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `order_access_grants_id` PRIMARY KEY(`id`),
	CONSTRAINT `order_access_grants_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` varchar(80) NOT NULL,
	`order_id` varchar(80) NOT NULL,
	`product_id` varchar(80),
	`product_name` varchar(200) NOT NULL,
	`sku` varchar(80) NOT NULL,
	`image_url` varchar(500),
	`unit_price_cents` int NOT NULL,
	`quantity` int NOT NULL,
	`line_total_cents` int NOT NULL,
	CONSTRAINT `order_items_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `order_status_history` (
	`id` varchar(80) NOT NULL,
	`order_id` varchar(80) NOT NULL,
	`admin_id` varchar(80),
	`status` varchar(20) NOT NULL,
	`note` text,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `order_status_history_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` varchar(80) NOT NULL,
	`order_number` varchar(20) NOT NULL,
	`customer_id` varchar(80),
	`customer_name` varchar(200) NOT NULL,
	`customer_email` varchar(180) NOT NULL,
	`customer_phone` varchar(40) NOT NULL,
	`address_line_1` varchar(200) NOT NULL,
	`address_line_2` varchar(120),
	`city` varchar(80) NOT NULL,
	`region` varchar(80) NOT NULL,
	`postal_code` varchar(20) NOT NULL,
	`country` varchar(80) NOT NULL,
	`fulfillment_status` varchar(20) NOT NULL DEFAULT 'pending',
	`payment_status` varchar(20) NOT NULL DEFAULT 'unpaid',
	`payment_method` varchar(20) NOT NULL DEFAULT 'cod',
	`payment_provider` varchar(40),
	`provider_payment_id` varchar(255),
	`payment_currency` varchar(3) NOT NULL DEFAULT 'CAD',
	`stripe_status` varchar(40),
	`card_brand` varchar(40),
	`card_last4` varchar(4),
	`payment_verified_at` varchar(32),
	`payment_paid_at` varchar(32),
	`subtotal_cents` int NOT NULL,
	`delivery_cents` int NOT NULL DEFAULT 0,
	`tax_cents` int NOT NULL DEFAULT 0,
	`total_cents` int NOT NULL,
	`customer_note` text,
	`internal_note` text,
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_order_number_unique` UNIQUE(`order_number`),
	CONSTRAINT `orders_provider_payment_id_unique` UNIQUE(`provider_payment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `product_images` (
	`id` varchar(80) NOT NULL,
	`product_id` varchar(80) NOT NULL,
	`image_url` varchar(500) NOT NULL,
	`alt_text` varchar(200),
	`sort_order` int NOT NULL DEFAULT 0,
	`is_primary` tinyint NOT NULL DEFAULT 0,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `product_images_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `products` (
	`id` varchar(80) NOT NULL,
	`name` varchar(200) NOT NULL,
	`slug` varchar(200) NOT NULL,
	`short_description` text NOT NULL,
	`description` text NOT NULL,
	`condition` varchar(20) NOT NULL,
	`price_cents` int NOT NULL,
	`compare_at_price_cents` int,
	`sku` varchar(80) NOT NULL,
	`stock_quantity` int NOT NULL DEFAULT 0,
	`low_stock_threshold` int NOT NULL DEFAULT 5,
	`featured` tinyint NOT NULL DEFAULT 0,
	`published` tinyint NOT NULL DEFAULT 0,
	`specifications_json` text NOT NULL,
	`category_id` varchar(80),
	`brand_id` varchar(80),
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	`archived_at` varchar(32),
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `products_sku_unique` UNIQUE(`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `repair_access_grants` (
	`id` varchar(80) NOT NULL,
	`repair_id` varchar(80) NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `repair_access_grants_id` PRIMARY KEY(`id`),
	CONSTRAINT `repair_access_grants_token_hash_unique` UNIQUE(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `repair_bookings` (
	`id` varchar(80) NOT NULL,
	`repair_number` varchar(24) NOT NULL,
	`customer_id` varchar(80),
	`customer_name` varchar(200) NOT NULL,
	`customer_email` varchar(180) NOT NULL,
	`customer_phone` varchar(40) NOT NULL,
	`device_type` varchar(80) NOT NULL,
	`brand` varchar(80) NOT NULL,
	`model` varchar(120) NOT NULL,
	`serial_number` varchar(120),
	`service_type` varchar(80) NOT NULL,
	`issue_description` text NOT NULL,
	`urgency` varchar(40) NOT NULL,
	`preferred_date` varchar(40),
	`photo_path` varchar(500),
	`shipping_address` text,
	`estimated_cost_cents` int,
	`final_cost_cents` int,
	`status` varchar(40) NOT NULL DEFAULT 'submitted',
	`assigned_admin_id` varchar(80),
	`customer_note` text,
	`internal_note` text,
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	`completed_at` varchar(32),
	CONSTRAINT `repair_bookings_id` PRIMARY KEY(`id`),
	CONSTRAINT `repair_bookings_repair_number_unique` UNIQUE(`repair_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `repair_status_history` (
	`id` varchar(80) NOT NULL,
	`repair_id` varchar(80) NOT NULL,
	`admin_id` varchar(80),
	`status` varchar(40) NOT NULL,
	`customer_visible_note` text,
	`internal_note` text,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `repair_status_history_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `admin_email_change_tokens` ADD CONSTRAINT `admin_email_change_tokens_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `admin_invitations` ADD CONSTRAINT `admin_invitations_invited_by_admin_id_admins_id_fk` FOREIGN KEY (`invited_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `admin_password_reset_tokens` ADD CONSTRAINT `admin_password_reset_tokens_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `admin_security_events` ADD CONSTRAINT `admin_security_events_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `admin_sessions` ADD CONSTRAINT `admin_sessions_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `customer_email_verifications` ADD CONSTRAINT `customer_email_verifications_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `customer_sessions` ADD CONSTRAINT `customer_sessions_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `etransfer_submissions` ADD CONSTRAINT `etransfer_submissions_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `etransfer_submissions` ADD CONSTRAINT `etransfer_submissions_reviewed_by_admin_id_admins_id_fk` FOREIGN KEY (`reviewed_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inventory_adjustments` ADD CONSTRAINT `inventory_adjustments_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inventory_adjustments` ADD CONSTRAINT `inventory_adjustments_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_access_grants` ADD CONSTRAINT `order_access_grants_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_status_history` ADD CONSTRAINT `order_status_history_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_images` ADD CONSTRAINT `product_images_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_brand_id_brands_id_fk` FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `repair_access_grants` ADD CONSTRAINT `repair_access_grants_repair_id_repair_bookings_id_fk` FOREIGN KEY (`repair_id`) REFERENCES `repair_bookings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD CONSTRAINT `repair_bookings_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD CONSTRAINT `repair_bookings_assigned_admin_id_admins_id_fk` FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `repair_status_history` ADD CONSTRAINT `repair_status_history_repair_id_repair_bookings_id_fk` FOREIGN KEY (`repair_id`) REFERENCES `repair_bookings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `repair_status_history` ADD CONSTRAINT `repair_status_history_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `admin_email_change_tokens_admin_id_idx` ON `admin_email_change_tokens` (`admin_id`);--> statement-breakpoint
CREATE INDEX `admin_invitations_email_idx` ON `admin_invitations` (`email`);--> statement-breakpoint
CREATE INDEX `admin_password_reset_tokens_admin_id_idx` ON `admin_password_reset_tokens` (`admin_id`);--> statement-breakpoint
CREATE INDEX `admin_rate_limits_lookup_idx` ON `admin_rate_limits` (`action`,`subject_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `admin_security_events_admin_id_idx` ON `admin_security_events` (`admin_id`);--> statement-breakpoint
CREATE INDEX `admin_sessions_admin_id_idx` ON `admin_sessions` (`admin_id`);--> statement-breakpoint
CREATE INDEX `customer_email_verifications_customer_id_idx` ON `customer_email_verifications` (`customer_id`);--> statement-breakpoint
CREATE INDEX `customer_sessions_customer_id_idx` ON `customer_sessions` (`customer_id`);--> statement-breakpoint
CREATE INDEX `etransfer_submissions_order_id_idx` ON `etransfer_submissions` (`order_id`);--> statement-breakpoint
CREATE INDEX `inventory_adjustments_product_id_idx` ON `inventory_adjustments` (`product_id`);--> statement-breakpoint
CREATE INDEX `inventory_adjustments_admin_id_idx` ON `inventory_adjustments` (`admin_id`);--> statement-breakpoint
CREATE INDEX `order_access_grants_order_id_idx` ON `order_access_grants` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_items_order_id_idx` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_items_product_id_idx` ON `order_items` (`product_id`);--> statement-breakpoint
CREATE INDEX `order_status_history_order_id_idx` ON `order_status_history` (`order_id`);--> statement-breakpoint
CREATE INDEX `orders_customer_id_idx` ON `orders` (`customer_id`);--> statement-breakpoint
CREATE INDEX `orders_fulfillment_status_idx` ON `orders` (`fulfillment_status`);--> statement-breakpoint
CREATE INDEX `orders_payment_status_idx` ON `orders` (`payment_status`);--> statement-breakpoint
CREATE INDEX `orders_created_at_idx` ON `orders` (`created_at`);--> statement-breakpoint
CREATE INDEX `product_images_product_id_idx` ON `product_images` (`product_id`);--> statement-breakpoint
CREATE INDEX `products_category_id_idx` ON `products` (`category_id`);--> statement-breakpoint
CREATE INDEX `products_brand_id_idx` ON `products` (`brand_id`);--> statement-breakpoint
CREATE INDEX `repair_access_grants_repair_id_idx` ON `repair_access_grants` (`repair_id`);--> statement-breakpoint
CREATE INDEX `repair_bookings_customer_id_idx` ON `repair_bookings` (`customer_id`);--> statement-breakpoint
CREATE INDEX `repair_bookings_status_idx` ON `repair_bookings` (`status`);--> statement-breakpoint
CREATE INDEX `repair_bookings_assigned_admin_id_idx` ON `repair_bookings` (`assigned_admin_id`);--> statement-breakpoint
CREATE INDEX `repair_bookings_created_at_idx` ON `repair_bookings` (`created_at`);--> statement-breakpoint
CREATE INDEX `repair_status_history_repair_id_idx` ON `repair_status_history` (`repair_id`);