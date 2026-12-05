import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

/**
 * Identity: users, organizations, patient profiles and family links.
 *
 * Roles:
 *  - patient      — a person on PulseLine (owns a Pulse Line + Pulse ID)
 *  - org_admin    — the registering email of an organization (manages staff)
 *  - org_staff    — doctors, nurses, technicians, pharmacists, front desk
 *  - super_admin  — the PulseLine platform admin (admin@pulseline.com)
 */
export const organizationsTable = pgTable("organizations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(), // hospital | clinic | diagnostic | pharmacy
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  registrationNumber: text("registration_number"),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  address: text("address"),
  city: text("city").notNull(),
  state: text("state"),
  adminName: text("admin_name"),
  pincode: text("pincode"),
  // Exact spot picked on the map at sign-up (or seeded); used for distance and SOS dispatch.
  latitude: real("latitude"),
  longitude: real("longitude"),
  locationAccuracyM: real("location_accuracy_m"),
  open24x7: boolean("open_24x7").notNull().default(false),
  opensAt: text("opens_at"), // "HH:mm" in Asia/Kolkata, null when open24x7
  closesAt: text("closes_at"),
  reviewNote: text("review_note"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const usersTable = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    role: text("role").notNull(), // patient | org_admin | org_staff | super_admin
    organizationId: integer("organization_id").references(() => organizationsTable.id, {
      onDelete: "cascade",
    }),
    staffTitle: text("staff_title"),
    specialty: text("specialty"),
    active: boolean("active").notNull().default(true),
    pulseId: text("pulse_id"),
    isDemo: boolean("is_demo").notNull().default(false),
    demoDescription: text("demo_description"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email), uniqueIndex("users_pulse_id_uq").on(t.pulseId)],
);

export const patientProfilesTable = pgTable("patient_profiles", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  dateOfBirth: date("date_of_birth"),
  gender: text("gender"),
  bloodGroup: text("blood_group"),
  heightCm: real("height_cm"),
  weightKg: real("weight_kg"),
  city: text("city"),
  state: text("state"),
  pincode: text("pincode"),
  language: text("language"),
  conditions: jsonb("conditions").$type<string[]>().notNull().default([]),
  allergies: jsonb("allergies").$type<string[]>().notNull().default([]),
  hasAllergies: boolean("has_allergies"),
  emergencyContactName: text("emergency_contact_name"),
  emergencyContactPhone: text("emergency_contact_phone"),
  preferredOrganizationId: integer("preferred_organization_id"),
  // Home point the patient chose on the map (GPS + draggable pin), preferred over the city centre.
  homeLatitude: real("home_latitude"),
  homeLongitude: real("home_longitude"),
  homeAccuracyM: real("home_accuracy_m"),
  homeAddress: text("home_address"),
  // Last live GPS fix the apps sent.
  lastLatitude: real("last_latitude"),
  lastLongitude: real("last_longitude"),
  locationUpdatedAt: timestamp("location_updated_at", { withTimezone: true }),
  onboardingStep: integer("onboarding_step").notNull().default(0),
  onboardingComplete: boolean("onboarding_complete").notNull().default(false),
});

export const familyLinksTable = pgTable(
  "family_links",
  {
    id: serial("id").primaryKey(),
    ownerUserId: integer("owner_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    memberUserId: integer("member_user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    relation: text("relation").notNull(),
    permission: text("permission").notNull().default("view"), // view | manage
    isCaregiver: boolean("is_caregiver").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("family_links_pair_uq").on(t.ownerUserId, t.memberUserId), index("family_links_owner_idx").on(t.ownerUserId)],
);

export type UserRow = typeof usersTable.$inferSelect;
export type OrganizationRow = typeof organizationsTable.$inferSelect;
export type PatientProfileRow = typeof patientProfilesTable.$inferSelect;
export type FamilyLinkRow = typeof familyLinksTable.$inferSelect;
