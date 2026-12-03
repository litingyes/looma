CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`target_type` text,
	`target_id` text,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_activities_target` ON `activities` (`vault_id`,`target_type`,`target_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `blobs` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`content_hash` text NOT NULL,
	`storage_key` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`encryption_mode` text DEFAULT 'standard' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `blobs_vault_hash_unique` ON `blobs` (`vault_id`,`content_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `blobs_vault_key_unique` ON `blobs` (`vault_id`,`storage_key`);--> statement-breakpoint
CREATE TABLE `collection_items` (
	`vault_id` text NOT NULL,
	`collection_id` text NOT NULL,
	`item_id` text NOT NULL,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`vault_id`, `collection_id`, `item_id`),
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`collection_id`) REFERENCES `collections`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`item_id`) REFERENCES `items`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_collection_items_item` ON `collection_items` (`vault_id`,`item_id`);--> statement-breakpoint
CREATE TABLE `collections` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collections_vault_id_unique` ON `collections` (`vault_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `collections_vault_name_unique` ON `collections` (`vault_id`,`name`);--> statement-breakpoint
CREATE TABLE `item_tags` (
	`vault_id` text NOT NULL,
	`item_id` text NOT NULL,
	`tag_id` text NOT NULL,
	PRIMARY KEY(`vault_id`, `item_id`, `tag_id`),
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`item_id`) REFERENCES `items`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`tag_id`) REFERENCES `tags`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_item_tags_tag` ON `item_tags` (`vault_id`,`tag_id`);--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`kind` text NOT NULL,
	`schema_id` text,
	`zone` text DEFAULT 'library' NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`current_revision_id` text,
	`source_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`processing_state` text DEFAULT 'ready' NOT NULL,
	`created_by` text NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`source_id`) REFERENCES `sources`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_items_updated` ON `items` (`vault_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_items_kind` ON `items` (`vault_id`,`kind`,`status`);--> statement-breakpoint
CREATE INDEX `idx_items_zone` ON `items` (`vault_id`,`zone`,`status`);--> statement-breakpoint
CREATE INDEX `idx_items_processing` ON `items` (`vault_id`,`processing_state`);--> statement-breakpoint
CREATE UNIQUE INDEX `items_vault_id_unique` ON `items` (`vault_id`,`id`);--> statement-breakpoint
CREATE TABLE `processing_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`item_id` text,
	`kind` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`run_after` integer,
	`locked_at` integer,
	`error_code` text,
	`error_message` text,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`result_json` text DEFAULT '{}' NOT NULL,
	`idempotency_key` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`item_id`) REFERENCES `items`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_jobs_status` ON `processing_jobs` (`vault_id`,`status`,`run_after`);--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_vault_idempotency_unique` ON `processing_jobs` (`vault_id`,`idempotency_key`);--> statement-breakpoint
CREATE TABLE `relations` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`from_item_id` text NOT NULL,
	`to_item_id` text NOT NULL,
	`relation_type` text NOT NULL,
	`status` text DEFAULT 'accepted' NOT NULL,
	`confidence` real DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`evidence_json` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`from_item_id`) REFERENCES `items`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`to_item_id`) REFERENCES `items`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_relations_from` ON `relations` (`vault_id`,`from_item_id`,`relation_type`);--> statement-breakpoint
CREATE INDEX `idx_relations_to` ON `relations` (`vault_id`,`to_item_id`,`relation_type`);--> statement-breakpoint
CREATE UNIQUE INDEX `relations_vault_edge_unique` ON `relations` (`vault_id`,`from_item_id`,`to_item_id`,`relation_type`);--> statement-breakpoint
CREATE TABLE `revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`item_id` text NOT NULL,
	`parent_revision_id` text,
	`content_format` text NOT NULL,
	`content_text` text,
	`content_ref` text,
	`content_hash` text NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`change_type` text NOT NULL,
	`change_summary` text NOT NULL,
	`author_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`item_id`) REFERENCES `items`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`item_id`,`parent_revision_id`) REFERENCES `revisions`(`vault_id`,`item_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_revisions_item` ON `revisions` (`vault_id`,`item_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `revisions_vault_item_unique` ON `revisions` (`vault_id`,`item_id`,`id`);--> statement-breakpoint
CREATE TABLE `search_documents` (
	`item_id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`tags` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_search_documents_vault` ON `search_documents` (`vault_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`source_type` text NOT NULL,
	`origin_uri` text,
	`domain` text,
	`captured_at` integer NOT NULL,
	`captured_by` text NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`content_hash` text,
	`parent_source_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`parent_source_id`) REFERENCES `sources`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_sources_type` ON `sources` (`vault_id`,`source_type`);--> statement-breakpoint
CREATE UNIQUE INDEX `sources_vault_id_unique` ON `sources` (`vault_id`,`id`);--> statement-breakpoint
CREATE TABLE `tags` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_vault_id_unique` ON `tags` (`vault_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `tags_vault_name_unique` ON `tags` (`vault_id`,`name`);--> statement-breakpoint
CREATE TABLE `vaults` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`settings_json` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
