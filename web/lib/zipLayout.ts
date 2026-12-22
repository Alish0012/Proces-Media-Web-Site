// Sıkıştırmasız ZIP yerleşimi (server/src/services/zipStream.js ile aynı biçim). Boyutlar
// önceden bilindiği için her dosyanın ZIP içindeki yeri baştan bellidir; dosyalar sırasız,
// parça parça yazılabilir. CRC'ler indirme bitince eklenir.
const MAX32 = 0xffffffff;
const FLAGS = 0x0808; // bit 3: CRC sonda, bit 11: UTF-8 ad

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(buf: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

const times = (mat: number[], vec: number) => {
  let sum = 0;
  for (let i = 0; vec; vec >>>= 1, i++) if (vec & 1) sum ^= mat[i];
  return sum >>> 0;
};
const square = (mat: number[]) => mat.map((v) => times(mat, v));

// crc(A+B): A ve B'nin ayrı hesaplanmış CRC'lerinden (parçalar sırasız indiği için gerekli)
export function crcCombine(a: number, b: number, lenB: number) {
  if (!lenB) return a;
  let mat = [0xedb88320, ...Array.from({ length: 31 }, (_, i) => (1 << i) >>> 0)]; // 1 bit
  mat = square(square(square(mat))); // 1 bayt
  for (let n = lenB; n > 0; n = Math.floor(n / 2)) {
    if (n % 2) a = times(mat, a);
    mat = square(mat);
  }
  return (a ^ b) >>> 0;
}

type Field = [2 | 4 | 8, number] | Uint8Array;
function pack(...fields: Field[]) {
  const out = new Uint8Array(fields.reduce((n, f) => n + (f instanceof Uint8Array ? f.length : f[0]), 0));
  const view = new DataView(out.buffer);
  let p = 0;
  for (const f of fields) {
    if (f instanceof Uint8Array) {
      out.set(f, p);
      p += f.length;
    } else {
      if (f[0] === 2) view.setUint16(p, f[1], true);
      else if (f[0] === 4) view.setUint32(p, f[1], true);
      else view.setBigUint64(p, BigInt(f[1]), true);
      p += f[0];
    }
  }
  return out;
}

export type ZipFile = { path: string; size: number; date: string; url: string };

export function zipLayout(files: ZipFile[]) {
  const big = (n: number) => n >= MAX32;
  const entries = files.map((f) => {
    const d = new Date(f.date);
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const day = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { ...f, name: new TextEncoder().encode(f.path), time, day };
  });
  const local = (e: (typeof entries)[number]) => {
    const extra = big(e.size) ? pack([2, 1], [2, 16], [8, e.size], [8, e.size]) : new Uint8Array();
    const size = Math.min(e.size, MAX32);
    return pack(
      [4, 0x04034b50], [2, big(e.size) ? 45 : 20], [2, FLAGS], [2, 0], [2, e.time], [2, e.day], [4, 0], [4, size], [4, size],
      [2, e.name.length], [2, extra.length], e.name, extra
    );
  };
  const descriptor = (size: number, crc: number) => {
    const w = big(size) ? 8 : 4;
    return pack([4, 0x08074b50], [4, crc], [w, size], [w, size]);
  };
  let pos = 0;
  const placed = entries.map((e) => {
    const header = local(e);
    const offset = pos;
    const dataAt = offset + header.length;
    pos = dataAt + e.size + descriptor(e.size, 0).length;
    return { ...e, header, offset, dataAt };
  });
  const cdOffset = pos;

  // CRC'ler belli olunca yazılacak son kısımlar
  const finish = (crcs: number[]) => {
    const writes = placed.map((e, i) => ({ at: e.dataAt + e.size, data: descriptor(e.size, crcs[i]) }));
    const central = placed.map((e, i) => {
      const z: Field[] = [];
      if (big(e.size)) z.push([8, e.size], [8, e.size]);
      if (big(e.offset)) z.push([8, e.offset]);
      const body = pack(...z);
      const extra = body.length ? pack([2, 1], [2, body.length], body) : body;
      const size = Math.min(e.size, MAX32);
      return pack(
        [4, 0x02014b50], [2, (3 << 8) | 45], [2, body.length ? 45 : 20], [2, FLAGS], [2, 0], [2, e.time], [2, e.day],
        [4, crcs[i]], [4, size], [4, size], [2, e.name.length], [2, extra.length], [2, 0], [2, 0], [2, 0],
        [4, (0o100644 << 16) >>> 0], [4, Math.min(e.offset, MAX32)], e.name, extra
      );
    });
    const cd = pack(...central);
    const n = placed.length;
    const zip64 =
      n >= 0xffff || big(cd.length) || big(cdOffset)
        ? pack(
            [4, 0x06064b50], [8, 44], [2, (3 << 8) | 45], [2, 45], [4, 0], [4, 0], [8, n], [8, n], [8, cd.length], [8, cdOffset],
            [4, 0x07064b50], [4, 0], [8, cdOffset + cd.length], [4, 1]
          )
        : new Uint8Array();
    const end = pack(
      [4, 0x06054b50], [2, 0], [2, 0], [2, Math.min(n, 0xffff)], [2, Math.min(n, 0xffff)],
      [4, Math.min(cd.length, MAX32)], [4, Math.min(cdOffset, MAX32)], [2, 0]
    );
    writes.push({ at: cdOffset, data: pack(cd, zip64, end) });
    return writes;
  };
  return { entries: placed, finish };
}
