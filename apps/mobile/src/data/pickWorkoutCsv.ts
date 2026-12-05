import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

const maxBytes = 10 * 1024 * 1024;

export async function pickWorkoutCsv() {
  const result = await getDocumentAsync({ copyToCacheDirectory: true, base64: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const nativeFile = Platform.OS === 'web' ? null : new File(asset.uri);
  try {
    if ((asset.size ?? nativeFile?.size ?? 0) > maxBytes) throw new Error('Choose a CSV file smaller than 10 MB.');
    if (nativeFile) return await nativeFile.text();
    if (asset.file) return await asset.file.text();
    throw new Error('Could not read that file.');
  } finally {
    if (nativeFile) {
      try { nativeFile.delete(); } catch { /* The temporary copy may already be gone. */ }
    } else {
      URL.revokeObjectURL(asset.uri);
    }
  }
}
