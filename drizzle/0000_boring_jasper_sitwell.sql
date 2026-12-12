CREATE TABLE `best_scores` (
	`game` text NOT NULL,
	`player` text NOT NULL,
	`score` integer NOT NULL,
	PRIMARY KEY(`game`, `player`)
);
--> statement-breakpoint
CREATE INDEX `scores_by_game` ON `best_scores` (`game`,`score`);