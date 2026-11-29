import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Key/value platform settings controlled from the admin console.
 * The app mode ("test" | "production") lives here — flipping it in the DB
 * switches the whole product between no-auth demo mode and full auth.
 */
export const systemSettingsTable = pgTable("system_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UiSectionData = {
  id: string;
  type: string;
  title?: string | null;
  visible: boolean;
  order: number;
  props?: Record<string, unknown>;
};

export type UiNavItemData = {
  id: string;
  label: string;
  icon: string;
  route: string;
  visible: boolean;
};

/** Server-driven UI: layouts for the patient + organization apps. */
export const uiConfigsTable = pgTable("ui_configs", {
  surface: text("surface").primaryKey(),
  version: integer("version").notNull().default(1),
  sections: jsonb("sections").$type<UiSectionData[]>().notNull().default([]),
  navItems: jsonb("nav_items").$type<UiNavItemData[]>().notNull().default([]),
  flags: jsonb("flags").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
