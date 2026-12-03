const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const MAX_BYTES = 5 * 1024 * 1024;
const DAILY_LIMIT = 60;

// İçerik türünü istemcinin söylediğine değil dosyanın ilk baytlarına bakarak belirleriz.
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.slice(0, 6).toString('ascii') === 'GIF87a' || buf.slice(0, 6).toString('ascii') === 'GIF89a') return 'image/gif';
  return null;
}

router.post(
  '/',
  requireAuth,
  (req, res, next) =>
    express.raw({ type: () => true, limit: MAX_BYTES })(req, res, (err) =>
      err ? res.status(err.status || 400).json({ error: err.status === 413 ? 'Görsel en fazla 5 MB olabilir.' : 'Dosya okunamadı.' }) : next()
    ),
  async (req, res, next) => {
    try {
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Dosya bulunamadı.' });
      const mime = sniff(buf);
      if (!mime) return res.status(400).json({ error: 'Yalnızca JPG, PNG, WEBP veya GIF yüklenebilir.' });

      const { rows } = await db.query(
        `SELECT count(*)::int AS n FROM images WHERE user_id = $1 AND created_at > now() - interval '1 day'`,
        [req.user.id]
      );
      if (rows[0].n >= DAILY_LIMIT) return res.status(429).json({ error: 'Günlük görsel yükleme sınırına ulaştınız.' });

      const id = crypto.randomUUID();
      await db.query(
        'INSERT INTO images (id, user_id, mime_type, size_bytes, data) VALUES ($1, $2, $3, $4, $5)',
        [id, req.user.id, mime, buf.length, buf]
      );
      res.status(201).json({ url: `${config.appUrl}/api/images/${id}` });
    } catch (err) {
      next(err);
    }
  }
);

async function serve(req, res, next) {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end();
    const { rows } = await db.query('SELECT mime_type, data FROM images WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).end();
    res.set({
      'Content-Type': rows[0].mime_type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    });
    res.send(rows[0].data);
  } catch (err) {
    next(err);
  }
}

module.exports = router;
module.exports.serve = serve;
