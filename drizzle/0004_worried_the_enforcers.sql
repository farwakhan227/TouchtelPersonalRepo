CREATE TABLE `store_settings` (
	`id` int NOT NULL,
	`default_tax_rate` int NOT NULL DEFAULT 0,
	CONSTRAINT `store_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `order_items` ADD `tax_rate` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `order_items` ADD `tax_included` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `order_items` ADD `tax_cents` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `tax_rate` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `tax_included` boolean DEFAULT false NOT NULL;