export type LatLng = { latitude: number; longitude: number };

export type PinMapProps = {
  point: LatLng | null;
  /** Draws the accuracy circle (GPS fixes only). */
  accuracyM: number | null;
  /** Bumped when the point came from GPS or search, so the map flies there. */
  focus: number;
  onPick: (p: LatLng) => void;
  height?: number;
};
