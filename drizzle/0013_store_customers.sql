CREATE TABLE `store_customers` (
  `id` varchar(80) NOT NULL,
  `name` varchar(200) NOT NULL,
  `phone` varchar(40),
  `email` varchar(180),
  `created_at` varchar(32) NOT NULL,
  `updated_at` varchar(32) NOT NULL,
  CONSTRAINT `store_customers_id` PRIMARY KEY(`id`),
  KEY `store_customers_name_idx` (`name`),
  KEY `store_customers_phone_idx` (`phone`),
  KEY `store_customers_email_idx` (`email`)
);--> statement-breakpoint
ALTER TABLE `orders` ADD `store_customer_id` varchar(80);--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_store_customer_id_store_customers_id_fk` FOREIGN KEY (`store_customer_id`) REFERENCES `store_customers`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `orders_store_customer_id_idx` ON `orders` (`store_customer_id`);--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD `store_customer_id` varchar(80);--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD CONSTRAINT `repair_bookings_store_customer_id_store_customers_id_fk` FOREIGN KEY (`store_customer_id`) REFERENCES `store_customers`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `repair_bookings_store_customer_id_idx` ON `repair_bookings` (`store_customer_id`);
