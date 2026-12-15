-- Scale stored money from cents (2dp) to millicents (3dp): $1.00 was 100, becomes 1000.
UPDATE `products` SET
  `price_cents` = `price_cents` * 10,
  `compare_at_price_cents` = `compare_at_price_cents` * 10,
  `cost_price_cents` = `cost_price_cents` * 10,
  `retail_price_cents` = `retail_price_cents` * 10,
  `online_price_cents` = `online_price_cents` * 10,
  `promotional_price_cents` = `promotional_price_cents` * 10,
  `minimum_price_cents` = `minimum_price_cents` * 10,
  `commission_amount_cents` = `commission_amount_cents` * 10;
--> statement-breakpoint
UPDATE `orders` SET
  `subtotal_cents` = `subtotal_cents` * 10,
  `delivery_cents` = `delivery_cents` * 10,
  `tax_cents` = `tax_cents` * 10,
  `total_cents` = `total_cents` * 10,
  `voucher_discount_cents` = `voucher_discount_cents` * 10;
--> statement-breakpoint
UPDATE `order_items` SET
  `tax_cents` = `tax_cents` * 10,
  `unit_price_cents` = `unit_price_cents` * 10,
  `original_unit_price_cents` = `original_unit_price_cents` * 10,
  `voucher_discount_cents` = `voucher_discount_cents` * 10,
  `line_total_cents` = `line_total_cents` * 10;
--> statement-breakpoint
UPDATE `order_payments` SET `amount_cents` = `amount_cents` * 10;
--> statement-breakpoint
UPDATE `etransfer_submissions` SET `amount_cents` = `amount_cents` * 10;
--> statement-breakpoint
UPDATE `repair_bookings` SET
  `estimated_cost_cents` = `estimated_cost_cents` * 10,
  `final_cost_cents` = `final_cost_cents` * 10;
--> statement-breakpoint
UPDATE `store_settings` SET
  `free_shipping_threshold_cents` = `free_shipping_threshold_cents` * 10,
  `delivery_fee_cents` = `delivery_fee_cents` * 10;
--> statement-breakpoint
UPDATE `cash_vault` SET `cash_cents` = `cash_cents` * 10;
--> statement-breakpoint
UPDATE `expenses` SET
  `amount_cents` = `amount_cents` * 10,
  `vault_before_cents` = `vault_before_cents` * 10,
  `vault_after_cents` = `vault_after_cents` * 10;
