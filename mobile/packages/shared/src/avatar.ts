import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
/** Galereyadan rasm: kvadrat qirqiladi, 512 px JPEG qilinadi. Bekor qilinsa null. */
export async function pickSquarePhoto(size = 512): Promise<{ uri: string; blob: Blob } | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  const s = Math.min(a.width, a.height);
  const ref = await ImageManipulator.manipulate(a.uri).crop({ originX: Math.floor((a.width - s) / 2), originY: Math.floor((a.height - s) / 2), width: s, height: s }).resize({ width: Math.min(size, s) }).renderAsync();
  const out = await ref.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
  return { uri: out.uri, blob: await (await fetch(out.uri)).blob() };
}
/** Mahsulot rasmi: nisbat saqlanadi, eni 1200 px gacha. */
export async function pickPhoto(width = 1200): Promise<{ uri: string; blob: Blob } | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const a = r.canceled ? null : r.assets[0];
  if (!a) return null;
  const ref = await ImageManipulator.manipulate(a.uri).resize({ width: Math.min(width, a.width) }).renderAsync();
  const out = await ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return { uri: out.uri, blob: await (await fetch(out.uri)).blob() };
}
