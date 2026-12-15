// Sıkıştırmasız (store) ZIP akışı. Dosya boyutları önceden bilindiği için başlıklara yazılır:
// böylece 4 GB üstü dosyalar macOS'un kendi arşiv açıcısında da sorunsuz açılır (boyutu sonradan
// yazan hazır kütüphanelerde açılmıyor) ve tarayıcı toplam boyutu bilip indirme yüzdesi gösterir.
const zlib = require('zlib');

const MAX32 = 0xffffffff;
const MAX16 = 0xffff;
// Bit 3: CRC veri bittikten sonra yazılır, bit 11: dosya adı UTF-8
const FLAGS = 0x0808;

let table;
function crc32(buf, prev) {
  if (zlib.crc32) return zlib.crc32(buf, prev);
  if (!table) {
    table = new Uint32Array(256).map((_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
  }
  let c = ~prev >>> 0;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

const u16 = (n) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
};
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};

function dosDateTime(d) {
  const year = Math.max(1980, d.getFullYear());
  return Buffer.concat([
    u16((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)),
    u16(((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()),
  ]);
}

const isBig = (size) => size >= MAX32;

function localHeader(f) {
  const big = isBig(f.size);
  const extra = big ? Buffer.concat([u16(1), u16(16), u64(f.size), u64(f.size)]) : Buffer.alloc(0);
  const size = u32(big ? MAX32 : f.size);
  return Buffer.concat([
    u32(0x04034b50), u16(big ? 45 : 20), u16(FLAGS), u16(0), f.time, u32(0), size, size,
    u16(f.nameBuf.length), u16(extra.length), f.nameBuf, extra,
  ]);
}

function descriptor(f, crc) {
  const size = isBig(f.size) ? u64(f.size) : u32(f.size);
  return Buffer.concat([u32(0x08074b50), u32(crc), size, size]);
}

function centralHeader(f, crc, offset) {
  const fields = [];
  if (isBig(f.size)) fields.push(u64(f.size), u64(f.size));
  if (offset >= MAX32) fields.push(u64(offset));
  const body = Buffer.concat(fields);
  const extra = body.length ? Buffer.concat([u16(1), u16(body.length), body]) : body;
  const size = u32(isBig(f.size) ? MAX32 : f.size);
  return Buffer.concat([
    u32(0x02014b50), u16((3 << 8) | 45), u16(body.length ? 45 : 20), u16(FLAGS), u16(0), f.time, u32(crc), size, size,
    u16(f.nameBuf.length), u16(extra.length), u16(0), u16(0), u16(0), u32((0o100644 << 16) >>> 0),
    u32(offset >= MAX32 ? MAX32 : offset), f.nameBuf, extra,
  ]);
}

function endRecords(count, cdSize, cdOffset) {
  const zip64 = count >= MAX16 || cdSize >= MAX32 || cdOffset >= MAX32;
  const out = [];
  if (zip64) {
    out.push(
      u32(0x06064b50), u64(44), u16((3 << 8) | 45), u16(45), u32(0), u32(0),
      u64(count), u64(count), u64(cdSize), u64(cdOffset),
      u32(0x07064b50), u32(0), u64(cdOffset + cdSize), u32(1)
    );
  }
  out.push(
    u32(0x06054b50), u16(0), u16(0), u16(Math.min(count, MAX16)), u16(Math.min(count, MAX16)),
    u32(Math.min(cdSize, MAX32)), u32(Math.min(cdOffset, MAX32)), u16(0)
  );
  return Buffer.concat(out);
}

// files: [{ path, size, date, open: async () => AsyncIterable<Uint8Array> }]
// Dönen: { length: toplam bayt, chunks: async generator }
function createZip(files) {
  const list = files.map((f) => ({
    ...f,
    nameBuf: Buffer.from(f.path, 'utf8'),
    time: dosDateTime(f.date ? new Date(f.date) : new Date()),
  }));

  let cdOffset = 0;
  let cdSize = 0;
  for (const f of list) {
    f.offset = cdOffset;
    cdOffset += localHeader(f).length + f.size + descriptor(f, 0).length;
    cdSize += centralHeader(f, 0, f.offset).length;
  }
  const length = cdOffset + cdSize + endRecords(list.length, cdSize, cdOffset).length;

  async function* chunks() {
    const central = [];
    for (const f of list) {
      yield localHeader(f);
      let crc = 0;
      let seen = 0;
      for await (const part of await f.open()) {
        const buf = Buffer.from(part.buffer, part.byteOffset, part.byteLength);
        crc = crc32(buf, crc);
        seen += buf.length;
        yield buf;
      }
      if (seen !== f.size) throw new Error(`"${f.path}" eksik geldi (${seen}/${f.size} bayt)`);
      yield descriptor(f, crc);
      central.push(centralHeader(f, crc, f.offset));
    }
    yield Buffer.concat([...central, endRecords(list.length, cdSize, cdOffset)]);
  }
  return { length, chunks };
}

module.exports = { createZip };
