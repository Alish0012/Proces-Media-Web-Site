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
const { dayName, FOLDER_ORDER } = require('../services/dates');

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

// Klasörlerin (alt klasörler dahil) dosya sayısı ve toplam boyutu: id → { count, bytes }
async function folderStats(userId) {
  const { rows } = await db.query(
    `WITH RECURSIVE t AS (
       SELECT id AS root, id FROM panel_folders WHERE user_id = $1 AND deleted_at IS NULL
       UNION ALL
       SELECT t.root, c.id FROM panel_folders c JOIN t ON c.parent_id = t.id WHERE c.deleted_at IS NULL
     )
     SELECT t.root, count(f.id)::int AS count, COALESCE(sum(f.size_bytes), 0)::bigint AS bytes FROM t
     LEFT JOIN panel_files f ON f.folder_id = t.id AND f.status = 'ready' AND f.deleted_at IS NULL AND f.kind = 'upload'
     GROUP BY t.root`,
    [userId]
  );
  return new Map(rows.map((r) => [r.root, { count: r.count, bytes: Number(r.bytes) }]));
}

// Bir klasörün içeriği (alt klasörler + dosyalar) ve kök'e kadar yol.
router.get('/items', requireApproved(), async (req, res, next) => {
  try {
    const folder = await resolveFolder(req, req.query.folder);
    const [stats, folders, files] = await Promise.all([
      folderStats(req.user.id),
      db.query(
        `SELECT id, name, created_at FROM panel_folders
         WHERE user_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND deleted_at IS NULL ORDER BY ${FOLDER_ORDER}`,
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
      folders: folders.rows.map((f) => ({
        ...f,
        file_count: stats.get(f.id)?.count || 0,
        size_bytes: stats.get(f.id)?.bytes || 0,
        zip_url: links.zipUrl({ uid: req.user.id, kind: 'folder', folderId: f.id }),
      })),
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
      `SELECT id, name, size_bytes, mime_type, created_at, review_status, review_note, reviewed_at, group_name, sub_path FROM panel_files
       WHERE user_id = $1 AND kind = 'delivery' AND status = 'ready' AND deleted_at IS NULL
       ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ files: rows.map(links.withLinks), groups: links.groupLinks(req.user.id, rows) });
  } catch (err) {
    next(err);
  }
});

// Müşteri teslimi onaylar ya da düzeltme ister. group verilirse klasörün tamamı için tek yanıt.
async function reviewDelivery(req, res, next, { id = null, group = null }) {
  try {
    const action = req.body.action;
    const note = String(req.body.note || '').trim().slice(0, 2000);
    if (!['approve', 'revision'].includes(action)) return res.status(400).json({ error: 'İşlem geçersiz.' });
    if (action === 'revision' && !note) return res.status(400).json({ error: 'Düzeltme için ne değişmesi gerektiğini yazın.' });
    const approved = action === 'approve';
    const { rows } = await db.query(
      `UPDATE panel_files SET review_status = $1, review_note = $2, reviewed_at = now()
       WHERE user_id = $3 AND ${group !== null ? 'group_name' : 'id'} = $4
         AND kind = 'delivery' AND status = 'ready' AND deleted_at IS NULL
       RETURNING name`,
      [approved ? 'approved' : 'revision', approved ? null : note, req.user.id, group !== null ? group : id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Dosya bulunamadı.' });
    const title = group !== null ? `${group} (${rows.length} dosya)` : rows[0].name;
    await logEvent(req.user.id, approved ? 'delivery_approved' : 'delivery_revision', approved ? title : `${title}: ${note}`);
    if (config.ownerEmail) {
      const u = await db.query('SELECT name, email FROM users WHERE id = $1', [req.user.id]);
      mailer
        .sendPanelReviewNotification(config.ownerEmail, { ...u.rows[0], fileName: title, approved, note })
        .catch((e) => console.error('Onay bildirimi gönderilemedi:', e.message));
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

router.post('/deliveries/review-group', (req, res, next) => {
  const group = String(req.body.group || '');
  if (!group) return res.status(400).json({ error: 'Klasör belirtilmedi.' });
  return reviewDelivery(req, res, next, { group });
});
router.post('/deliveries/:id/review', (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(404).json({ error: 'Dosya bulunamadı.' });
  return reviewDelivery(req, res, next, { id });
});

// Müşterinin tüm yükledikleri (klasör adıyla birlikte, en yeniden eskiye).
router.get('/all-files', requireApproved(), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT f.id, f.name, f.size_bytes, f.mime_type, f.created_at, f.folder_id, pf.name AS folder_name FROM panel_files f
       LEFT JOIN panel_folders pf ON pf.id = f.folder_id
       WHERE f.user_id = $1 AND f.kind = 'upload' AND f.status = 'ready' AND f.deleted_at IS NULL
         AND (pf.id IS NULL OR pf.deleted_at IS NULL)
       ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json({ files: rows.map(links.withLinks) });
  } catch (err) {
    next(err);
  }
});

// Ana klasörden yüklemeye başlanınca o günün tarihli klasörü açılır (varsa o kullanılır).
// Aynı anda iki istek gelirse iki klasör açılmasın diye müşteri başına kilitlenir.
router.post('/folders/today', requireApproved(), async (req, res, next) => {
  const client = await db.pool.connect();
  try {
    const name = dayName();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(4242, $1)', [req.user.id]);
    const { rows } = await client.query(
      `SELECT id, name, created_at FROM panel_folders
       WHERE user_id = $1 AND parent_id IS NULL AND name = $2 AND deleted_at IS NULL LIMIT 1`,
      [req.user.id, name]
    );
    let folder = rows[0];
    if (!folder) {
      const created = await drive.createFolder(name, req.client.drive_folder_id);
      const ins = await client.query(
        `INSERT INTO panel_folders (user_id, parent_id, name, drive_folder_id) VALUES ($1, NULL, $2, $3)
         RETURNING id, name, created_at`,
        [req.user.id, name, created.id]
      );
      folder = ins.rows[0];
    }
    await client.query('COMMIT');
    res.json({ folder });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

router.post('/folders', requireApproved(), async (req, res, next) => {
  try {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: 'Klasör adı gerekli.' });
    const parent = await resolveFolder(req, req.body.parentId);
    // Klasör yüklemede aynı adlı klasör zaten varsa yenisi açılmaz, mevcut olan kullanılır.
    if (req.body.reuse) {
      const { rows: existing } = await db.query(
        `SELECT id, name, created_at FROM panel_folders
         WHERE user_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND name = $3 AND deleted_at IS NULL LIMIT 1`,
        [req.user.id, parent.id, name]
      );
      if (existing[0]) return res.json({ folder: existing[0] });
    }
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
    // Aynı dosya (ad + boyut) daha önce yüklendiyse kullanıcı onay vermeden tekrar yüklenmez.
    if (!req.body.force) {
      const dup = await db.query(
        `SELECT f.created_at, pf.name AS folder_name FROM panel_files f
         LEFT JOIN panel_folders pf ON pf.id = f.folder_id
         WHERE f.user_id = $1 AND f.kind = 'upload' AND f.deleted_at IS NULL AND f.name = $2 AND f.size_bytes = $3
           AND (f.status = 'ready' OR f.created_at > now() - interval '1 day')
         ORDER BY f.created_at DESC LIMIT 1`,
        [req.user.id, name, size]
      );
      if (dup.rows[0]) {
        const d = dup.rows[0];
        const when = new Date(d.created_at).toLocaleDateString('tr-TR');
        const where = d.folder_name ? `"${d.folder_name}" klasörüne` : 'ana klasöre';
        return res.status(409).json({
          error: `"${name}" dosyasını ${when} tarihinde ${where} zaten yüklediniz.`,
          code: 'duplicate',
        });
      }
    }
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
