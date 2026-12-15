ALTER TABLE `orders` ADD `checkout_key` varchar(80);--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_checkout_key_unique` UNIQUE(`checkout_key`);