CREATE TABLE `admin_password_reset_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `admin_password_reset_tokens_token_hash_unique` ON `admin_password_reset_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `admin_password_reset_tokens_admin_id_idx` ON `admin_password_reset_tokens` (`admin_id`);--> statement-breakpoint
CREATE TABLE `admin_email_change_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text NOT NULL,
	`new_email` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `admin_email_change_tokens_token_hash_unique` ON `admin_email_change_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `admin_email_change_tokens_admin_id_idx` ON `admin_email_change_tokens` (`admin_id`);--> statement-breakpoint
CREATE TABLE `admin_security_events` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text NOT NULL,
	`event` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `admin_security_events_admin_id_idx` ON `admin_security_events` (`admin_id`);--> statement-breakpoint
CREATE TABLE `admin_rate_limits` (
	`id` text PRIMARY KEY NOT NULL,
	`action` text NOT NULL,
	`subject_hash` text NOT NULL,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);--> statement-breakpoint
CREATE INDEX `admin_rate_limits_lookup_idx` ON `admin_rate_limits` (`action`, `subject_hash`, `created_at`);
