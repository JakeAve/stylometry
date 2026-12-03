const table = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Header fields little-endian: `fields` is [byteSize, value] pairs, in order.
function header(...fields: [number, number][]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(fields.reduce((n, [size]) => n + size, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return out;
}

/** A zip of `files` (deflated, UTF-8 names), stamped with `date` in local time. No Zip64. */
export async function zip(
  files: { path: string; data: string | Uint8Array }[],
  date = new Date(),
): Promise<Blob> {
  if (files.length > 0xffff) throw new Error("Too many files for a zip");
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const { path, data } of files) {
    const name = enc.encode(path);
    const raw = typeof data === "string" ? enc.encode(data) : data;
    const packed = await deflate(new Uint8Array(raw));
    const crc = crc32(raw);
    if (raw.length > 0xffffffff || packed.length > 0xffffffff) throw new Error("File too large");
    const common: [number, number][] = [
      [2, 0x0800], // UTF-8 names
      [2, 8], // deflate
      [2, time],
      [2, day],
      [4, crc],
      [4, packed.length],
      [4, raw.length],
      [2, name.length],
      [2, 0], // extra length
    ];
    const [flags, ...rest] = common;
    parts.push(header([4, 0x04034b50], [2, 20], flags, ...rest), name, packed);
    central.push(
      header(
        [4, 0x02014b50],
        [2, 20],
        [2, 20],
        flags,
        ...rest,
        [2, 0], // comment length
        [2, 0], // disk
        [2, 0], // internal attrs
        [4, 0], // external attrs
        [4, offset],
        // name follows
      ),
      name,
    );
    offset += 30 + name.length + packed.length;
    if (offset > 0xffffffff) throw new Error("Zip too large");
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  if (offset + size > 0xffffffff) throw new Error("Zip too large");
  const end = header(
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, files.length],
    [2, files.length],
    [4, size],
    [4, offset],
    [2, 0],
  );
  return new Blob([...parts, ...central, end] as BlobPart[], { type: "application/zip" });
}

const BAD = "Can't read this zip";
const TOO_BIG = "This zip is too large to open";

async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Files in a zip (stored or deflated, no Zip64/encryption); directories, `__MACOSX/` and dot paths skipped. */
export async function unzip(blob: Blob): Promise<{ path: string; bytes: Uint8Array }[]> {
  try {
    return await read(new Uint8Array(await blob.arrayBuffer()));
  } catch (e) {
    throw e instanceof Error && e.message === TOO_BIG ? e : new Error(BAD);
  }
}

async function read(buf: Uint8Array): Promise<{ path: string; bytes: Uint8Array }[]> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const need = (ok: boolean) => {
    if (!ok) throw new Error(BAD);
  };
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  need(end >= 0);
  const count = view.getUint16(end + 10, true);
  const cdSize = view.getUint32(end + 12, true);
  const cdAt = view.getUint32(end + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdAt === 0xffffffff) throw new Error(TOO_BIG);
  if (count > 10_000) throw new Error(TOO_BIG);

  const dec = new TextDecoder();
  const entries: {
    name: string;
    method: number;
    crc: number;
    csize: number;
    size: number;
    at: number;
  }[] = [];
  let total = 0;
  let p = cdAt;
  for (let i = 0; i < count; i++) {
    need(p + 46 <= buf.length && view.getUint32(p, true) === 0x02014b50);
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const nameLen = view.getUint16(p + 28, true);
    need(p + 46 + nameLen <= buf.length);
    need(!(flags & 1) && (method === 0 || method === 8));
    const size = view.getUint32(p + 24, true);
    total += size;
    // ponytail: declared sizes can lie, so a crafted zip can still exhaust memory; upgrade path is counting bytes while inflating.
    if (total > 500 * 1024 * 1024) throw new Error(TOO_BIG);
    entries.push({
      name: dec.decode(buf.subarray(p + 46, p + 46 + nameLen)).normalize("NFC"),
      method,
      crc: view.getUint32(p + 16, true),
      csize: view.getUint32(p + 20, true),
      size,
      at: view.getUint32(p + 42, true),
    });
    p += 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }

  const out: { path: string; bytes: Uint8Array }[] = [];
  for (const e of entries) {
    if (e.name.endsWith("/") || e.name.startsWith("__MACOSX/")) continue;
    if (e.name.split("/").some((s) => s.startsWith("."))) continue;
    need(e.at + 30 <= buf.length && view.getUint32(e.at, true) === 0x04034b50);
    const start = e.at + 30 + view.getUint16(e.at + 26, true) + view.getUint16(e.at + 28, true);
    need(start + e.csize <= buf.length);
    const data = buf.slice(start, start + e.csize);
    const bytes = e.method === 0 ? data : await inflate(data);
    need(bytes.length === e.size && crc32(bytes) === e.crc);
    out.push({ path: e.name, bytes });
  }
  return out;
}
