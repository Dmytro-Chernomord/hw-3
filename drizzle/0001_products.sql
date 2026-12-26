CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sku` text NOT NULL,
	`name` text NOT NULL,
	`unit` text NOT NULL,
	`minimum_stock` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT "products_unit" CHECK("products"."unit" IN ('pcs', 'kg', 'l', 'm'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_sku_unique` ON `products` (`sku`);