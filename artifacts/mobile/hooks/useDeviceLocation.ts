/**
 * Asks for the phone's location once. Returns null coords if the user says no;
 * the server then falls back to the city on the profile.
 */
import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';

export type Coords = { latitude: number; longitude: number };

export function useDeviceLocation(auto = true) {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [status, setStatus] = useState<'idle' | 'asking' | 'granted' | 'denied'>('idle');

  const request = useCallback(async (): Promise<Coords | null> => {
    setStatus('asking');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setStatus('denied');
        return null;
      }
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const c = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setCoords(c);
      setStatus('granted');
      return c;
    } catch {
      setStatus('denied');
      return null;
    }
  }, []);

  useEffect(() => {
    if (auto) request();
  }, [auto, request]);

  return { coords, status, request };
}
