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
