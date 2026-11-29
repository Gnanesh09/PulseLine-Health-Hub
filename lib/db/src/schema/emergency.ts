import { customType, index, integer, jsonb, pgTable, real, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { organizationsTable, usersTable } from "./identity";
import { careRequestsTable, type TriageData } from "./care";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/**
 * An SOS raised by a patient (hold-for-help button, or the raise_emergency
 * agent tool). Serious cases are offered to nearby hospitals; the first
 * hospital to accept wins.
 *
 * status: triaged (judged not an emergency, sent as a care request)
 *       | dispatching | accepted | unanswered | cancelled | resolved
 */
export const emergenciesTable = pgTable(
  "emergencies",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("dispatching"),
    source: text("source").notNull().default("sos"), // sos | agent
    transcript: text("transcript"),
    triage: jsonb("triage").$type<TriageData | null>(),
    aiBrief: text("ai_brief"),
    latitude: real("latitude"),
    longitude: real("longitude"),
    locationSource: text("location_source").notNull().default("none"), // gps | profile | city | none
    hasAudio: integer("has_audio").notNull().default(0),
    careRequestId: integer("care_request_id").references(() => careRequestsTable.id, { onDelete: "set null" }),
    acceptedOrganizationId: integer("accepted_organization_id").references(() => organizationsTable.id, { onDelete: "set null" }),
    acceptedById: integer("accepted_by_id").references(() => usersTable.id, { onDelete: "set null" }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("emergencies_patient_idx").on(t.patientId, t.createdAt)],
);

/** The patient's SOS voice recording, kept as proof for the receiving hospital. */
export const emergencyAudioTable = pgTable("emergency_audio", {
  emergencyId: integer("emergency_id")
    .primaryKey()
    .references(() => emergenciesTable.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  data: bytea("data").notNull(),
});

/** One hospital's 2-minute window to accept an emergency. */
export const emergencyOffersTable = pgTable(
  "emergency_offers",
  {
    id: serial("id").primaryKey(),
    emergencyId: integer("emergency_id")
      .notNull()
      .references(() => emergenciesTable.id, { onDelete: "cascade" }),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizationsTable.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    distanceKm: real("distance_km"),
    status: text("status").notNull().default("pending"), // pending | accepted | declined | expired | withdrawn
    declineReason: text("decline_reason"),
    respondedById: integer("responded_by_id").references(() => usersTable.id, { onDelete: "set null" }),
    offeredAt: timestamp("offered_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("emergency_offers_pair_uq").on(t.emergencyId, t.organizationId),
    index("emergency_offers_org_idx").on(t.organizationId, t.status),
  ],
);

/** A patient's appointment request at a hospital or clinic. */
export const appointmentsTable = pgTable(
  "appointments",
  {
    id: serial("id").primaryKey(),
    patientId: integer("patient_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizationsTable.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    reason: text("reason"),
    status: text("status").notNull().default("requested"), // requested | confirmed | declined | cancelled
    note: text("note"),
    source: text("source").notNull().default("patient"), // patient | ai
    decidedById: integer("decided_by_id").references(() => usersTable.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("appointments_org_idx").on(t.organizationId, t.startsAt), index("appointments_patient_idx").on(t.patientId)],
);

export type EmergencyRow = typeof emergenciesTable.$inferSelect;
export type EmergencyOfferRow = typeof emergencyOffersTable.$inferSelect;
export type AppointmentRow = typeof appointmentsTable.$inferSelect;
