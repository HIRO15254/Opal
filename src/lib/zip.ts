// Minimal ZIP reader for the exporter's download (stored or deflated entries only).
// Uses the browser's DecompressionStream, so it needs no dependency.

export interface ZipEntry {
  name: string;
  read: () => Promise<Uint8Array>;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** List the files in a ZIP archive. Directories are skipped. */
export function readZip(buf: ArrayBuffer): Array<ZipEntry> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // End of central directory: signature 0x06054b50, searched from the end (comment ≤ 64 KiB).
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i--) {
    if (view.getUint32(i, true) === 0x06_05_4b_50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error("Not a ZIP file");
  }
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries: Array<ZipEntry> = [];
  for (let k = 0; k < count; k++) {
    if (view.getUint32(p, true) !== 0x02_01_4b_50) {
      throw new Error("Broken ZIP directory");
    }
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) {
      continue;
    }
    entries.push({
      name,
      read: async () => {
        const lNameLen = view.getUint16(local + 26, true);
        const lExtraLen = view.getUint16(local + 28, true);
        const start = local + 30 + lNameLen + lExtraLen;
        const data = bytes.subarray(start, start + size);
        if (method === 0) {
          return data;
        }
        if (method === 8) {
          return inflateRaw(data);
        }
        throw new Error(`Unsupported compression in ${name}`);
      },
    });
  }
  return entries;
}
