const { S3Client } = require('@aws-sdk/client-s3');
const config = require('../config');

// Cloudflare R2, S3 uyumlu bir API sunar — resmi S3 SDK'sı "region: auto" ve
// R2'nin kendi endpoint'iyle doğrudan çalışır, ayrı bir R2 SDK'sına gerek yoktur.
const r2Client = new S3Client({
  region: 'auto',
  endpoint: config.r2.endpoint,
  credentials: {
    accessKeyId: config.r2.accessKeyId,
    secretAccessKey: config.r2.secretAccessKey,
  },
});

module.exports = { r2Client };
