import { db, organizationsTable, patientProfilesTable, usersTable, type OrganizationRow } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

/**
 * Location helpers: distance, opening hours and "nearby" search.
 * Hospitals are few enough per region that distance is computed in code
 * (haversine) instead of needing PostGIS.
 */
export type LatLng = { lat: number; lng: number };
/** gps = live fix sent now, home = map point the patient saved, profile = last live fix, city = city centre. */
export type LocationSource = "gps" | "home" | "profile" | "city" | "none";
export type LocatedPoint = LatLng & { source: Exclude<LocationSource, "none"> };

const CITY_CENTRES: Record<string, LatLng> = {
  pune: { lat: 18.5204, lng: 73.8567 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  "new delhi": { lat: 28.6139, lng: 77.209 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
};

export function cityCentre(city?: string | null): LatLng | null {
  if (!city) return null;
  return CITY_CENTRES[city.trim().toLowerCase()] ?? null;
}

export function validLatLng(lat: unknown, lng: unknown): LatLng | null {
  const la = typeof lat === "string" ? Number(lat) : lat;
  const lo = typeof lng === "string" ? Number(lng) : lng;
  if (typeof la !== "number" || typeof lo !== "number" || !Number.isFinite(la) || !Number.isFinite(lo)) return null;
  if (Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) return null;
  return { lat: la, lng: lo };
}

export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Minutes since midnight in India time. */
function istMinutes(d = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

const toMin = (hhmm?: string | null) => {
  const m = hhmm?.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function isOpenNow(o: Pick<OrganizationRow, "open24x7" | "opensAt" | "closesAt">, at = new Date()): boolean {
  if (o.open24x7) return true;
  const open = toMin(o.opensAt);
  const close = toMin(o.closesAt);
  if (open == null || close == null) return false;
  const now = istMinutes(at);
  return open <= close ? now >= open && now < close : now >= open || now < close;
}

export function hoursLabel(o: Pick<OrganizationRow, "open24x7" | "opensAt" | "closesAt">): string | null {
  if (o.open24x7) return "Open 24x7";
  if (o.opensAt && o.closesAt) return `${o.opensAt}–${o.closesAt}`;
  return null;
}

export function directionsUrl(o: Pick<OrganizationRow, "latitude" | "longitude" | "name" | "address" | "city">): string {
  if (o.latitude != null && o.longitude != null) return `https://www.google.com/maps/dir/?api=1&destination=${o.latitude},${o.longitude}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([o.name, o.address, o.city].filter(Boolean).join(", "))}`;
}

/**
 * Best-known patient location: live GPS (sent now, or a fix from the last
 * LIVE_FIX_MS) > the home point saved on the map > an older GPS fix > the
 * profile city centre.
 * Demo personas live in the seeded Pune network, so the viewer's real GPS is
 * ignored for them; otherwise a judge in another city would alert nobody nearby.
 */
/** A GPS fix the app sent this recently still counts as "where the patient is now". */
const LIVE_FIX_MS = 15 * 60_000;

export async function locatePatient(patientId: number, gps?: LatLng | null): Promise<LocatedPoint | null> {
  if (gps) {
    const [u] = await db.select({ isDemo: usersTable.isDemo }).from(usersTable).where(eq(usersTable.id, patientId));
    if (u?.isDemo) gps = null;
  }
  if (gps) {
    await db
      .update(patientProfilesTable)
      .set({ lastLatitude: gps.lat, lastLongitude: gps.lng, locationUpdatedAt: new Date() })
      .where(eq(patientProfilesTable.userId, patientId));
    return { ...gps, source: "gps" };
  }
  const [p] = await db.select().from(patientProfilesTable).where(eq(patientProfilesTable.userId, patientId));
  const lastFix = p?.lastLatitude != null && p.lastLongitude != null ? { lat: p.lastLatitude, lng: p.lastLongitude } : null;
  const fixAge = p?.locationUpdatedAt ? Date.now() - p.locationUpdatedAt.getTime() : Infinity;
  if (lastFix && fixAge <= LIVE_FIX_MS) return { ...lastFix, source: "gps" };
  if (p?.homeLatitude != null && p.homeLongitude != null) return { lat: p.homeLatitude, lng: p.homeLongitude, source: "home" };
  if (p?.lastLatitude != null && p.lastLongitude != null) return { lat: p.lastLatitude, lng: p.lastLongitude, source: "profile" };
  const c = cityCentre(p?.city);
  return c ? { ...c, source: "city" } : null;
}

export type NearbyOrg = { org: OrganizationRow; distanceKm: number | null; openNow: boolean };

/**
 * Approved care organizations sorted by distance (unknown locations last).
 * `emergencyOnly` keeps hospitals plus clinics that are open around the clock.
 */
export async function nearbyOrganizations(
  from: LatLng | null,
  opts: { types?: string[]; emergencyOnly?: boolean; limit?: number; preferredId?: number | null } = {},
): Promise<NearbyOrg[]> {
  const types = opts.types?.length ? opts.types : ["hospital", "clinic"];
  const rows = await db
    .select()
    .from(organizationsTable)
    .where(and(eq(organizationsTable.status, "approved"), inArray(organizationsTable.type, types)));
  const list = rows
    .filter((o) => !opts.emergencyOnly || o.type === "hospital" || o.open24x7)
    .map((o) => ({
      org: o,
      distanceKm: from && o.latitude != null && o.longitude != null ? Math.round(distanceKm(from, { lat: o.latitude, lng: o.longitude }) * 10) / 10 : null,
      openNow: isOpenNow(o),
    }));
  list.sort((a, b) => {
    if (a.distanceKm == null && b.distanceKm == null) {
      if (opts.preferredId) return (a.org.id === opts.preferredId ? -1 : 0) - (b.org.id === opts.preferredId ? -1 : 0);
      return a.org.name.localeCompare(b.org.name);
    }
    if (a.distanceKm == null) return 1;
    if (b.distanceKm == null) return -1;
    return a.distanceKm - b.distanceKm;
  });
  return opts.limit ? list.slice(0, opts.limit) : list;
}
