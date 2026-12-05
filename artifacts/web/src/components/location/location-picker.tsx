"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, LocateFixed, MapPin, Search, X } from "lucide-react";
import { reverseGeocode, searchPlaces, type GeoPlace } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { MapCanvas } from "./map-canvas";

/** How the current pin was chosen; drives the accuracy note. */
export type PinSource = "gps" | "search" | "pin" | "saved";

export type PickedLocation = {
  latitude: number | null;
  longitude: number | null;
  /** Only known for a GPS fix (or a saved spot that came from one). */
  accuracyM: number | null;
  source: PinSource | null;
  address: string;
  city: string;
  state: string;
  pincode: string;
};

export const emptyLocation: PickedLocation = { latitude: null, longitude: null, accuracyM: null, source: null, address: "", city: "", state: "", pincode: "" };

/** Picker state from a saved profile. */
export function fromProfile(p: {
  homeLocation?: { latitude: number; longitude: number; accuracyM?: number | null; address?: string | null } | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
}): PickedLocation {
  const h = p.homeLocation;
  return {
    latitude: h?.latitude ?? null,
    longitude: h?.longitude ?? null,
    accuracyM: h?.accuracyM ?? null,
    source: h ? "saved" : null,
    address: h?.address ?? "",
    city: p.city ?? "",
    state: p.state ?? "",
    pincode: p.pincode ?? "",
  };
}

export const hasPoint = (l: PickedLocation) => l.latitude != null && l.longitude != null;

/**
 * The home point as the API wants it, or undefined when no pin was placed.
 * `address` is the street/area line; city, state and pincode are saved as their own profile fields.
 */
export function homeLocationPayload(l: PickedLocation) {
  if (l.latitude == null || l.longitude == null) return undefined;
  const address = l.address.trim();
  return {
    latitude: l.latitude,
    longitude: l.longitude,
    ...(l.accuracyM != null ? { accuracyM: l.accuracyM } : {}),
    ...(address ? { address: address.slice(0, 300) } : {}),
  };
}

export function accuracyNote(l: PickedLocation): string | null {
  if (!hasPoint(l)) return null;
  const m = l.accuracyM != null ? Math.round(l.accuracyM) : null;
  const dist = m == null ? null : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
  switch (l.source) {
    case "gps":
      return m != null && m > 100 ? `Accurate to about ${dist}. Drag the pin onto your building to be exact.` : `Accurate to about ${dist}.`;
    case "search":
      return "Approximate, from the address search. Drag the pin onto your building.";
    case "pin":
      return "Pin placed by you.";
    case "saved":
      return dist ? `Saved spot, accurate to about ${dist}.` : "Saved spot.";
    default:
      return null;
  }
}

type GeoError = "denied" | "unavailable" | "unsupported";

function currentPosition(): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return reject("unsupported" as GeoError);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject((e.code === e.PERMISSION_DENIED ? "denied" : "unavailable") as GeoError),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  });
}

const GEO_ERRORS: Record<GeoError, string> = {
  denied: "Location access is blocked. Allow it in your browser, or search for your address instead.",
  unavailable: "Couldn't get a GPS fix. Try again near a window, or search for your address.",
  unsupported: "This browser can't share its location. Search for your address instead.",
};

const errText = (e: unknown, fallback: string) => {
  const d = (e as { data?: { error?: string } })?.data;
  return d?.error ?? fallback;
};

/**
 * "Your home location": GPS button, address search, a map with a draggable
 * pin, and address fields filled from the pin (still editable).
 */
export function LocationPicker({
  value,
  onChange,
  inputClassName,
  label = (t) => <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t}</span>,
  pinLabel = "home",
  required,
}: {
  value: PickedLocation;
  onChange: (next: PickedLocation) => void;
  inputClassName: string;
  label?: (text: string) => ReactNode;
  /** Used in hints: "Drop a pin on your home" / "on your hospital". */
  pinLabel?: string;
  /** City is required (organization sign-up). */
  required?: boolean;
}) {
  const [locating, setLocating] = useState(false);
  const [lookup, setLookup] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoPlace[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const reverseSeq = useRef(0);

  const fillFrom = (place: Pick<GeoPlace, "address" | "city" | "state" | "pincode">) => ({
    address: place.address ?? "",
    city: place.city ?? latest.current.city,
    state: place.state ?? latest.current.state,
    pincode: place.pincode ?? latest.current.pincode,
  });

  /** Fill the address fields from the pin; a newer pin move wins. */
  const describe = async (latitude: number, longitude: number) => {
    const seq = ++reverseSeq.current;
    setLookup(true);
    try {
      const place = await reverseGeocode({ latitude, longitude });
      if (seq !== reverseSeq.current) return;
      onChange({ ...latest.current, ...fillFrom(place) });
      setNote(null);
    } catch (e) {
      if (seq === reverseSeq.current) setNote(errText(e, "Couldn't look up this address. Type it in below."));
    } finally {
      if (seq === reverseSeq.current) setLookup(false);
    }
  };

  const useGps = async () => {
    setLocating(true);
    setNote(null);
    try {
      const p = await currentPosition();
      onChange({ ...latest.current, latitude: p.latitude, longitude: p.longitude, accuracyM: Math.round(p.accuracy), source: "gps" });
      setFocus((n) => n + 1);
      void describe(p.latitude, p.longitude);
    } catch (e) {
      setNote(GEO_ERRORS[(e as GeoError) in GEO_ERRORS ? (e as GeoError) : "unavailable"]);
    } finally {
      setLocating(false);
    }
  };

  const onPin = (p: { latitude: number; longitude: number }) => {
    onChange({ ...latest.current, latitude: p.latitude, longitude: p.longitude, accuracyM: null, source: "pin" });
    void describe(p.latitude, p.longitude);
  };

  // Debounced address search.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults(null);
      setSearchError(null);
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await searchPlaces({ q });
        if (live) {
          setResults(r);
          setSearchError(null);
        }
      } catch (e) {
        if (live) setSearchError(errText(e, "Address search isn't available right now. Drop the pin on the map instead."));
      } finally {
        if (live) setSearching(false);
      }
    }, 450);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const choose = (p: GeoPlace) => {
    reverseSeq.current++;
    onChange({ ...latest.current, latitude: p.latitude, longitude: p.longitude, accuracyM: null, source: "search", ...fillFrom(p) });
    setFocus((n) => n + 1);
    setQuery("");
    setResults(null);
    setNote(null);
  };

  const set = (k: "address" | "city" | "state" | "pincode") => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...value, [k]: k === "pincode" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value });

  const acc = accuracyNote(value);
  const point = hasPoint(value) ? { latitude: value.latitude!, longitude: value.longitude! } : null;

  return (
    <div className="space-y-3" data-testid="location-picker">
      <button
        type="button"
        onClick={useGps}
        disabled={locating}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#f53b2a] bg-[#fff1ee] text-[15px] font-semibold text-[#c4281a] transition hover:bg-[#ffe6e0] disabled:opacity-60"
        data-testid="button-use-current-location"
      >
        {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
        {locating ? "Finding you..." : "Use my current location"}
      </button>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (results?.[0]) choose(results[0]);
            }
          }}
          placeholder="Search your address, area or landmark"
          aria-label="Search address"
          className={cn(inputClassName, "pl-10 pr-10")}
          data-testid="input-address-search"
        />
        {searching ? (
          <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-ink-3" />
        ) : query ? (
          <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:bg-subtle" aria-label="Clear search">
            <X className="h-4 w-4" />
          </button>
        ) : null}
        {(results || searchError) && query.trim().length >= 3 && (
          <div className="absolute inset-x-0 top-[calc(100%+6px)] z-20 max-h-64 overflow-auto rounded-2xl border border-line-strong bg-white p-1 shadow-float" role="listbox" data-testid="list-address-results">
            {searchError ? (
              <div className="px-3 py-2.5 text-[13px] text-ink-3">{searchError}</div>
            ) : !results?.length ? (
              <div className="px-3 py-2.5 text-[13px] text-ink-3">No matches. Try a nearby landmark or drop the pin on the map.</div>
            ) : (
              results.map((r, i) => (
                <button
                  type="button"
                  key={`${r.latitude},${r.longitude},${i}`}
                  role="option"
                  aria-selected={false}
                  onClick={() => choose(r)}
                  className="flex w-full items-start gap-2 rounded-xl px-3 py-2.5 text-left hover:bg-subtle"
                  data-testid={`option-address-${i}`}
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#c4281a]" />
                  <span className="line-clamp-2 text-[13.5px] text-ink">{r.label}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <MapCanvas point={point} accuracyM={value.source === "gps" || value.source === "saved" ? value.accuracyM : null} focus={focus} onPick={onPin} />

      <div className="flex min-h-5 items-start gap-1.5 text-[12.5px] text-ink-3" aria-live="polite" data-testid="text-location-accuracy">
        {lookup ? (
          <><Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" /> Finding the address for this spot...</>
        ) : note ? (
          <span className="text-[#a52a1d]">{note}</span>
        ) : acc ? (
          <><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c4281a]" /> {acc}</>
        ) : (
          <span>Use your location, search, or tap the map to drop a pin on your {pinLabel}.</span>
        )}
      </div>

      <label className="block">
        {label("Address")}
        <input value={value.address} onChange={set("address")} placeholder="Flat, building, street, area" className={inputClassName} data-testid="input-address" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          {label("City")}
          <input required={required} value={value.city} onChange={set("city")} placeholder="Pune" className={inputClassName} data-testid="input-city" />
        </label>
        <label className="block">
          {label("State")}
          <input value={value.state} onChange={set("state")} placeholder="Maharashtra" className={inputClassName} data-testid="input-state" />
        </label>
      </div>
      <label className="block">
        {label("Pincode")}
        <input inputMode="numeric" maxLength={6} value={value.pincode} onChange={set("pincode")} placeholder="411001" className={inputClassName} data-testid="input-pincode" />
      </label>
    </div>
  );
}
