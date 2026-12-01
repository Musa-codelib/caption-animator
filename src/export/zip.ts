/**
 * Minimal STORE-only (uncompressed) ZIP writer with CRC-32.
 * Produces standard .zip archives compatible with macOS, Windows, Linux, and ffmpeg pipelines.
 */

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildStoreZip(entries: readonly ZipEntryInput[]): Blob {
  const encoder = new TextEncoder();
  const encodedNames = entries.map((e) => encoder.encode(e.name));

  let localSize = 0;
  let centralSize = 0;

  for (let i = 0; i < entries.length; i++) {
    const nameLen = encodedNames[i].length;
    localSize += 30 + nameLen + entries[i].data.length;
    centralSize += 46 + nameLen;
  }

  const totalSize = localSize + centralSize + 22;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  let offset = 0;
  const localOffsets: number[] = new Array(entries.length);
  const crcs: number[] = new Array(entries.length);

  // Local file headers + file payloads
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const nameBytes = encodedNames[i];
    const data = entry.data;
    const crc = crc32(data);

    localOffsets[i] = offset;
    crcs[i] = crc;

    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, 20, true); // Version needed to extract (2.0)
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(offset + 8, 0, true); // Compression method: 0 = STORE
    view.setUint16(offset + 10, 0, true); // Mod time
    view.setUint16(offset + 12, 0x5421, true); // Mod date
    view.setUint32(offset + 14, crc, true); // CRC-32
    view.setUint32(offset + 18, data.length, true); // Compressed size
    view.setUint32(offset + 22, data.length, true); // Uncompressed size
    view.setUint16(offset + 26, nameBytes.length, true); // Filename length
    view.setUint16(offset + 28, 0, true); // Extra field length

    out.set(nameBytes, offset + 30);
    out.set(data, offset + 30 + nameBytes.length);
    offset += 30 + nameBytes.length + data.length;
  }

  const centralDirOffset = offset;

  // Central directory headers
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const nameBytes = encodedNames[i];
    const dataLen = entry.data.length;

    view.setUint32(offset, 0x02014b50, true); // Central directory signature
    view.setUint16(offset + 4, 20, true); // Version made by
    view.setUint16(offset + 6, 20, true); // Version needed
    view.setUint16(offset + 8, 0x0800, true); // UTF-8 filename flag
    view.setUint16(offset + 10, 0, true); // STORE
    view.setUint16(offset + 12, 0, true); // Mod time
    view.setUint16(offset + 14, 0x5421, true); // Mod date
    view.setUint32(offset + 16, crcs[i], true); // CRC-32
    view.setUint32(offset + 20, dataLen, true); // Compressed size
    view.setUint32(offset + 24, dataLen, true); // Uncompressed size
    view.setUint16(offset + 28, nameBytes.length, true); // Filename length
    view.setUint16(offset + 30, 0, true); // Extra length
    view.setUint16(offset + 32, 0, true); // Comment length
    view.setUint16(offset + 34, 0, true); // Disk number start
    view.setUint16(offset + 36, 0, true); // Internal attrs
    view.setUint32(offset + 38, 0, true); // External attrs
    view.setUint32(offset + 42, localOffsets[i], true); // Relative offset of local header

    out.set(nameBytes, offset + 46);
    offset += 46 + nameBytes.length;
  }

  const centralDirSize = offset - centralDirOffset;

  // End of central directory record
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, entries.length, true);
  view.setUint16(offset + 10, entries.length, true);
  view.setUint32(offset + 12, centralDirSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  view.setUint16(offset + 20, 0, true);

  return new Blob([buffer], { type: 'application/zip' });
}
