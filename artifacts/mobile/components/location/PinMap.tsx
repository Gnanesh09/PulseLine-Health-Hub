/**
 * Web map for the Expo web build: Leaflet with OpenStreetMap tiles (no key),
 * mounted on the DOM node behind a react-native-web View. iOS/Android use
 * PinMap.native.tsx instead.
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Circle, Map as LeafletMap, Marker } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useColors } from '@/hooks/useColors';
import { radius } from '@/constants/layout';
import type { LatLng, PinMapProps } from './types';

const INDIA: [number, number] = [22.6, 79.0];
const PIN_HTML = `<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M17 43c-1-6-15-15.5-15-26.5C2 8 8.7 1.5 17 1.5S32 8 32 16.5C32 27.5 18 37 17 43z" fill="#f53b2a" stroke="#fff" stroke-width="2.5"/>
  <circle cx="17" cy="16.5" r="5.5" fill="#fff"/>
</svg>`;

export function PinMap({ point, accuracyM, focus, onPick, height = 240 }: PinMapProps) {
  const c = useColors();
  const host = useRef<React.ComponentRef<typeof View>>(null);
  const L = useRef<typeof import('leaflet') | null>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const circle = useRef<Circle | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const latest = useRef({ point, accuracyM });
  latest.current = { point, accuracyM };

  const sync = (p: LatLng | null, acc: number | null) => {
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
          title: 'Your pin. Drag to move.',
          icon: leaflet.divIcon({ html: PIN_HTML, className: 'pl-map-pin', iconSize: [34, 44], iconAnchor: [17, 43] }),
        })
        .addTo(m);
      marker.current.on('dragend', () => {
        const at = marker.current!.getLatLng();
        pick.current({ latitude: at.lat, longitude: at.lng });
      });
    } else marker.current.setLatLng(ll);
    if (acc != null && acc > 0) {
      if (!circle.current) {
        circle.current = leaflet
          .circle(ll, { radius: acc, color: '#f53b2a', weight: 1, fillColor: '#f53b2a', fillOpacity: 0.1, interactive: false })
          .addTo(m);
      } else circle.current.setLatLng(ll).setRadius(acc);
    } else {
      circle.current?.remove();
      circle.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((mod) => {
      const el = host.current as unknown as HTMLElement | null;
      if (cancelled || !el || map.current) return;
      const leaflet = (mod as { default?: typeof import('leaflet') }).default ?? mod;
      L.current = leaflet;
      const m = leaflet.map(el, { attributionControl: false, scrollWheelZoom: false });
      leaflet.control.attribution({ prefix: false }).addTo(m);
      leaflet
        .tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        })
        .addTo(m);
      m.on('click', (e) => pick.current({ latitude: e.latlng.lat, longitude: e.latlng.lng }));
      map.current = m;
      const p = latest.current.point;
      if (p) m.setView([p.latitude, p.longitude], 17);
      else m.setView(INDIA, 4);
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

  useEffect(() => {
    sync(point, accuracyM);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.latitude, point?.longitude, accuracyM]);

  useEffect(() => {
    const m = map.current;
    if (!focus || !m || !point) return;
    m.flyTo([point.latitude, point.longitude], Math.max(m.getZoom(), accuracyM != null && accuracyM > 500 ? 14 : 17), { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  return (
    <View
      ref={host}
      testID="map-location"
      accessibilityLabel="Map. Tap to place your pin, or drag the pin."
      style={[styles.box, { height, borderColor: c.lineStrong, backgroundColor: c.subtle }]}
    />
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', borderRadius: radius.md, borderWidth: 1, overflow: 'hidden', zIndex: 0 },
});
