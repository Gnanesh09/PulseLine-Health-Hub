import { env } from "../config/env";
import { HttpError } from "../lib/http";
import { logger } from "../lib/logger";

/**
 * Address search and reverse geocoding through OpenStreetMap Nominatim.
 *
 * The apps never call Nominatim directly. Its usage policy asks for an
 * identifying User-Agent, at most one request per second and caching, so all
 * lookups go through one queue here, results are cached, and each client IP
 * gets its own small budget so one busy screen can't starve everyone else.
 * No key is needed; when Nominatim is unreachable the routes answer 503 and
 * the map pin still works on its own.
 */
export type GeoPlace = {
  label: string;
  latitude: number;
  longitude: number;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
};

const USER_AGENT = `PulseLine/0.1 (healthcare app; ${env.publicUrl ?? "https://github.com/Gnanesh09/pulselinedemo"})`;
const MIN_GAP_MS = 1_100;
const MAX_QUEUE_WAIT_MS = 6_000;
const CACHE_TTL_MS = 24 * 3600_000;
const CACHE_MAX = 1_000;
const PER_IP_PER_MIN = 40;

// ------------------------------------------------------------------ cache
const cache = new Map<string, { at: number; value: unknown }>();
function cached<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  // Refresh recency (Map keeps insertion order, so the oldest entry is evicted first).
  cache.delete(key);
  cache.set(key, hit);
  return hit.value as T;
}
function remember(key: string, value: unknown) {
  cache.set(key, { at: Date.now(), value });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
}

// ------------------------------------------------------------------ rate limits
const perIp = new Map<string, number[]>();
export function checkClientBudget(ip: string) {
  const now = Date.now();
  const recent = (perIp.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= PER_IP_PER_MIN) throw new HttpError(429, "Too many address lookups. Wait a moment and try again.");
  recent.push(now);
  perIp.set(ip, recent);
  if (perIp.size > 5_000) perIp.clear();
}

/** One upstream request at a time, at least MIN_GAP_MS apart. */
let nextSlot = 0;
async function upstreamSlot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  if (at - now > MAX_QUEUE_WAIT_MS) throw new HttpError(503, "Address search is busy. Try again in a few seconds.");
  nextSlot = at + MIN_GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

async function nominatim(path: string, params: Record<string, string>): Promise<unknown> {
  await upstreamSlot();
  const url = `${env.nominatimUrl}${path}?${new URLSearchParams({ format: "jsonv2", addressdetails: "1", "accept-language": "en", ...params })}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(7_000) });
    if (res.status === 429) {
      nextSlot = Date.now() + 10_000;
      throw new Error("429 from Nominatim");
    }
    if (!res.ok) throw new Error(`${res.status} from Nominatim`);
    return await res.json();
  } catch (err) {
    logger.warn({ err: String(err), path }, "Geocoding failed");
    throw new HttpError(503, "Address search is unavailable right now. You can still drag the pin to your home.");
  }
}

// ------------------------------------------------------------------ shaping
type NominatimPlace = {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  address?: Record<string, string>;
};

function toPlace(p: NominatimPlace): GeoPlace {
  const a = p.address ?? {};
  const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.city_district ?? a.state_district ?? a.county ?? null;
  const area = a.suburb ?? a.neighbourhood ?? a.quarter ?? a.hamlet ?? null;
  const named = p.name && p.name !== a.road && p.name !== area && p.name !== city ? p.name : null;
  const line = [named, [a.house_number, a.road].filter(Boolean).join(" ") || null, area].filter(Boolean);
  const pin = a.postcode?.replace(/\s/g, "") ?? null;
  return {
    label: p.display_name,
    latitude: Number(p.lat),
    longitude: Number(p.lon),
    address: line.length ? [...new Set(line)].join(", ") : null,
    city,
    state: a.state ?? null,
    pincode: pin && /^\d{6}$/.test(pin) ? pin : (pin ?? null),
  };
}

export async function searchPlaces(q: string): Promise<GeoPlace[]> {
  const query = q.trim().replace(/\s+/g, " ").slice(0, 200);
  if (query.length < 3) return [];
  const key = `s:${query.toLowerCase()}`;
  const hit = cached<GeoPlace[]>(key);
  if (hit) return hit;
  // PulseLine's hospital network is in India; keep results there.
  const data = (await nominatim("/search", { q: query, limit: "6", countrycodes: "in" })) as NominatimPlace[];
  const out = Array.isArray(data) ? data.map(toPlace).filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)) : [];
  remember(key, out);
  return out;
}

export async function reverseGeocode(lat: number, lng: number): Promise<GeoPlace | null> {
  // ~1 m grid: a pin dropped twice in the same spot hits the cache.
  const key = `r:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const hit = cached<GeoPlace | null>(key);
  if (hit !== undefined) return hit;
  const data = (await nominatim("/reverse", { lat: String(lat), lon: String(lng), zoom: "18" })) as NominatimPlace & { error?: string };
  const out = data && !data.error && data.lat ? { ...toPlace(data), latitude: lat, longitude: lng } : null;
  remember(key, out);
  return out;
}
