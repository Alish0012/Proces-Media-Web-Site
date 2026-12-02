const archiver = require('archiver');
const { ListObjectsV2Command, GetObjectCommand } = require('@aws-sdk/client-s3');
const { r2Client } = require('./r2');
const config = require('../config');

function appendLicense(archive, { productName, buyer, order }) {
  const licenseText = [
    'Proces Media - Lisans Bilgisi',
    '================================',
    `Ürün: ${productName}`,
    `Sipariş No: ${order.id}`,
    `Alıcı: ${buyer.name || ''} <${buyer.email}>`,
    `İndirme Tarihi: ${new Date().toISOString()}`,
    '',
    'Bu dosya yalnızca yukarıdaki alıcı için satın alınmıştır.',
    'İzinsiz kopyalama, paylaşma veya yeniden satış yasaktır.',
  ].join('\n');

  archive.append(licenseText, { name: 'license.txt' });
}

// product.file_path bir klasör (local) veya R2 prefix'i olmalı (satılan eklentinin
// dosyaları içinde). Her indirmede içerik sıfırdan zip'lenir ve içine alıcıya özel
// bir license.txt eklenir. Böylece dağıtılan her zip alıcıya özel damgalanmış olur.
function streamWatermarkedZip({ productDir, productName, buyer, order, res }) {
  const archive = archiver('zip', { zlib: { level: 9 } });

  archive.on('error', (err) => {
    throw err;
  });

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${productName.replace(/[^a-z0-9-_]+/gi, '_')}.zip"`
  );

  archive.pipe(res);
  archive.directory(productDir, false);
  appendLicense(archive, { productName, buyer, order });

  return archive.finalize();
}

// Railway volume'ünün 500MB sınırını aşan büyük ürünler için: dosyalar Cloudflare
// R2'de tutulur, indirme anında R2'den okunup zip'e akıtılır (diske hiç yazılmaz).
async function streamWatermarkedZipFromR2({ prefix, productName, buyer, order, res }) {
  const archive = archiver('zip', { zlib: { level: 9 } });

  archive.on('error', (err) => {
    throw err;
  });

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${productName.replace(/[^a-z0-9-_]+/gi, '_')}.zip"`
  );

  archive.pipe(res);

  const normalizedPrefix = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const listed = await r2Client.send(
    new ListObjectsV2Command({ Bucket: config.r2.bucket, Prefix: normalizedPrefix })
  );

  for (const obj of listed.Contents || []) {
    const { Body } = await r2Client.send(
      new GetObjectCommand({ Bucket: config.r2.bucket, Key: obj.Key })
    );
    archive.append(Body, { name: obj.Key.slice(normalizedPrefix.length) });
  }

  appendLicense(archive, { productName, buyer, order });

  return archive.finalize();
}

module.exports = { streamWatermarkedZip, streamWatermarkedZipFromR2 };
