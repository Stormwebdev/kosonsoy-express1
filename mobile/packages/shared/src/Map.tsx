// Xarita: Leaflet + OpenStreetMap (saytdagi texnologiya), WebView ichida. Google Maps kaliti talab qilinmaydi.
import React, { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { MAP_HTML } from './map-html';
import { handleMessage, mapState, type MapProps } from './map-types';
export type { MapMarker, MapProps, MarkerKind } from './map-types';

const BASE = 'https://kosonsoy-express1.vercel.app/'; // OSM plitka serveri Referer talab qiladi
const EXTERNAL = /^https:\/\/(leafletjs\.com|www\.openstreetmap\.org)/;

export function MapView(props: MapProps) {
  const ref = useRef<WebView<object>>(null), [ready, setReady] = useState(0);
  const json = JSON.stringify(mapState(props));
  useEffect(() => { if (ready) ref.current?.injectJavaScript(`window.KE&&KE.set(${json});true;`); }, [json, ready]);
  return <View style={[{ overflow: 'hidden', backgroundColor: '#e7eadf' }, props.style]}>
    <WebView<object> ref={ref} source={{ html: MAP_HTML, baseUrl: BASE }} originWhitelist={['*']} style={{ flex: 1, backgroundColor: '#e7eadf' }}
      onMessage={e => handleMessage(e.nativeEvent.data, props, () => setReady(n => n + 1))}
      onContentProcessDidTerminate={() => ref.current?.reload()} onRenderProcessGone={() => ref.current?.reload()}
      onShouldStartLoadWithRequest={r => { if (EXTERNAL.test(r.url)) { void Linking.openURL(r.url); return false; } return r.url === BASE || r.url.startsWith('about:') || r.url.startsWith('data:'); }}
      scrollEnabled={false} nestedScrollEnabled setSupportMultipleWindows={false} />
  </View>;
}
