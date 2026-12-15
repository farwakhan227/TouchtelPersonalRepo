ALTER TABLE `store_settings` ADD `free_shipping_threshold_cents` int DEFAULT 5000 NOT NULL;--> statement-breakpoint
ALTER TABLE `store_settings` ADD `delivery_fee_cents` int DEFAULT 1000 NOT NULL;--> statement-breakpoint
ALTER TABLE `store_settings` ADD `delivery_rule_enabled` boolean DEFAULT true NOT NULL;