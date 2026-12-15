ALTER TABLE `products` ADD `track_inventory` boolean NOT NULL DEFAULT true;--> statement-breakpoint
ALTER TABLE `orders` ADD `source` varchar(20) NOT NULL DEFAULT 'online';--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_source_check` CHECK (`source` IN ('online', 'walk-in'));--> statement-breakpoint
ALTER TABLE `orders` ADD INDEX `orders_source_idx` (`source`);--> statement-breakpoint
ALTER TABLE `order_items` ADD `track_inventory` boolean NOT NULL DEFAULT true;--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD `source` varchar(20) NOT NULL DEFAULT 'online';--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD CONSTRAINT `repair_bookings_source_check` CHECK (`source` IN ('online', 'walk-in'));--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD INDEX `repair_bookings_source_idx` (`source`);--> statement-breakpoint
CREATE TABLE `order_payments` (
  `id` varchar(80) NOT NULL PRIMARY KEY,
  `order_id` varchar(80) NOT NULL,
  `method` varchar(20) NOT NULL,
  `amount_cents` int NOT NULL,
  `provider_payment_id` varchar(255),
  `created_at` varchar(32) NOT NULL,
  KEY `order_payments_order_id_idx` (`order_id`),
  CONSTRAINT `order_payments_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE cascade,
  CONSTRAINT `order_payments_amount_check` CHECK (`amount_cents` > 0),
  CONSTRAINT `order_payments_method_check` CHECK (`method` IN ('cash', 'card', 'etransfer'))
);
