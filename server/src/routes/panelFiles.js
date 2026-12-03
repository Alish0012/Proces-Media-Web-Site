// Müşteri Paneli dosyalarının önizleme/indirme akışı. Dosya Drive'dan bu sunucu üzerinden
// akıtılır (Drive bağlantısı ve token tarayıcıya gitmez). Yetki: imzalı kısa ömürlü token.
const { Readable } = require('stream');
const express = require('express');
const db = require('../db');
const drive = require('../services/drive');
const links = require('../services/panelLinks');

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
    `SELECT f.id, f.name, f.mime_type, f.size_bytes, f.drive_file_id FROM panel_files f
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

router.get('/:id', async (req, res, next) => {
  const controller = new AbortController();
  try {
    const file = await loadFile(req, res);
    if (!file) return;
    const range = /^bytes=\d*-\d*$/.test(req.headers.range || '') ? req.headers.range : undefined;
    const upstream = await drive.download(file.drive_file_id, { range, signal: controller.signal });

    const inline = !req.query.dl && INLINE.test(file.mime_type);
    const encoded = encodeURIComponent(file.name);
    res.status(upstream.status === 206 ? 206 : 200);
    res.set({
      'Content-Type': inline ? file.mime_type : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${encoded}"; filename*=UTF-8''${encoded}`,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; media-src 'self'; img-src 'self'",
    });
    for (const h of ['content-length', 'content-range']) {
      const v = upstream.headers.get(h);
      if (v) res.set(h, v);
    }
    pipe(upstream, req, res, controller);
  } catch (err) {
    if (controller.signal.aborted) return;
    next(err);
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
