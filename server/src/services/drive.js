// Google Drive bağlantısı (Müşteri Paneli). Tüm işlemler site sahibinin hesabı adına,
// sunucuda saklanan refresh token ile yapılır; token tarayıcıya hiç gitmez.
// Kapsam drive.file: uygulama yalnızca kendi oluşturduğu klasör/dosyalara erişir.
const crypto = require('crypto');
const config = require('../config');
const db = require('../db');

const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'openid', 'email'];
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const ROOT_FOLDER_NAME = 'Process Media Müşteriler';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

function httpError(status, publicMessage) {
  return Object.assign(new Error(publicMessage), { status, publicMessage });
}

function isConfigured() {
  return Boolean(config.google.clientId && config.google.clientSecret && config.google.redirectUri);
}

// --- refresh token şifreleme (AES-256-GCM, anahtar JWT_SECRET'tan türetilir) ---
const encKey = crypto.createHash('sha256').update(`panel-drive:${config.jwtSecret}`).digest();

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decrypt(payload) {
  const [iv, tag, data] = payload.split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

async function getSetting(key) {
  const { rows } = await db.query('SELECT value FROM panel_settings WHERE key = $1', [key]);
  return rows[0] ? rows[0].value : null;
}

async function setSetting(key, value) {
  await db.query(
    `INSERT INTO panel_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value]
  );
}

// --- OAuth ---
function authUrl(state) {
  const params = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: config.google.redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // refresh token'ın her bağlamada yeniden verilmesi için
    include_granted_scopes: 'true',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(body) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      ...body,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = httpError(502, 'Google Drive bağlantısı yenilenemedi. Yönetim panelinden Drive\'ı yeniden bağlayın.');
    err.detail = data;
    throw err;
  }
  return data;
}

let cachedAccess = null; // { token, expiresAt }

// Google'dan dönen code ile bağlanır, ana klasörü (yoksa) oluşturur.
async function connect(code) {
  const tokens = await tokenRequest({
    code,
    grant_type: 'authorization_code',
    redirect_uri: config.google.redirectUri,
  });
  if (!tokens.refresh_token) throw httpError(400, 'Google refresh token vermedi, tekrar deneyin.');
  const granted = String(tokens.scope || '').split(' ');
  if (!granted.includes(SCOPES[0])) {
    throw httpError(400, 'Drive izni verilmedi. Bağlarken Drive kutucuğunu işaretleyin.');
  }
  let email = '';
  if (tokens.id_token) {
    const payload = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64url').toString());
    email = payload.email || '';
  }
  await setSetting('drive_refresh_token', encrypt(tokens.refresh_token));
  await setSetting('drive_account_email', email);
  cachedAccess = { token: tokens.access_token, expiresAt: Date.now() + (tokens.expires_in - 60) * 1000 };

  // Ana klasör hâlâ erişilebiliyorsa (aynı hesap yeniden bağlandı) onu koru.
  const rootId = await getSetting('drive_root_folder_id');
  if (rootId) {
    const existing = await getFile(rootId).catch(() => null);
    if (existing && !existing.trashed) return { email };
  }
  const root = await createFolder(ROOT_FOLDER_NAME, null);
  await setSetting('drive_root_folder_id', root.id);
  return { email };
}

async function status() {
  const [token, email, rootId] = await Promise.all([
    getSetting('drive_refresh_token'),
    getSetting('drive_account_email'),
    getSetting('drive_root_folder_id'),
  ]);
  return { configured: isConfigured(), connected: Boolean(token && rootId), email: email || null };
}

async function accessToken() {
  if (cachedAccess && cachedAccess.expiresAt > Date.now()) return cachedAccess.token;
  const stored = await getSetting('drive_refresh_token');
  if (!stored) throw httpError(503, 'Dosya depolama henüz bağlanmadı. Lütfen daha sonra tekrar deneyin.');
  const data = await tokenRequest({ refresh_token: decrypt(stored), grant_type: 'refresh_token' });
  cachedAccess = { token: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
  return cachedAccess.token;
}

async function driveFetch(url, options = {}) {
  const token = await accessToken();
  const res = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = httpError(res.status === 404 ? 404 : 502, 'Google Drive işlemi başarısız oldu.');
    err.detail = body;
    throw err;
  }
  return res;
}

async function rootFolderId() {
  const id = await getSetting('drive_root_folder_id');
  if (!id) throw httpError(503, 'Dosya depolama henüz bağlanmadı. Lütfen daha sonra tekrar deneyin.');
  return id;
}

async function createFolder(name, parentId) {
  const res = await driveFetch(`${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, ...(parentId ? { parents: [parentId] } : {}) }),
  });
  return res.json();
}

async function getFile(id) {
  const res = await driveFetch(
    `${API}/files/${encodeURIComponent(id)}?fields=id,name,size,mimeType,parents,trashed`
  );
  return res.json();
}

async function update(id, body) {
  await driveFetch(`${API}/files/${encodeURIComponent(id)}?fields=id`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const rename = (id, name) => update(id, { name });

// Dosya/klasörü başka bir klasöre taşı (eski üst klasörlerinden çıkarılır).
async function move(id, newParentId) {
  const file = await getFile(id);
  const remove = (file.parents || []).filter((p) => p !== newParentId).join(',');
  if (!remove && (file.parents || []).includes(newParentId)) return;
  const q = new URLSearchParams({ addParents: newParentId, fields: 'id' });
  if (remove) q.set('removeParents', remove);
  await driveFetch(`${API}/files/${encodeURIComponent(id)}?${q}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
}
const trash = (id) => update(id, { trashed: true });
const untrash = (id) => update(id, { trashed: false });

// Tarayıcının dosyayı doğrudan Drive'a parça parça yükleyeceği oturum adresini döner.
// Origin başlığı verildiği için Google bu adrese tarayıcıdan CORS ile PUT kabul eder.
async function createResumableSession({ name, parentId, size, mimeType, origin }) {
  const res = await driveFetch(`${UPLOAD_API}/files?uploadType=resumable&fields=id,name,size,mimeType,parents`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(size),
      Origin: origin,
    },
    body: JSON.stringify({ name, parents: [parentId] }),
  });
  const location = res.headers.get('location');
  if (!location) throw httpError(502, 'Yükleme oturumu açılamadı.');
  return location;
}

// Dosya içeriğini (isteğe bağlı Range ile) Drive'dan akış olarak getirir.
async function download(id, { range, signal } = {}) {
  return driveFetch(`${API}/files/${encodeURIComponent(id)}?alt=media`, {
    headers: range ? { Range: range } : {},
    signal,
  });
}

// Drive'ın ürettiği küçük resim (görsel ve videolar için; Drive işleyene kadar olmayabilir).
async function thumbnail(id, size = 480) {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}?fields=thumbnailLink`);
  const { thumbnailLink } = await res.json();
  if (!thumbnailLink) return null;
  return driveFetch(thumbnailLink.replace(/=s\d+$/, `=s${size}`));
}

module.exports = {
  download,
  thumbnail,
  isConfigured,
  authUrl,
  connect,
  status,
  rootFolderId,
  createFolder,
  getFile,
  move,
  rename,
  trash,
  untrash,
  createResumableSession,
  httpError,
};
