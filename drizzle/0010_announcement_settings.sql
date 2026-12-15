CREATE TABLE IF NOT EXISTS `announcement_settings` (
  `id` int NOT NULL PRIMARY KEY,
  `messages` mediumtext NOT NULL
);
--> statement-breakpoint
INSERT IGNORE INTO `announcement_settings` (`id`, `messages`) VALUES (1, '[{"text":"Free shipping for products less than $50","enabled":true}]');
