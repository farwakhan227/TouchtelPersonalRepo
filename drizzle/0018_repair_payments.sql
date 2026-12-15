ALTER TABLE `repair_bookings` ADD `payment_mode` varchar(20);--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD `payment_note` text;--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD CONSTRAINT `repair_bookings_payment_mode_check` CHECK (`payment_mode` IS NULL OR `payment_mode` IN ('cash', 'card', 'etransfer', 'split'));--> statement-breakpoint
CREATE TABLE `repair_payments` (
	`id` varchar(80) NOT NULL,
	`repair_id` varchar(80) NOT NULL,
	`method` varchar(20) NOT NULL,
	`amount_cents` int NOT NULL,
	`note` text,
	`created_at` varchar(32) NOT NULL,
	CONSTRAINT `repair_payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `repair_payments_amount_check` CHECK (`amount_cents` > 0),
	CONSTRAINT `repair_payments_method_check` CHECK (`method` IN ('cash', 'card', 'etransfer'))
);--> statement-breakpoint
ALTER TABLE `repair_payments` ADD CONSTRAINT `repair_payments_repair_id_repair_bookings_id_fk` FOREIGN KEY (`repair_id`) REFERENCES `repair_bookings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `repair_payments_repair_id_idx` ON `repair_payments` (`repair_id`);
