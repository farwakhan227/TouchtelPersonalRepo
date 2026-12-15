CREATE TABLE `admin_password_otps` (
	`id` varchar(80) NOT NULL,
	`admin_id` varchar(80) NOT NULL,
	`code_hash` varchar(255) NOT NULL,
	`proof_hash` varchar(64),
	`attempts` int NOT NULL DEFAULT 0,
	`expires_at` varchar(32) NOT NULL,
	`verified_at` varchar(32),
	`used_at` varchar(32),
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `admin_password_otps_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_password_otps_proof_hash_unique` UNIQUE(`proof_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `admin_password_otps` ADD CONSTRAINT `admin_password_otps_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX `admin_password_otps_admin_id_idx` ON `admin_password_otps` (`admin_id`);
