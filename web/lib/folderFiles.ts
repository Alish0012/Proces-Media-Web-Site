// Klasör yükleme yardımcıları: sürükle-bırak edilen veya "klasör seç" ile seçilen klasörlerin
// içindeki tüm dosyaları, klasör yolu (ör. ["Düğün", "Drone"]) ile birlikte çıkarır.
export type PickedFile = { file: File; dirs: string[] };

const IGNORED = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$|^\._/;

// <input webkitdirectory> veya normal dosya seçimi
export function fromInput(list: FileList | File[]): PickedFile[] {
  return Array.from(list)
    .filter((f) => !IGNORED.test(f.name))
    .map((file) => {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const parts = rel.split('/').filter(Boolean);
      return { file, dirs: parts.slice(0, -1) };
    });
}

type Entry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (f: File) => void, err: (e: unknown) => void) => void;
  createReader?: () => { readEntries: (ok: (e: Entry[]) => void, err: (e: unknown) => void) => void };
};

async function walk(entry: Entry, dirs: string[], out: PickedFile[]) {
  if (entry.isFile && entry.file) {
    if (IGNORED.test(entry.name)) return;
    const file = await new Promise<File>((ok, err) => entry.file!(ok, err));
    out.push({ file, dirs });
  } else if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    // readEntries parça parça döner; boş dönene kadar okunur.
    for (;;) {
      const batch = await new Promise<Entry[]>((ok, err) => reader.readEntries(ok, err));
      if (!batch.length) break;
      for (const child of batch) await walk(child, [...dirs, entry.name], out);
    }
  }
}

// Sürükle-bırak: klasörler de dahil (tarayıcı desteklemiyorsa yalnızca dosyalar).
export async function fromDrop(dt: DataTransfer): Promise<PickedFile[]> {
  const items = Array.from(dt.items || []);
  const entries = items
    .map((i) => (i.kind === 'file' && 'webkitGetAsEntry' in i ? (i.webkitGetAsEntry() as unknown as Entry | null) : null))
    .filter(Boolean) as Entry[];
  if (!entries.length) return fromInput(dt.files);
  const out: PickedFile[] = [];
  for (const e of entries) await walk(e, [], out);
  return out;
}

// Seçilenleri ayır: klasörsüz dosyalar ve en üst klasörüne göre gruplanmış klasörler.
export function splitPicked(picked: PickedFile[]) {
  const loose: File[] = [];
  const folders = new Map<string, PickedFile[]>();
  for (const p of picked) {
    if (!p.dirs.length) loose.push(p.file);
    else if (folders.has(p.dirs[0])) folders.get(p.dirs[0])!.push(p);
    else folders.set(p.dirs[0], [p]);
  }
  return { loose, folders };
}
