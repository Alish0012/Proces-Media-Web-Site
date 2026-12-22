// Müşteri Paneli dosyalarının önizleme/indirme akışı. Dosya Drive'dan bu sunucu üzerinden
// akıtılır (Drive bağlantısı ve token tarayıcıya gitmez). Yetki: imzalı kısa ömürlü token.
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const express = require('express');
const db = require('../db');
const drive = require('../services/drive');
const { readRange } = require('../services/driveStream');
const links = require('../services/panelLinks');
const { createZip } = require('../services/zipStream');

const router = express.Router();

// Tarayıcıda güvenle gösterilebilecek türler; diğerleri her zaman indirilir.
const INLINE = /^(image\/(jpeg|png|gif|webp|avif|heic|heif)|video\/|audio\/)/i;

async function loadFile(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || !links.verify(req.query.t, id)) {
    res.status(403).json({ error: 'Bağlantının süresi dolmuş. Sayfayı yenileyin.' });
    return null;
  }
  const { rows } = await db.query(
    `SELECT f.id, f.name, f.mime_type, f.size_bytes, f.drive_file_id, f.created_at FROM panel_files f
     WHERE f.id = $1 AND f.status = 'ready' AND f.deleted_at IS NULL`,
    [id]
  );
  if (!rows[0]) {
    res.status(404).json({ error: 'Dosya bulunamadı.' });
    return null;
  }
  return rows[0];
}

function pipe(upstream, req, res, controller) {
  const body = Readable.fromWeb(upstream.body);
  req.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  body.on('error', () => res.destroy());
  body.pipe(res);
}

// Zip'e girecek dosyalar: [{ driveId, path, size }]
async function zipEntries(scope) {
  if (scope.kind === 'delivery') {
    const { rows } = await db.query(
      `SELECT id, name, sub_path, drive_file_id, size_bytes, created_at FROM panel_files
       WHERE user_id = $1 AND kind = 'delivery' AND group_name = $2 AND status = 'ready' AND deleted_at IS NULL
       ORDER BY sub_path NULLS FIRST, name`,
      [scope.uid, scope.group]
    );
    return {
      name: scope.group,
      files: rows.map((f) => ({
        id: f.id,
        driveId: f.drive_file_id,
        path: [scope.group, f.sub_path, f.name].filter(Boolean).join('/'),
        size: Number(f.size_bytes),
        date: f.created_at,
      })),
    };
  }
  const { rows } = await db.query(
    `WITH RECURSIVE t AS (
       SELECT id, name, name::text AS path FROM panel_folders WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       UNION ALL
       SELECT c.id, c.name, t.path || '/' || c.name FROM panel_folders c JOIN t ON c.parent_id = t.id
       WHERE c.deleted_at IS NULL
     )
     SELECT t.path, f.id, f.name, f.drive_file_id, f.size_bytes, f.created_at FROM t
     LEFT JOIN panel_files f ON f.folder_id = t.id AND f.status = 'ready' AND f.deleted_at IS NULL AND f.kind = 'upload'
     ORDER BY t.path, f.name`,
    [scope.folderId, scope.uid]
  );
  return {
    name: rows[0] ? rows[0].path.split('/')[0] : '',
    files: rows
      .filter((r) => r.drive_file_id)
      .map((r) => ({ id: r.id, driveId: r.drive_file_id, path: `${r.path}/${r.name}`, size: Number(r.size_bytes), date: r.created_at })),
  };
}

// Aynı yoldaki aynı adlı dosyalar birbirini ezmesin: "video.mp4", "video (2).mp4"
function uniquePath(path, used) {
  let out = path;
  for (let n = 2; used.has(out.toLowerCase()); n++) {
    const dot = path.lastIndexOf('.');
    out = dot > path.lastIndexOf('/') + 1 ? `${path.slice(0, dot)} (${n})${path.slice(dot)}` : `${path} (${n})`;
  }
  used.add(out.toLowerCase());
  return out;
}

// Klasörü tek ZIP olarak indir. Dosyalar sıkıştırılmadan paketlenir (kalite kaybı olmaz),
// sunucuda diske yazılmaz; Drive'dan sırayla akıtılır.
router.get('/zip', async (req, res, next) => {
  const controller = new AbortController();
  try {
    const scope = links.verifyZip(req.query.t);
    if (!scope) return res.status(403).json({ error: 'Bağlantının süresi dolmuş. Sayfayı yenileyin.' });
    const { name, files } = await zipEntries(scope);
    if (!files.length) return res.status(404).json({ error: 'Klasörde dosya yok.' });

    // Site içi indirici ZIP'i tarayıcıda kurar: dosyaları parça parça kendisi çeker.
    if (req.query.plan) {
      const names = new Set();
      return res.set('Cache-Control', 'no-store').json({
        files: files.map((f) => ({
          path: uniquePath(f.path, names),
          size: f.size,
          date: f.date,
          url: links.withLinks({ id: f.id, size_bytes: f.size }).download_url,
        })),
      });
    }

    const used = new Set();
    const zip = createZip(
      files.map((f) => ({
        path: uniquePath(f.path, used),
        size: f.size,
        date: f.date,
        // Sıradaki dosya, önceki tamamen gönderilmeden Drive'dan istenmez.
        open: () => (f.size ? readRange(f.driveId, 0, f.size - 1, controller.signal) : []),
      }))
    );
    const encoded = encodeURIComponent(`${name}.zip`);
    res.set({
      'Content-Type': 'application/zip',
      'Content-Length': String(zip.length),
      'Content-Disposition': `attachment; filename="${encoded}"; filename*=UTF-8''${encoded}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.on('close', () => !res.writableFinished && controller.abort());
    // Arada hata olursa bağlantı koparılır; boyut tutmadığı için tarayıcı indirmeyi "başarısız"
    // gösterir, yarım ZIP sağlammış gibi bitmez.
    await pipeline(Readable.from(zip.chunks()), res);
  } catch (err) {
    if (controller.signal.aborted && res.headersSent) return;
    if (!res.headersSent) return next(err);
    console.error('ZIP indirme hatası:', err.message);
    controller.abort();
    res.destroy();
  }
});

// "bytes=0-99", "bytes=100-", "bytes=-500" → [baş, son]; geçersizse null
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (!m[1] && !m[2])) return undefined;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : null;
}

router.get('/:id', async (req, res, next) => {
  const controller = new AbortController();
  try {
    const file = await loadFile(req, res);
    if (!file) return;
    const size = Number(file.size_bytes);
    // Dosya içeriği hiç değişmez; bu iki başlık sayesinde tarayıcı kopan indirmeye kaldığı
    // yerden devam edebilir (yoksa baştan başlar ya da iptal eder).
    const etag = `"pf-${file.id}-${size}"`;
    const modified = new Date(file.created_at).toUTCString();
    const ifRange = req.headers['if-range'];
    let range = !ifRange || ifRange === etag || ifRange === modified ? parseRange(req.headers.range, size) : undefined;
    if (range === null) return res.status(416).set('Content-Range', `bytes */${size}`).end();

    const inline = !req.query.dl && INLINE.test(file.mime_type);
    const encoded = encodeURIComponent(file.name);
    const [start, end] = range || [0, size - 1];
    const body = readRange(file.drive_file_id, start, end, controller.signal);
    res.on('close', () => !res.writableFinished && controller.abort());
    // İlk parça gelmeden başlık gönderilmez ki Drive hatası düzgün hata koduyla dönsün.
    const first = req.method === 'HEAD' || !size ? null : await body.next();

    res.status(range ? 206 : 200);
    res.set({
      'Content-Type': inline ? file.mime_type : 'application/octet-stream',
      'Content-Length': String(end - start + 1),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${encoded}"; filename*=UTF-8''${encoded}`,
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Last-Modified': modified,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; media-src 'self'; img-src 'self'",
    });
    if (range) res.set('Content-Range', `bytes ${start}-${end}/${size}`);
    if (!first) return res.end();
    await pipeline(
      Readable.from(
        (async function* () {
          yield first.value;
          yield* body;
        })(),
        { objectMode: false }
      ),
      res
    );
  } catch (err) {
    if (controller.signal.aborted) return;
    if (!res.headersSent) return next(err);
    console.error('İndirme hatası:', err.message);
    res.destroy();
  }
});

router.get('/:id/thumb', async (req, res, next) => {
  const controller = new AbortController();
  try {
    const file = await loadFile(req, res);
    if (!file) return;
    const upstream = await drive.thumbnail(file.drive_file_id).catch(() => null);
    if (!upstream) return res.status(404).end();
    res.set({
      'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    pipe(upstream, req, res, controller);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
