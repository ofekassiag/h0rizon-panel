// Decodes one region file into a 128×128 terrain tile off the main thread (@h0/core/minecraft/region).
import { regionTile } from '@h0/core/minecraft/region';

type In = { id: number; buf: ArrayBuffer };

self.onmessage = async (e: MessageEvent<In>) => {
  const { id, buf } = e.data;
  try {
    const px = await regionTile(new Uint8Array(buf));
    (self as unknown as Worker).postMessage({ id, px }, [px.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
