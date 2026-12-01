/**
 * Connects the app to the shared PulseLine API (artifacts/api-server).
 * All data calls go through the generated hooks in @workspace/api-client-react;
 * this file only sets the base URL, the bearer token and a few file helpers.
 */
import { Platform } from 'react-native';
import { setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';
import { File as FsFile } from 'expo-file-system';
import { getToken } from '@/lib/session';

const domain = process.env.EXPO_PUBLIC_DOMAIN;
export const API_ORIGIN = domain ? `https://${domain}` : '';

setBaseUrl(API_ORIGIN || null);
setAuthTokenGetter(() => getToken());

/** Turns an API path like /api/patient/records/1/file into a full URL. */
export function apiUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${API_ORIGIN}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Image source for a private file served by the API (needs the bearer token). */
export function authedImage(path: string | null | undefined) {
  if (!path) return null;
  const token = getToken();
  return {
    uri: apiUrl(path),
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  };
}

export type PickedFile = { uri: string; name: string; mimeType: string };

/**
 * A file part that FormData can upload on every platform.
 * - Web: a real browser File.
 * - iOS/Android: Expo's fetch rejects the old React Native `{ uri, name, type }`
 *   shape ("Unsupported FormDataPart implementation"). It accepts any object
 *   with `bytes()`, `name` and `type`, so we hand it one backed by the file on disk.
 */
export async function toUploadBlob(file: PickedFile): Promise<Blob> {
  if (Platform.OS === 'web') {
    const res = await fetch(file.uri);
    const blob = await res.blob();
    return new File([blob], file.name, { type: file.mimeType || blob.type });
  }
  const disk = new FsFile(file.uri);
  const type = file.mimeType || disk.type || 'application/octet-stream';
  const part = {
    name: file.name,
    type,
    size: disk.size ?? 0,
    bytes: () => disk.bytes(),
    arrayBuffer: async () => (await disk.bytes()).buffer,
  };
  return part as unknown as Blob;
}

/** Reads the `error` message the API sends back, or a friendly fallback. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const data = (err as { data?: { error?: string } } | null)?.data;
  if (data && typeof data.error === 'string') return data.error;
  if (err instanceof Error && err.message && !err.message.startsWith('HTTP')) return err.message;
  return fallback;
}
