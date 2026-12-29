import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
export const draws = sqliteTable("draws", {
  id: text().primaryKey(),
  title: text().notNull(),
  prize: text().notNull(),
  names: text().notNull(),
  total: integer().notNull(),
  created: integer().notNull(),
  ends: integer(),
  winner: text(),
  commitment: text(),
  nonce: text(),
  rosterHash: text(),
});
export * from "./numbered";
