import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const KEY = 'ke-sound';
let player: AudioPlayer | null = null, on = true;
/** Har ilova o'z signalini beradi (assets/alert.wav). */
export async function initSound(source: number) {
  on = (await AsyncStorage.getItem(KEY)) !== '0';
  if (!player) { player = createAudioPlayer(source); await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {}); }
}
export const isSoundOn = () => on;
export async function setSoundOn(v: boolean) { on = v; await AsyncStorage.setItem(KEY, v ? '1' : '0'); }
export function playAlert() { if (!on || !player) return; void player.seekTo(0); player.play(); }
