import { integer, sqliteTable, text, primaryKey, index } from "drizzle-orm/sqlite-core";

export const bestScores = sqliteTable("best_scores", {
  game: text("game").notNull(),
  player: text("player").notNull(),
  score: integer("score").notNull(),
}, table => [
  primaryKey({columns: [table.game, table.player]}),
  index("scores_by_game").on(table.game, table.score),
]);
