ALTER TABLE `order_access_grants` ADD `expires_at` varchar(32);--> statement-breakpoint
UPDATE `order_access_grants`
SET `expires_at` = DATE_FORMAT(DATE_ADD(STR_TO_DATE(SUBSTRING(`created_at`, 1, 19), '%Y-%m-%dT%H:%i:%s'), INTERVAL 7 DAY), '%Y-%m-%dT%H:%i:%s.000Z')
WHERE `expires_at` IS NULL AND `created_at` IS NOT NULL AND CHAR_LENGTH(`created_at`) >= 19;--> statement-breakpoint
UPDATE `order_access_grants`
SET `expires_at` = DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), '%Y-%m-%dT%H:%i:%s.000Z')
WHERE `expires_at` IS NULL;--> statement-breakpoint
ALTER TABLE `order_access_grants` MODIFY `expires_at` varchar(32) NOT NULL;--> statement-breakpoint
ALTER TABLE `repair_access_grants` ADD `expires_at` varchar(32);--> statement-breakpoint
UPDATE `repair_access_grants`
SET `expires_at` = DATE_FORMAT(DATE_ADD(STR_TO_DATE(SUBSTRING(`created_at`, 1, 19), '%Y-%m-%dT%H:%i:%s'), INTERVAL 7 DAY), '%Y-%m-%dT%H:%i:%s.000Z')
WHERE `expires_at` IS NULL AND `created_at` IS NOT NULL AND CHAR_LENGTH(`created_at`) >= 19;--> statement-breakpoint
UPDATE `repair_access_grants`
SET `expires_at` = DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), '%Y-%m-%dT%H:%i:%s.000Z')
WHERE `expires_at` IS NULL;--> statement-breakpoint
ALTER TABLE `repair_access_grants` MODIFY `expires_at` varchar(32) NOT NULL;
