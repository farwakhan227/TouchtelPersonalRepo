CREATE TABLE `etransfer_submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`sender_name` text NOT NULL,
	`sender_email` text,
	`amount_cents` integer NOT NULL,
	`reference_number` text NOT NULL,
	`transfer_date` text NOT NULL,
	`proof_file_path` text NOT NULL,
	`customer_note` text,
	`review_status` text DEFAULT 'submitted' NOT NULL,
	`submitted_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	`reviewed_by_admin_id` text,
	`reviewed_at` text,
	`review_note` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewed_by_admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE set null
);--> statement-breakpoint
CREATE INDEX `etransfer_submissions_order_id_idx` ON `etransfer_submissions` (`order_id`);--> statement-breakpoint
CREATE TABLE `order_access_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `order_access_grants_token_hash_unique` ON `order_access_grants` (`token_hash`);--> statement-breakpoint
CREATE INDEX `order_access_grants_order_id_idx` ON `order_access_grants` (`order_id`);