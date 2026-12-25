// A minimal zip writer. Files are stored without compression and with a fixed
// date, so the same source gives the same bytes on every machine.
import { crc32 } from 'node:zlib';

const DOS_DATE = (1 << 5) | 1; // 1 January 1980, the earliest a zip can hold
const UTF8_NAMES = 0x0800;

/** files: [{ name: 'src/a.js', data: Buffer }], names with forward slashes. */
export function zip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const path = Buffer.from(name, 'utf8');
    // The fields that the local and central headers have in common.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0); // zip version needed
    shared.writeUInt16LE(UTF8_NAMES, 2);
    shared.writeUInt16LE(DOS_DATE, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(data.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(path.length, 22);
    local.push(Buffer.from('PK\x03\x04', 'latin1'), shared, path, data);

    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), shared, tail, path);
    offset += 4 + shared.length + path.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
