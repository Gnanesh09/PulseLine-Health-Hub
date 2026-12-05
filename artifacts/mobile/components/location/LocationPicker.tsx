/**
 * "Your home location": GPS button, address search, a map with a draggable
 * pin, and address fields filled in from the pin (still editable).
 * Same behaviour as the web picker (artifacts/web/src/components/location).
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import { Feather } from '@expo/vector-icons';
import { reverseGeocode, searchPlaces, type GeoPlace, type PatientProfile } from '@workspace/api-client-react';
import { AppText, Button, Field, PressableScale } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { radius, space } from '@/constants/layout';
import { PinMap } from './PinMap';

export type PinSource = 'gps' | 'search' | 'pin' | 'saved';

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

export const emptyLocation: PickedLocation = { latitude: null, longitude: null, accuracyM: null, source: null, address: '', city: '', state: '', pincode: '' };

export function fromProfile(p: Pick<PatientProfile, 'homeLocation' | 'city' | 'state' | 'pincode'>): PickedLocation {
  const h = p.homeLocation;
  return {
    latitude: h?.latitude ?? null,
    longitude: h?.longitude ?? null,
    accuracyM: h?.accuracyM ?? null,
    source: h ? 'saved' : null,
    address: h?.address ?? '',
    city: p.city ?? '',
    state: p.state ?? '',
    pincode: p.pincode ?? '',
  };
}

/** The home point as the API wants it, or undefined when no pin was placed. */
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

function accuracyNote(l: PickedLocation): string | null {
  if (l.latitude == null || l.longitude == null) return null;
  const m = l.accuracyM != null ? Math.round(l.accuracyM) : null;
  const dist = m == null ? null : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
  switch (l.source) {
    case 'gps':
      return m != null && m > 100 ? `Accurate to about ${dist}. Drag the pin onto your building to be exact.` : `Accurate to about ${dist}.`;
    case 'search':
      return 'Approximate, from the address search. Drag the pin onto your building.';
    case 'pin':
      return 'Pin placed by you.';
    case 'saved':
      return dist ? `Saved spot, accurate to about ${dist}.` : 'Saved spot.';
    default:
      return null;
  }
}

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

export function LocationPicker({ value, onChange, pinLabel = 'home' }: { value: PickedLocation; onChange: (next: PickedLocation) => void; pinLabel?: string }) {
  const c = useColors();
  const [locating, setLocating] = useState(false);
  const [lookup, setLookup] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoPlace[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const reverseSeq = useRef(0);

  const fillFrom = (p: Pick<GeoPlace, 'address' | 'city' | 'state' | 'pincode'>) => ({
    address: p.address ?? '',
    city: p.city ?? latest.current.city,
    state: p.state ?? latest.current.state,
    pincode: p.pincode ?? latest.current.pincode,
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
      if (seq === reverseSeq.current) setNote(errorMessage(e, "Couldn't look up this address. Type it in below."));
    } finally {
      if (seq === reverseSeq.current) setLookup(false);
    }
  };

  const useGps = async () => {
    setLocating(true);
    setNote(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setNote('Location access is off. Allow it in Settings, or search for your address instead.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      const { latitude, longitude, accuracy } = pos.coords;
      haptic.tap();
      onChange({ ...latest.current, latitude, longitude, accuracyM: accuracy != null ? Math.round(accuracy) : null, source: 'gps' });
      setFocus((n) => n + 1);
      void describe(latitude, longitude);
    } catch {
      setNote("Couldn't get a GPS fix. Try again near a window, or search for your address.");
    } finally {
      setLocating(false);
    }
  };

  const onPin = (p: { latitude: number; longitude: number }) => {
    onChange({ ...latest.current, latitude: p.latitude, longitude: p.longitude, accuracyM: null, source: 'pin' });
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
        if (live) setSearchError(errorMessage(e, "Address search isn't available right now. Drop the pin on the map instead."));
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
    haptic.tap();
    onChange({ ...latest.current, latitude: p.latitude, longitude: p.longitude, accuracyM: null, source: 'search', ...fillFrom(p) });
    setFocus((n) => n + 1);
    setQuery('');
    setResults(null);
    setNote(null);
  };

  const acc = accuracyNote(value);
  const point = value.latitude != null && value.longitude != null ? { latitude: value.latitude, longitude: value.longitude } : null;
  const showResults = query.trim().length >= 3 && (results || searchError);

  return (
    <View style={{ gap: space.md }} testID="location-picker">
      <Button
        testID="button-use-current-location"
        label={locating ? 'Finding you...' : 'Use my current location'}
        icon="crosshair"
        variant="soft"
        size="md"
        loading={locating}
        onPress={useGps}
      />

      <View style={{ gap: space.sm }}>
        <Field
          testID="input-address-search"
          icon="search"
          placeholder="Search your address, area or landmark"
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          onSubmitEditing={() => results?.[0] && choose(results[0])}
          autoCorrect={false}
        />
        {searching ? (
          <View style={styles.inline}>
            <ActivityIndicator size="small" color={c.ink3} />
            <AppText variant="caption" color="ink3">
              Searching...
            </AppText>
          </View>
        ) : showResults ? (
          <View style={[styles.results, { backgroundColor: c.surface, borderColor: c.line }]} testID="list-address-results">
            {searchError ? (
              <AppText variant="label" color="ink3" style={styles.resultRow}>
                {searchError}
              </AppText>
            ) : !results?.length ? (
              <AppText variant="label" color="ink3" style={styles.resultRow}>
                No matches. Try a nearby landmark or drop the pin on the map.
              </AppText>
            ) : (
              results.map((r, i) => (
                <PressableScale key={`${r.latitude},${r.longitude},${i}`} testID={`option-address-${i}`} onPress={() => choose(r)} style={[styles.resultRow, styles.inline, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                  <Feather name="map-pin" size={15} color={c.brandInk} />
                  <AppText variant="label" numberOfLines={2} style={{ flex: 1 }}>
                    {r.label}
                  </AppText>
                </PressableScale>
              ))
            )}
          </View>
        ) : null}
      </View>

      <PinMap point={point} accuracyM={value.source === 'gps' || value.source === 'saved' ? value.accuracyM : null} focus={focus} onPick={onPin} />

      <View style={[styles.inline, { minHeight: 18, alignItems: 'flex-start' }]} testID="text-location-accuracy" accessibilityLiveRegion="polite">
        {lookup ? (
          <>
            <ActivityIndicator size="small" color={c.ink3} />
            <AppText variant="caption" color="ink3">
              Finding the address for this spot...
            </AppText>
          </>
        ) : note ? (
          <AppText variant="caption" color="brandInk" style={{ flex: 1 }}>
            {note}
          </AppText>
        ) : acc ? (
          <>
            <Feather name="map-pin" size={13} color={c.brandInk} style={{ marginTop: 1 }} />
            <AppText variant="caption" color="ink2" style={{ flex: 1 }}>
              {acc}
            </AppText>
          </>
        ) : (
          <AppText variant="caption" color="ink3" style={{ flex: 1 }}>
            Use your location, search, or tap the map to drop a pin on your {pinLabel}.
          </AppText>
        )}
      </View>

      <Field testID="input-address" label="Address" placeholder="Flat, building, street, area" value={value.address} onChangeText={(v) => onChange({ ...value, address: v })} />
      <Field testID="input-city" label="City" placeholder="Pune" value={value.city} onChangeText={(v) => onChange({ ...value, city: v })} />
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Field testID="input-state" label="State" placeholder="Maharashtra" value={value.state} onChangeText={(v) => onChange({ ...value, state: v })} />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            testID="input-pincode"
            label="Pincode"
            placeholder="411001"
            keyboardType="number-pad"
            maxLength={6}
            value={value.pincode}
            onChangeText={(v) => onChange({ ...value, pincode: digits(v) })}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  row: { flexDirection: 'row', gap: space.md },
  results: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  resultRow: { paddingHorizontal: space.md, paddingVertical: 12 },
});
