/**
 * Minimal STORE-only (uncompressed) ZIP writer with CRC-32.
 * Produces standard .zip archives compatible with macOS, Windows, Linux, and ffmpeg pipelines.
 * Uses Blob parts to avoid allocating a single giant contiguous ArrayBuffer for all frames.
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
  const parts: BlobPart[] = [];

  let offset = 0;
  let centralSize = 0;
  const localOffsets: number[] = new Array(entries.length);
  const crcs: number[] = new Array(entries.length);

  // Local file headers + file payloads (streamed as Blob parts without copying PNG payloads)
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const nameBytes = encodedNames[i];
    const data = entry.data;
    const crc = crc32(data);

    localOffsets[i] = offset;
    crcs[i] = crc;

    const headerLen = 30 + nameBytes.length;
    const headerBuf = new ArrayBuffer(headerLen);
    const view = new DataView(headerBuf);
    const headerBytes = new Uint8Array(headerBuf);

    view.setUint32(0, 0x04034b50, true); // Local file header signature
    view.setUint16(4, 20, true); // Version needed to extract (2.0)
    view.setUint16(6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(8, 0, true); // Compression method: 0 = STORE
    view.setUint16(10, 0, true); // Mod time
    view.setUint16(12, 0x5421, true); // Mod date
    view.setUint32(14, crc, true); // CRC-32
    view.setUint32(18, data.byteLength, true); // Compressed size
    view.setUint32(22, data.byteLength, true); // Uncompressed size
    view.setUint16(26, nameBytes.length, true); // Filename length
    view.setUint16(28, 0, true); // Extra field length
    headerBytes.set(nameBytes, 30);

    parts.push(headerBytes);
    parts.push(
      data.buffer instanceof ArrayBuffer
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data)
    );

    offset += headerLen + data.byteLength;
    centralSize += 46 + nameBytes.length;
  }

  const centralDirOffset = offset;
  const tailBuf = new ArrayBuffer(centralSize + 22);
  const tailView = new DataView(tailBuf);
  const tailBytes = new Uint8Array(tailBuf);
  let tailOffset = 0;

  // Central directory headers
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const nameBytes = encodedNames[i];
    const dataLen = entry.data.byteLength;

    tailView.setUint32(tailOffset, 0x02014b50, true); // Central directory signature
    tailView.setUint16(tailOffset + 4, 20, true); // Version made by
    tailView.setUint16(tailOffset + 6, 20, true); // Version needed
    tailView.setUint16(tailOffset + 8, 0x0800, true); // UTF-8 filename flag
    tailView.setUint16(tailOffset + 10, 0, true); // STORE
    tailView.setUint16(tailOffset + 12, 0, true); // Mod time
    tailView.setUint16(tailOffset + 14, 0x5421, true); // Mod date
    tailView.setUint32(tailOffset + 16, crcs[i], true); // CRC-32
    tailView.setUint32(tailOffset + 20, dataLen, true); // Compressed size
    tailView.setUint32(tailOffset + 24, dataLen, true); // Uncompressed size
    tailView.setUint16(tailOffset + 28, nameBytes.length, true); // Filename length
    tailView.setUint16(tailOffset + 30, 0, true); // Extra length
    tailView.setUint16(tailOffset + 32, 0, true); // Comment length
    tailView.setUint16(tailOffset + 34, 0, true); // Disk number start
    tailView.setUint16(tailOffset + 36, 0, true); // Internal attrs
    tailView.setUint32(tailOffset + 38, 0, true); // External attrs
    tailView.setUint32(tailOffset + 42, localOffsets[i], true); // Relative offset of local header

    tailBytes.set(nameBytes, tailOffset + 46);
    tailOffset += 46 + nameBytes.length;
  }

  // End of central directory record
  tailView.setUint32(tailOffset, 0x06054b50, true);
  tailView.setUint16(tailOffset + 4, 0, true);
  tailView.setUint16(tailOffset + 6, 0, true);
  tailView.setUint16(tailOffset + 8, entries.length & 0xffff, true);
  tailView.setUint16(tailOffset + 10, entries.length & 0xffff, true);
  tailView.setUint32(tailOffset + 12, centralSize, true);
  tailView.setUint32(tailOffset + 16, centralDirOffset, true);
  tailView.setUint16(tailOffset + 20, 0, true);

  parts.push(tailBytes);
  return new Blob(parts, { type: 'application/zip' });
}
