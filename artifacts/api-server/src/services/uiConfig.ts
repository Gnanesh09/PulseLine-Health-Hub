import { db, uiConfigsTable, type UiNavItemData, type UiSectionData } from "@workspace/db";
import { eq } from "drizzle-orm";
import { iso } from "../lib/http";

/**
 * Server-driven UI. The patient and organization apps render whatever
 * sections / nav items the PulseLine admin publishes here, so layouts can be
 * changed (reordered, hidden, renamed) without shipping a new app build —
 * important for the mobile app where store releases are slow.
 */
export type Surface = "patient_home" | "patient_nav" | "org_home";
export const SURFACES: Surface[] = ["patient_home", "patient_nav", "org_home"];

const section = (type: string, order: number, title: string | null = null): UiSectionData => ({
  id: type,
  type,
  title,
  visible: true,
  order,
  props: {},
});

export const UI_DEFAULTS: Record<Surface, { sections: UiSectionData[]; navItems: UiNavItemData[] }> = {
  patient_home: {
    sections: [
      section("sponsor_banner", 0),
      section("quick_actions", 1),
      section("schedule", 2, "Today"),
      section("family", 3, "Family"),
      section("pulse_line", 4, "Your Pulse Line"),
      section("stats", 5),
      section("records_glance", 6, "Recent records"),
      section("care_requests", 7, "Hospital requests"),
    ],
    navItems: [],
  },
  patient_nav: {
    sections: [],
    navItems: [
      { id: "home", label: "Home", icon: "house", route: "/app", visible: true },
      { id: "timeline", label: "Pulse Line", icon: "activity", route: "/app/timeline", visible: true },
      { id: "ai", label: "Ask AI", icon: "sparkles", route: "/app/ai", visible: true },
      { id: "records", label: "Records", icon: "folder-heart", route: "/app/records", visible: true },
      { id: "care", label: "Care", icon: "stethoscope", route: "/app/care", visible: true },
    ],
  },
  org_home: {
    sections: [section("stats", 0), section("encounters", 1, "Recent visits"), section("care_requests", 2, "Urgent requests"), section("staff", 3, "Team")],
    navItems: [],
  },
};

export async function getUiConfig(surface: Surface) {
  const [row] = await db.select().from(uiConfigsTable).where(eq(uiConfigsTable.surface, surface));
  if (row) {
    return {
      surface,
      version: row.version,
      sections: [...row.sections].sort((a, b) => a.order - b.order),
      navItems: row.navItems,
      flags: row.flags,
      updatedAt: iso(row.updatedAt)!,
    };
  }
  const d = UI_DEFAULTS[surface];
  return { surface, version: 0, sections: d.sections, navItems: d.navItems, flags: {}, updatedAt: new Date(0).toISOString() };
}

export async function saveUiConfig(
  surface: Surface,
  input: { sections: UiSectionData[]; navItems: UiNavItemData[]; flags?: Record<string, unknown> },
) {
  const current = await getUiConfig(surface);
  const sections = input.sections.map((s, i) => ({ ...s, order: s.order ?? i, props: s.props ?? {} }));
  await db
    .insert(uiConfigsTable)
    .values({ surface, version: current.version + 1, sections, navItems: input.navItems, flags: input.flags ?? {}, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: uiConfigsTable.surface,
      set: { version: current.version + 1, sections, navItems: input.navItems, flags: input.flags ?? {}, updatedAt: new Date() },
    });
  return getUiConfig(surface);
}
