// Reads the uncompressed zips made by scripts/zip.mjs, from the central
// directory as browsers do.
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';

export function unzip(archive) {
  const end = archive.length - 22;
  assert.equal(archive.readUInt32LE(end), 0x06054b50, 'end record');
  const files = [];
  let at = archive.readUInt32LE(end + 16);
  for (let i = 0; i < archive.readUInt16LE(end + 10); i++) {
    assert.equal(archive.readUInt32LE(at), 0x02014b50, 'central header');
    assert.equal(archive.readUInt16LE(at + 10), 0, 'stored, not compressed');
    const size = archive.readUInt32LE(at + 24);
    const nameLength = archive.readUInt16LE(at + 28);
    const name = archive.toString('utf8', at + 46, at + 46 + nameLength);
    const header = archive.readUInt32LE(at + 42);
    assert.equal(archive.readUInt32LE(header), 0x04034b50, 'local header');
    const start = header + 30 + archive.readUInt16LE(header + 26) + archive.readUInt16LE(header + 28);
    const data = archive.subarray(start, start + size);
    assert.equal(crc32(data), archive.readUInt32LE(at + 16), `checksum of ${name}`);
    files.push({ name, data });
    at += 46 + nameLength + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);
  }
  return files;
}
