CREATE TABLE `repair_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`repair_number` text NOT NULL,
	`customer_id` text,
	`customer_name` text NOT NULL,
	`customer_email` text NOT NULL,
	`customer_phone` text NOT NULL,
	`device_type` text NOT NULL,
	`brand` text NOT NULL,
	`model` text NOT NULL,
	`serial_number` text,
	`service_type` text NOT NULL,
	`issue_description` text NOT NULL,
	`urgency` text NOT NULL,
	`preferred_date` text,
	`photo_path` text,
	`shipping_address` text,
	`estimated_cost_cents` integer,
	`final_cost_cents` integer,
	`status` text DEFAULT 'submitted' NOT NULL,
	`assigned_admin_id` text,
	`customer_note` text,
	`internal_note` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`updated_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE set null
);--> statement-breakpoint
CREATE UNIQUE INDEX `repair_bookings_repair_number_unique` ON `repair_bookings` (`repair_number`);--> statement-breakpoint
CREATE INDEX `repair_bookings_customer_id_idx` ON `repair_bookings` (`customer_id`);--> statement-breakpoint
CREATE INDEX `repair_bookings_status_idx` ON `repair_bookings` (`status`);--> statement-breakpoint
CREATE INDEX `repair_bookings_assigned_admin_id_idx` ON `repair_bookings` (`assigned_admin_id`);--> statement-breakpoint
CREATE INDEX `repair_bookings_created_at_idx` ON `repair_bookings` (`created_at`);--> statement-breakpoint
CREATE TABLE `repair_status_history` (
	`id` text PRIMARY KEY NOT NULL,
	`repair_id` text NOT NULL,
	`admin_id` text,
	`status` text NOT NULL,
	`customer_visible_note` text,
	`internal_note` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`repair_id`) REFERENCES `repair_bookings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE set null
);--> statement-breakpoint
CREATE INDEX `repair_status_history_repair_id_idx` ON `repair_status_history` (`repair_id`);--> statement-breakpoint
CREATE TABLE `repair_access_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`repair_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`repair_id`) REFERENCES `repair_bookings`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `repair_access_grants_token_hash_unique` ON `repair_access_grants` (`token_hash`);--> statement-breakpoint
CREATE INDEX `repair_access_grants_repair_id_idx` ON `repair_access_grants` (`repair_id`);
