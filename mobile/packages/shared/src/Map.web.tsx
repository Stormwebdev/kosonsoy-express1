// Brauzerda sinash uchun: aynan shu xarita sahifasi iframe ichida.
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { MAP_HTML } from './map-html';
import { handleMessage, mapState, type MapProps } from './map-types';
export type { MapMarker, MapProps, MarkerKind } from './map-types';

export function MapView(props: MapProps) {
  const ref = useRef<any>(null), [ready, setReady] = useState(0), p = useRef(props);
  p.current = props;
  const json = JSON.stringify(mapState(props));
  useEffect(() => {
    const on = (e: any) => { if (e.source === ref.current?.contentWindow && e.data?.keMap) handleMessage(e.data.keMap, p.current, () => setReady(n => n + 1)); };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => { if (ready) ref.current?.contentWindow?.postMessage({ keSet: JSON.parse(json) }, '*'); }, [json, ready]);
  return <View style={[{ overflow: 'hidden' }, props.style]}>{React.createElement('iframe', { ref, srcDoc: MAP_HTML, title: 'Xarita', style: { border: 0, width: '100%', height: '100%', flex: 1 } })}</View>;
}
