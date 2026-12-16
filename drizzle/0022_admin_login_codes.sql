CREATE TABLE `admin_login_codes` (
	`id` varchar(80) NOT NULL,
	`admin_id` varchar(80) NOT NULL,
	`challenge_hash` varchar(64) NOT NULL,
	`code_hash` varchar(255) NOT NULL,
	`next_path` varchar(255),
	`attempts` int NOT NULL DEFAULT 0,
	`sent_at` varchar(32) NOT NULL,
	`expires_at` varchar(32) NOT NULL,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_login_codes_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_login_codes_challenge_hash_unique` UNIQUE(`challenge_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `admin_login_codes` ADD CONSTRAINT `admin_login_codes_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX `admin_login_codes_admin_id_idx` ON `admin_login_codes` (`admin_id`);
