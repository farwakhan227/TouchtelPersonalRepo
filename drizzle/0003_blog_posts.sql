CREATE TABLE `blog_posts` (
	`id` varchar(80) NOT NULL,
	`title` varchar(200) NOT NULL,
	`slug` varchar(200) NOT NULL,
	`category` varchar(80) NOT NULL,
	`excerpt` text NOT NULL,
	`image_url` varchar(500),
	`body_html` mediumtext NOT NULL,
	`published` boolean NOT NULL DEFAULT false,
	`published_at` varchar(32),
	`created_at` varchar(32) NOT NULL,
	`updated_at` varchar(32) NOT NULL,
	CONSTRAINT `blog_posts_id` PRIMARY KEY(`id`),
	CONSTRAINT `blog_posts_slug_unique` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
