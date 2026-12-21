import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from './theme';
/** Pastki navigatsiya uslubi (uchala ilovada bir xil): yozuvlar kesilmaydi, iPhone/Android pastki chizig'i hisobga olinadi. */
export function useTabBarOptions() {
  const { bottom } = useSafeAreaInsets();
  return {
    headerShown: false, tabBarActiveTintColor: C.green, tabBarInactiveTintColor: C.sub, tabBarHideOnKeyboard: true, tabBarLabelStyle: { fontSize: 11, fontWeight: '700' as const },
    tabBarStyle: { backgroundColor: '#fff', borderTopColor: C.line, height: 68 + bottom, paddingTop: 5, paddingBottom: bottom + 4, overflow: 'visible' as const },
  };
}
