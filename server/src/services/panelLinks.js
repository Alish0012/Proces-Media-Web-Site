// Müşteri Paneli dosyalarına kısa ömürlü imzalı bağlantılar. <img>/<video> etiketleri
// Authorization başlığı gönderemediği için yetki, adresteki imzalı token ile taşınır.
const jwt = require('jsonwebtoken');
const config = require('../config');

const PURPOSE = 'panel-file';
const TTL = '6h';

function sign(fileId) {
  return jwt.sign({ purpose: PURPOSE, fid: Number(fileId) }, config.jwtSecret, { expiresIn: TTL });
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

module.exports = { sign, verify, withLinks };
