const express = require('express');
const db = require('../db');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const CATEGORIES = ['video', 'tasarim', 'yayinci'];

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM portfolio_items ORDER BY sort_order ASC, created_at DESC'
    );
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

const admin = requireRole('admin');

function isHttpUrl(v) {
  return typeof v === 'string' && /^https?:\/\//i.test(v);
}

const INSTAGRAM = /^https?:\/\/(www\.)?instagram\.com\/(?:[\w.]+\/)?(p|reel|reels|tv)\/[\w-]+/i;
const MEDIA_TYPES = ['image', 'video', 'instagram', 'gallery'];

function parseBody(b) {
  if (!CATEGORIES.includes(b.category)) return { error: 'Kategori geçersiz.' };
  if (!b.title || !String(b.title).trim()) return { error: 'Başlık zorunlu.' };
  let mediaType = b.mediaType;
  if (!MEDIA_TYPES.includes(mediaType)) return { error: 'Medya türü geçersiz.' };
  let gallery = [];
  let mediaUrl = b.mediaUrl;
  if (mediaType === 'gallery') {
    gallery = (Array.isArray(b.gallery) ? b.gallery : []).filter(isHttpUrl).slice(0, 20);
    if (!gallery.length) return { error: 'En az bir görsel yükleyin.' };
    mediaUrl = gallery[0];
  }
  if (!isHttpUrl(mediaUrl)) return { error: 'Medya bağlantısı http(s) ile başlamalı.' };
  // Instagram bağlantısı video/görsel olarak girilse de Instagram gönderisi olarak saklanır.
  if (INSTAGRAM.test(mediaUrl) && mediaType !== 'gallery') mediaType = 'instagram';
  if (mediaType === 'instagram' && !INSTAGRAM.test(mediaUrl)) {
    return { error: 'Geçerli bir Instagram gönderi/reels bağlantısı girin.' };
  }
  if (b.thumbnailUrl && !isHttpUrl(b.thumbnailUrl)) return { error: 'Kapak bağlantısı geçersiz.' };
  return {
    values: [
      b.category,
      String(b.title).trim(),
      String(b.description || ''),
      mediaType,
      mediaUrl,
      b.thumbnailUrl || null,
      Number(b.sortOrder) || 0,
      JSON.stringify(gallery),
    ],
  };
}

router.post('/', admin, async (req, res, next) => {
  try {
    const { values, error } = parseBody(req.body);
    if (error) return res.status(400).json({ error });
    const { rows } = await db.query(
      `INSERT INTO portfolio_items (category, title, description, media_type, media_url, thumbnail_url, sort_order, gallery)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      values
    );
    res.status(201).json({ item: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', admin, async (req, res, next) => {
  try {
    const { values, error } = parseBody(req.body);
    if (error) return res.status(400).json({ error });
    const { rows } = await db.query(
      `UPDATE portfolio_items SET category = $1, title = $2, description = $3, media_type = $4,
         media_url = $5, thumbnail_url = $6, sort_order = $7, gallery = $8
       WHERE id = $9 RETURNING *`,
      [...values, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'İçerik bulunamadı.' });
    res.json({ item: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', admin, async (req, res, next) => {
  try {
    await db.query('DELETE FROM portfolio_items WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
