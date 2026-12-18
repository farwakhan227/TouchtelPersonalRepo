ALTER TABLE `expenses` ADD `payment_method` varchar(10) DEFAULT 'cash' NOT NULL;
--> statement-breakpoint
ALTER TABLE `expenses` ADD `cash_cents` int DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `expenses` ADD `card_cents` int DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `expenses` ADD `etransfer_cents` int DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `expenses` SET `cash_cents` = `amount_cents` WHERE `cash_cents` = 0 AND `card_cents` = 0 AND `etransfer_cents` = 0;
