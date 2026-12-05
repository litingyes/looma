CREATE TABLE `proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`vault_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`token_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`tool` text NOT NULL,
	`target_item_id` text,
	`payload_json` text NOT NULL,
	`base_revision_id` text,
	`status` text DEFAULT 'proposed' NOT NULL,
	`result_item_id` text,
	`result_revision_id` text,
	`decided_by` text,
	`decided_at` integer,
	`decision_note` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`vault_id`) REFERENCES `vaults`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vault_id`,`target_item_id`) REFERENCES `items`(`vault_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_proposals_status` ON `proposals` (`vault_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_proposals_owner` ON `proposals` (`vault_id`,`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_proposals_item` ON `proposals` (`vault_id`,`target_item_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `proposals_vault_id_unique` ON `proposals` (`vault_id`,`id`);