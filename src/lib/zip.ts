// Minimal ZIP reader for the exporter's download (stored or deflated entries only), and a writer
// for Opal's export. Uses the platform's (De)CompressionStream, so it needs no dependency.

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

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

function crc32(data: Uint8Array): number {
  let c = 0xff_ff_ff_ff;
  for (const b of data) {
    c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xff_ff_ff_ff) >>> 0;
}

/** Writes a ZIP of deflated entries. Entries are compressed as they are added. */
export class ZipWriter {
  #parts: Array<Uint8Array> = [];
  #central: Array<Uint8Array> = [];
  #offset = 0;
  #encoder = new TextEncoder();

  /** Add a file. `modified` is stored in local time, as ZIP has no time zone. */
  async add(name: string, data: Uint8Array, modified: Date): Promise<void> {
    const stream = new Blob([data.slice()])
      .stream()
      .pipeThrough(new CompressionStream("deflate-raw"));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    const nameBytes = this.#encoder.encode(name);
    const time =
      (modified.getHours() << 11) | (modified.getMinutes() << 5) | (modified.getSeconds() >> 1);
    const date =
      ((modified.getFullYear() - 1980) << 9) |
      ((modified.getMonth() + 1) << 5) |
      modified.getDate();
    const crc = crc32(data);

    // Fields shared by the local header (from offset 4) and the central record (from offset 6).
    const common = (view: DataView, at: number) => {
      view.setUint16(at, 20, true); // version needed: 2.0 (deflate)
      view.setUint16(at + 2, 0x08_00, true); // flags: UTF-8 names
      view.setUint16(at + 4, 8, true); // method: deflate
      view.setUint16(at + 6, time, true);
      view.setUint16(at + 8, date, true);
      view.setUint32(at + 10, crc, true);
      view.setUint32(at + 14, packed.length, true);
      view.setUint32(at + 18, data.length, true);
      view.setUint16(at + 22, nameBytes.length, true);
    };

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04_03_4b_50, true);
    common(lv, 4);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02_01_4b_50, true);
    cv.setUint16(4, 20, true); // version made by
    common(cv, 6);
    cv.setUint32(42, this.#offset, true);
    central.set(nameBytes, 46);

    this.#parts.push(local, packed);
    this.#central.push(central);
    this.#offset += local.length + packed.length;
  }

  /** The finished archive. */
  finish(): Uint8Array<ArrayBuffer> {
    const size = this.#central.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06_05_4b_50, true);
    ev.setUint16(8, this.#central.length, true);
    ev.setUint16(10, this.#central.length, true);
    ev.setUint32(12, size, true);
    ev.setUint32(16, this.#offset, true);
    const parts = [...this.#parts, ...this.#central, end];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let p = 0;
    for (const part of parts) {
      out.set(part, p);
      p += part.length;
    }
    return out;
  }
}
