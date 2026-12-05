"use client";

import { useEffect, useRef } from "react";
import type { Circle, Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { cn } from "@/lib/utils";

export type LatLng = { latitude: number; longitude: number };

/** All of India when nothing has been picked yet. */
const INDIA = { center: [22.6, 79.0] as [number, number], zoom: 4 };

const PIN_HTML = `<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M17 43c-1-6-15-15.5-15-26.5C2 8 8.7 1.5 17 1.5S32 8 32 16.5C32 27.5 18 37 17 43z" fill="#f53b2a" stroke="#fff" stroke-width="2.5"/>
  <circle cx="17" cy="16.5" r="5.5" fill="#fff"/>
</svg>`;

/**
 * Leaflet + OpenStreetMap tiles (no key). The pin is draggable and a tap on
 * the map moves it there. `focus` changes when the point came from GPS or
 * search, so the map flies to it; a drag never moves the camera.
 */
export function MapCanvas({
  point,
  accuracyM,
  focus,
  onPick,
  className,
}: {
  point: LatLng | null;
  accuracyM: number | null;
  focus: number;
  onPick: (p: LatLng) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const circle = useRef<Circle | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const latest = useRef({ point, accuracyM });
  latest.current = { point, accuracyM };

  // Create the map once (Leaflet touches `window`, so it is loaded on the client only).
  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((mod) => {
      if (cancelled || !el.current || map.current) return;
      const leaflet = mod.default ?? mod;
      L.current = leaflet;
      const m = leaflet.map(el.current, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
      leaflet.control.attribution({ prefix: false }).addTo(m);
      leaflet
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        })
        .addTo(m);
      m.on("click", (e) => pick.current({ latitude: e.latlng.lat, longitude: e.latlng.lng }));
      map.current = m;
      const p = latest.current.point;
      if (p) m.setView([p.latitude, p.longitude], 17);
      else m.setView(INDIA.center, INDIA.zoom);
      sync(latest.current.point, latest.current.accuracyM);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
      circle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sync(p: LatLng | null, acc: number | null) {
    const leaflet = L.current;
    const m = map.current;
    if (!leaflet || !m) return;
    if (!p) {
      marker.current?.remove();
      circle.current?.remove();
      marker.current = null;
      circle.current = null;
      return;
    }
    const ll: [number, number] = [p.latitude, p.longitude];
    if (!marker.current) {
      marker.current = leaflet
        .marker(ll, {
          draggable: true,
          autoPan: true,
          keyboard: true,
          title: "Your home. Drag to move.",
          icon: leaflet.divIcon({ html: PIN_HTML, className: "pl-map-pin", iconSize: [34, 44], iconAnchor: [17, 43] }),
        })
        .addTo(m);
      marker.current.on("dragend", () => {
        const at = marker.current!.getLatLng();
        pick.current({ latitude: at.lat, longitude: at.lng });
      });
    } else marker.current.setLatLng(ll);
    if (acc != null && acc > 0) {
      if (!circle.current) {
        circle.current = leaflet
          .circle(ll, { radius: acc, color: "#f53b2a", weight: 1, fillColor: "#f53b2a", fillOpacity: 0.1, interactive: false })
          .addTo(m);
      } else circle.current.setLatLng(ll).setRadius(acc);
    } else {
      circle.current?.remove();
      circle.current = null;
    }
  }

  useEffect(() => {
    sync(point, accuracyM);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.latitude, point?.longitude, accuracyM]);

  useEffect(() => {
    if (!focus || !map.current || !point) return;
    map.current.flyTo([point.latitude, point.longitude], Math.max(map.current.getZoom(), accuracyM && accuracyM > 500 ? 14 : 17), { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  return (
    <div
      ref={el}
      role="application"
      aria-label="Map. Tap to place your pin, or drag the pin."
      className={cn("relative isolate z-0 h-60 w-full overflow-hidden rounded-2xl border border-line-strong bg-[#f3ece6]", className)}
      data-testid="map-location"
    />
  );
}
