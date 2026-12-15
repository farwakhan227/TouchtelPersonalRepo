CREATE TABLE `cash_vault` (
	`id` int NOT NULL,
	`cash_cents` int NOT NULL DEFAULT 0,
	`updated_at` varchar(32) NOT NULL,
	CONSTRAINT `cash_vault_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
INSERT INTO `cash_vault` (`id`, `cash_cents`, `updated_at`) VALUES (1, 0, '2020-01-01T00:00:00.000Z');
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` varchar(80) NOT NULL,
	`expense_date` varchar(10) NOT NULL,
	`type` varchar(120) NOT NULL,
	`note` text,
	`amount_cents` int NOT NULL,
	`vault_before_cents` int NOT NULL,
	`vault_after_cents` int NOT NULL,
	`admin_id` varchar(80),
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	CONSTRAINT `expenses_id` PRIMARY KEY(`id`),
	CONSTRAINT `expenses_amount_check` CHECK(`amount_cents` > 0)
);
--> statement-breakpoint
CREATE INDEX `expenses_expense_date_idx` ON `expenses` (`expense_date`);
--> statement-breakpoint
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE set null ON UPDATE no action;
