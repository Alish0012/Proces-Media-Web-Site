// Müşteri Paneli — müşteri tarafı. Her uçta: oturum, onay durumu ve kayıt sahipliği
// sunucuda kontrol edilir. Dosya içeriği bu sunucudan geçmez; tarayıcı Drive'a
// doğrudan (resumable upload) yükler, burada yalnızca oturum açılır ve sonuç doğrulanır.
const express = require('express');
const db = require('../db');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const drive = require('../services/drive');
const mailer = require('../services/mailer');
const links = require('../services/panelLinks');

const router = express.Router();
router.use(requireAuth);

// Yarım kalan yükleme oturumları Google'da ~1 hafta geçerli; o süre boyunca kotadan rezerve edilir.
const USAGE_SQL = `
  SELECT COALESCE(SUM(size_bytes), 0)::bigint AS used FROM panel_files
  WHERE user_id = $1 AND deleted_at IS NULL AND kind = 'upload'
    AND (status = 'ready' OR created_at > now() - interval '7 days')`;

const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f\u007f/\\]/g, ' ').trim().slice(0, 200);

async function getClient(userId) {
  const { rows } = await db.query('SELECT * FROM panel_clients WHERE user_id = $1', [userId]);
  return rows[0] || null;
}

async function usedBytes(userId) {
  const { rows } = await db.query(USAGE_SQL, [userId]);
  return Number(rows[0].used);
}

async function logEvent(userId, kind, detail) {
  await db.query('INSERT INTO panel_events (user_id, kind, detail) VALUES ($1, $2, $3)', [userId, kind, detail]);
}

// Onaylı ve dondurulmamış müşteri; yükleme gerektiren uçlarda upload_enabled da aranır.
function requireApproved({ upload = false } = {}) {
  return async (req, res, next) => {
    try {
      const client = await getClient(req.user.id);
      if (!client || client.status !== 'approved') {
        return res.status(403).json({ error: 'Paneliniz henüz onaylanmadı veya donduruldu.' });
      }
      if (upload && !client.upload_enabled) {
        return res.status(403).json({ error: 'Yükleme izniniz şu an kapalı.' });
      }
      req.client = client;
      next();
    } catch (err) {
      next(err);
    }
  };
}

// folderId boş/null ise müşterinin kök klasörü kastedilir.
async function resolveFolder(req, folderId) {
  if (folderId === null || folderId === undefined || folderId === '' || folderId === 'root') {
    return { id: null, driveId: req.client.drive_folder_id };
  }
  const { rows } = await db.query(
    'SELECT id, drive_folder_id FROM panel_folders WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL',
    [Number(folderId), req.user.id]
  );
  if (!rows[0]) throw drive.httpError(404, 'Klasör bulunamadı.');
  return { id: rows[0].id, driveId: rows[0].drive_folder_id };
}

router.get('/me', async (req, res, next) => {
  try {
    const client = await getClient(req.user.id);
    const { rows } = await db.query(
      `SELECT note, status, created_at FROM panel_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [req.user.id]
    );
    res.json({
      status: client ? client.status : 'none',
      uploadEnabled: client ? client.upload_enabled : false,
      quotaBytes: client ? Number(client.quota_bytes) : 0,
      usedBytes: client ? await usedBytes(req.user.id) : 0,
      lastRequest: rows[0] || null,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/request', async (req, res, next) => {
  try {
    const note = String(req.body.note || '').trim().slice(0, 500);
    const client = await getClient(req.user.id);
    if (client && client.status === 'approved') return res.status(400).json({ error: 'Paneliniz zaten açık.' });
    if (client && client.status === 'frozen') {
      return res.status(403).json({ error: 'Hesabınız donduruldu. Bizimle iletişime geçin.' });
    }
    const pending = await db.query(
      `SELECT 1 FROM panel_requests WHERE user_id = $1 AND status = 'pending'`,
      [req.user.id]
    );
    if (pending.rows[0]) return res.status(400).json({ error: 'Bekleyen bir isteğiniz zaten var.' });

    await db.query(
      `INSERT INTO panel_clients (user_id, status) VALUES ($1, 'pending')
       ON CONFLICT (user_id) DO UPDATE SET status = 'pending', updated_at = now()`,
      [req.user.id]
    );
    await db.query('INSERT INTO panel_requests (user_id, note) VALUES ($1, $2)', [req.user.id, note]);
    await logEvent(req.user.id, 'request', note);

    const { rows } = await db.query('SELECT name, email FROM users WHERE id = $1', [req.user.id]);
    if (config.ownerEmail) {
      mailer
        .sendPanelRequestNotification(config.ownerEmail, { ...rows[0], note })
        .catch((e) => console.error('Panel isteği bildirimi gönderilemedi:', e.message));
    }
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Bir klasörün içeriği (alt klasörler + dosyalar) ve kök'e kadar yol.
router.get('/items', requireApproved(), async (req, res, next) => {
  try {
    const folder = await resolveFolder(req, req.query.folder);
    const [folders, files] = await Promise.all([
      db.query(
        `SELECT id, name, created_at FROM panel_folders
         WHERE user_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND deleted_at IS NULL ORDER BY name`,
        [req.user.id, folder.id]
      ),
      db.query(
        `SELECT id, name, size_bytes, mime_type, created_at FROM panel_files
         WHERE user_id = $1 AND folder_id IS NOT DISTINCT FROM $2 AND deleted_at IS NULL AND status = 'ready'
           AND kind = 'upload'
         ORDER BY created_at DESC`,
        [req.user.id, folder.id]
      ),
    ]);
    let path = [];
    if (folder.id) {
      const { rows } = await db.query(
        `WITH RECURSIVE p AS (
           SELECT id, name, parent_id, 0 AS depth FROM panel_folders WHERE id = $1
           UNION ALL
           SELECT f.id, f.name, f.parent_id, p.depth + 1 FROM panel_folders f JOIN p ON f.id = p.parent_id
         ) SELECT id, name FROM p ORDER BY depth DESC`,
        [folder.id]
      );
      path = rows;
    }
    res.json({
      path,
      folders: folders.rows,
      files: files.rows.map(links.withLinks),
    });
  } catch (err) {
    next(err);
  }
});

// Yöneticinin müşteriye teslim ettiği dosyalar (müşteri yalnızca görür/indirir).
router.get('/deliveries', async (req, res, next) => {
  try {
    const client = await getClient(req.user.id);
    if (!client || client.status === 'pending' || client.status === 'rejected') return res.json({ files: [] });
    const { rows } = await db.query(
      `SELECT id, name, size_bytes, mime_type, created_at FROM panel_files
       WHERE user_id = $1 AND kind = 'delivery' AND status = 'ready' AND deleted_at IS NULL
       ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ files: rows.map(links.withLinks) });
  } catch (err) {
    next(err);
  }
});

router.post('/folders', requireApproved(), async (req, res, next) => {
  try {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: 'Klasör adı gerekli.' });
    const parent = await resolveFolder(req, req.body.parentId);
    const created = await drive.createFolder(name, parent.driveId);
    const { rows } = await db.query(
      `INSERT INTO panel_folders (user_id, parent_id, name, drive_folder_id) VALUES ($1, $2, $3, $4)
       RETURNING id, name, created_at`,
      [req.user.id, parent.id, name, created.id]
    );
    res.status(201).json({ folder: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.put('/folders/:id', requireApproved(), async (req, res, next) => {
  try {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: 'Klasör adı gerekli.' });
    const folder = await resolveFolder(req, req.params.id);
    if (!folder.id) return res.status(400).json({ error: 'Ana klasör yeniden adlandırılamaz.' });
    await drive.rename(folder.driveId, name);
    await db.query('UPDATE panel_folders SET name = $1 WHERE id = $2', [name, folder.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Klasör ve altındaki her şey çöpe gider (Drive'da da çöp kutusuna taşınır, 30 gün geri alınabilir).
router.delete('/folders/:id', requireApproved(), async (req, res, next) => {
  try {
    const folder = await resolveFolder(req, req.params.id);
    if (!folder.id) return res.status(400).json({ error: 'Ana klasör silinemez.' });
    await drive.trash(folder.driveId);
    const { rows } = await db.query(
      `WITH RECURSIVE t AS (
         SELECT id FROM panel_folders WHERE id = $1
         UNION ALL SELECT f.id FROM panel_folders f JOIN t ON f.parent_id = t.id
       ), df AS (
         UPDATE panel_folders SET deleted_at = now() WHERE id IN (SELECT id FROM t) AND deleted_at IS NULL
         RETURNING name
       ), dfi AS (
         UPDATE panel_files SET deleted_at = now() WHERE folder_id IN (SELECT id FROM t) AND deleted_at IS NULL
         RETURNING id
       ) SELECT (SELECT name FROM panel_folders WHERE id = $1) AS name, (SELECT count(*) FROM dfi) AS files`,
      [folder.id]
    );
    await logEvent(req.user.id, 'delete_folder', `${rows[0].name} (${rows[0].files} dosya)`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 1) Yükleme oturumu aç: kota/klasör kontrol edilir, Drive'dan tek dosyalık yükleme adresi alınır.
router.post('/uploads', requireApproved({ upload: true }), async (req, res, next) => {
  try {
    const name = cleanName(req.body.name);
    const size = Number(req.body.size);
    const mimeType = String(req.body.mimeType || 'application/octet-stream').slice(0, 150);
    if (!name || !Number.isSafeInteger(size) || size <= 0) {
      return res.status(400).json({ error: 'Dosya bilgisi geçersiz.' });
    }
    const folder = await resolveFolder(req, req.body.folderId);
    const remaining = Number(req.client.quota_bytes) - (await usedBytes(req.user.id));
    if (size > remaining) return res.status(400).json({ error: `"${name}" için yeterli alanınız yok.` });

    const origin = config.webUrl.replace(/\/$/, '');
    const reqOrigin = req.get('origin');
    const uploadUrl = await drive.createResumableSession({
      name,
      parentId: folder.driveId,
      size,
      mimeType,
      // www. alt alanından gelinmişse CORS o kökene açılmalı.
      origin: reqOrigin && reqOrigin.replace('://www.', '://') === origin ? reqOrigin : origin,
    });
    const { rows } = await db.query(
      `INSERT INTO panel_files (user_id, folder_id, name, size_bytes, mime_type) VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [req.user.id, folder.id, name, size, mimeType]
    );
    res.status(201).json({ uploadId: rows[0].id, uploadUrl });
  } catch (err) {
    next(err);
  }
});

// 2) Yükleme bitti: Drive'daki dosya gerçekten bu klasörde ve beyan edilen boyutta mı, doğrulanır.
router.post('/uploads/:id/complete', requireApproved(), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT f.*, COALESCE(pf.drive_folder_id, $3) AS parent_drive_id
       FROM panel_files f LEFT JOIN panel_folders pf ON pf.id = f.folder_id
       WHERE f.id = $1 AND f.user_id = $2 AND f.status = 'uploading' AND f.deleted_at IS NULL AND f.kind = 'upload'`,
      [Number(req.params.id), req.user.id, req.client.drive_folder_id]
    );
    const row = rows[0];
    if (!row) return res.status(404).json({ error: 'Yükleme bulunamadı.' });
    const driveFileId = String(req.body.driveFileId || '');
    const file = driveFileId ? await drive.getFile(driveFileId).catch(() => null) : null;
    if (
      !file ||
      file.trashed ||
      !(file.parents || []).includes(row.parent_drive_id) ||
      Number(file.size) !== Number(row.size_bytes)
    ) {
      return res.status(400).json({ error: 'Yüklenen dosya doğrulanamadı.' });
    }
    await db.query(
      `UPDATE panel_files SET status = 'ready', drive_file_id = $1, mime_type = $2 WHERE id = $3`,
      [file.id, file.mimeType || row.mime_type, row.id]
    );
    await logEvent(req.user.id, 'upload', row.name);
    res.json({ ok: true });
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Bu dosya zaten kayıtlı.' });
    next(err);
  }
});

// Yükleme iptal edildi/başarısız: kota rezervasyonunu bırak.
router.delete('/uploads/:id', async (req, res, next) => {
  try {
    await db.query(
      `DELETE FROM panel_files WHERE id = $1 AND user_id = $2 AND status = 'uploading' AND kind = 'upload'`,
      [Number(req.params.id), req.user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/files/:id', requireApproved(), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, name, drive_file_id FROM panel_files
       WHERE id = $1 AND user_id = $2 AND status = 'ready' AND deleted_at IS NULL AND kind = 'upload'`,
      [Number(req.params.id), req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Dosya bulunamadı.' });
    await drive.trash(rows[0].drive_file_id);
    await db.query('UPDATE panel_files SET deleted_at = now() WHERE id = $1', [rows[0].id]);
    await logEvent(req.user.id, 'delete_file', rows[0].name);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
