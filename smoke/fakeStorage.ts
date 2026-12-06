/* Smoke pages only: uploads stay in memory as object URLs. */
export type FirebaseStorage = { fake: true };
type Ref = { path: string };
const files = new Map<string, string>();
(window as unknown as { __uploads: Map<string, string> }).__uploads = files;
export const getStorage = (): FirebaseStorage => ({ fake: true });
export const connectStorageEmulator = () => undefined;
export const ref = (_s: unknown, path: string): Ref => ({ path });
export async function uploadBytes(r: Ref, blob: Blob) {
  files.set(r.path, URL.createObjectURL(blob));
  (window as unknown as { __sizes: Record<string, number> }).__sizes = { ...((window as unknown as { __sizes?: Record<string, number> }).__sizes ?? {}), [r.path]: blob.size };
  return { ref: r };
}
export function uploadBytesResumable(r: Ref, blob: Blob) {
  return {
    on(_ev: string, progress: (s: { bytesTransferred: number; totalBytes: number }) => void, _err: (e: unknown) => void, done: () => void) {
      let sent = 0;
      const t = setInterval(() => {
        sent = Math.min(blob.size, sent + Math.max(1, blob.size / 5));
        progress({ bytesTransferred: sent, totalBytes: blob.size });
        if (sent >= blob.size) {
          clearInterval(t);
          void uploadBytes(r, blob).then(done);
        }
      }, 60);
    },
  };
}
export async function getDownloadURL(r: Ref) {
  return files.get(r.path) ?? `/smoke/media/${r.path.split('/').pop()}`;
}
export async function deleteObject(r: Ref) {
  files.delete(r.path);
}
