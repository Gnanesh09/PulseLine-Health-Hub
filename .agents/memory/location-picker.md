---
name: Map location picker and geocoding
description: Rules for the home/org map pin, geocoding proxy and location order; how to verify the picker in a headless browser.
---

- Location order is live GPS (or a fix under 15 min old) > saved home map pin > older GPS > city centre. A fresh GPS fix must beat the home pin, otherwise a patient away from home gets hospitals near home during an SOS.
  **Why:** the task required "live GPS first"; the home pin is the fallback, not the default.
- Accuracy is stored only from a GPS fix; a searched or dragged pin saves null accuracy.
- Geocoding only goes through the API proxy (Nominatim, 1 req/s, cached, per-IP budget, India only). Clients never call Nominatim directly.
  **Why:** Nominatim's usage policy (identifying UA, 1 req/s, caching) and no API keys allowed.
- Org sign-up on web requires a pin before submit; the API accepts sign-ups without coordinates (older clients).
- react-native-maps is imported only from `PinMap.native.tsx`; `PinMap.tsx` (Leaflet) is the web/TS default. Metro handles `leaflet/dist/leaflet.css` on web.
- Verifying in headless Chromium: CDP geolocation grants don't stick, so stub `navigator.geolocation.getCurrentPosition` from the page script. Web must be loaded at `http://127.0.0.1:80` (shared proxy), not the Next dev port, or `/api` calls never resolve. Set the `pl_session` cookie to the bearer token for web.
