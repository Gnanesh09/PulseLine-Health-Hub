/**
 * Native map (react-native-maps, bundled in Expo Go, so no key is needed
 * there). Long-press and drag the pin, or tap the map to move it there.
 * Only imported on iOS/Android: react-native-maps breaks the web bundle.
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker, type MapPressEvent, type MarkerDragStartEndEvent } from 'react-native-maps';
import { useColors } from '@/hooks/useColors';
import { radius } from '@/constants/layout';
import type { PinMapProps } from './types';

const INDIA = { latitude: 22.6, longitude: 79.0, latitudeDelta: 24, longitudeDelta: 24 };
const CLOSE = { latitudeDelta: 0.004, longitudeDelta: 0.004 };

export function PinMap({ point, accuracyM, focus, onPick, height = 240 }: PinMapProps) {
  const c = useColors();
  const map = useRef<MapView>(null);

  useEffect(() => {
    if (!focus || !point) return;
    const wide = accuracyM != null && accuracyM > 500;
    map.current?.animateToRegion({ ...point, ...(wide ? { latitudeDelta: 0.03, longitudeDelta: 0.03 } : CLOSE) }, 500);
    // Only fly when the point came from GPS or search, never on a drag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  return (
    <View style={[styles.box, { height, borderColor: c.lineStrong, backgroundColor: c.subtle }]} testID="map-location">
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={point ? { ...point, ...CLOSE } : INDIA}
        onPress={(e: MapPressEvent) => onPick(e.nativeEvent.coordinate)}
        showsUserLocation={false}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        accessibilityLabel="Map. Tap to place your pin, or drag the pin."
      >
        {point && accuracyM != null && accuracyM > 0 ? (
          <Circle center={point} radius={accuracyM} strokeColor="rgba(245,59,42,0.6)" fillColor="rgba(245,59,42,0.12)" strokeWidth={1} />
        ) : null}
        {point ? (
          <Marker
            coordinate={point}
            draggable
            pinColor={c.brand}
            onDragEnd={(e: MarkerDragStartEndEvent) => onPick(e.nativeEvent.coordinate)}
            title="Your pin"
            description="Hold and drag to move"
          />
        ) : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
});
