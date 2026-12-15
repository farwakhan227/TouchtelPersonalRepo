CREATE TABLE `customer_password_otps` (
	`id` varchar(80) NOT NULL,
	`customer_id` varchar(80) NOT NULL,
	`code_hash` varchar(255) NOT NULL,
	`proof_hash` varchar(64),
	`attempts` int NOT NULL DEFAULT 0,
	`expires_at` varchar(32) NOT NULL,
	`verified_at` varchar(32),
	`used_at` varchar(32),
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `customer_password_otps_id` PRIMARY KEY(`id`),
	CONSTRAINT `customer_password_otps_proof_hash_unique` UNIQUE(`proof_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `customer_password_otps` ADD CONSTRAINT `customer_password_otps_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX `customer_password_otps_customer_id_idx` ON `customer_password_otps` (`customer_id`);
