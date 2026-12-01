/**
 * Holds the signed-in bearer token in memory and on disk.
 * The API client reads it before every request (see lib/api.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'pulseline.session.token';
let current: string | null = null;

export function getToken(): string | null {
  return current;
}

export async function loadToken(): Promise<string | null> {
  current = await AsyncStorage.getItem(KEY);
  return current;
}

export async function saveToken(token: string | null): Promise<void> {
  current = token;
  if (token) await AsyncStorage.setItem(KEY, token);
  else await AsyncStorage.removeItem(KEY);
}
