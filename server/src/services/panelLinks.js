// Müşteri Paneli dosyalarına kısa ömürlü imzalı bağlantılar. <img>/<video> etiketleri
// Authorization başlığı gönderemediği için yetki, adresteki imzalı token ile taşınır.
const jwt = require('jsonwebtoken');
const config = require('../config');

const PURPOSE = 'panel-file';
const TTL = '25h'; // çok büyük dosya yavaş internette saatler sürebilir

// Token saat başına sabitlenir: listeler kendiliğinden yenilendikçe adresler değişip küçük
// resimler baştan indirilmesin. Bağlantı en az 24 saat geçerli kalır.
const issuedAt = () => Math.floor(Date.now() / 3600000) * 3600;

function sign(fileId) {
  return jwt.sign({ purpose: PURPOSE, fid: Number(fileId), iat: issuedAt() }, config.jwtSecret, { expiresIn: TTL });
}

function verify(token, fileId) {
  try {
    const p = jwt.verify(String(token || ''), config.jwtSecret);
    return p.purpose === PURPOSE && p.fid === Number(fileId);
  } catch {
    return false;
  }
}

// Listelerde her dosyaya önizleme/indirme/küçük resim adresleri eklenir.
function withLinks(file) {
  const t = sign(file.id);
  const base = `${config.appUrl}/api/panel-files/${file.id}`;
  return {
    ...file,
    size_bytes: Number(file.size_bytes),
    url: `${base}?t=${t}`,
    download_url: `${base}?t=${t}&dl=1`,
    thumb_url: `${base}/thumb?t=${t}`,
  };
}

// Bir klasörün tamamını ZIP indirme bağlantısı.
// scope: { uid, kind: 'delivery', group } | { uid, kind: 'folder', folderId }
const ZIP_PURPOSE = 'panel-zip';

function zipUrl(scope) {
  const t = jwt.sign({ purpose: ZIP_PURPOSE, ...scope, iat: issuedAt() }, config.jwtSecret, { expiresIn: TTL });
  return `${config.appUrl}/api/panel-files/zip?t=${t}`;
}

function verifyZip(token) {
  try {
    const p = jwt.verify(String(token || ''), config.jwtSecret);
    return p.purpose === ZIP_PURPOSE ? p : null;
  } catch {
    return null;
  }
}

// Teslim klasörlerinin indirme bağlantıları: { "Düğün": "https://.../zip?t=..." }
function groupLinks(uid, rows) {
  const names = [...new Set(rows.map((r) => r.group_name).filter(Boolean))];
  return Object.fromEntries(names.map((group) => [group, zipUrl({ uid, kind: 'delivery', group })]));
}

module.exports = { sign, verify, withLinks, zipUrl, verifyZip, groupLinks };
