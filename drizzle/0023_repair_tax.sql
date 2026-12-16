ALTER TABLE `repair_bookings` ADD `repair_cost_cents` int;
--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD `tax_mode` varchar(10);
--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD `tax_rate_bps` int;
--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD `subtotal_cents` int;
--> statement-breakpoint
ALTER TABLE `repair_bookings` ADD `tax_cents` int;
