ALTER TABLE `orders` ADD `stripe_status` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `card_brand` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `card_last4` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `payment_verified_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `payment_paid_at` text;
