require('dotenv').config();

// Uygulama çalışırken zayıf/varsayılan bir gizli anahtarla ayağa kalkmasın diye
// erken ve net şekilde hata veriyoruz (sessizce güvensiz bir varsayılana düşmek yerine).
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error(
    'JWT_SECRET .env dosyasında tanımlı olmalı ve en az 32 karakter uzunluğunda olmalı. ' +
      'Üretmek için: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
  );
}

// Uygulama zamanında (routes/services) kullanılan bağlantı, kısıtlı yetkili
// procesmedia_app rolünü kullanmalı (least privilege) — postgres superuser'ı DEĞİL.
// DATABASE_URL yalnızca migrate/seed gibi şema değişikliği yapan betikler için ayrılmıştır.
if (!process.env.APP_DATABASE_URL) {
  throw new Error('APP_DATABASE_URL .env dosyasında tanımlı olmalı (kısıtlı yetkili DB rolü).');
}

module.exports = {
  port: process.env.PORT || 4000,
  appUrl: process.env.APP_URL || 'http://localhost:4000',
  webUrl: process.env.WEB_URL || 'http://localhost:3000',
  databaseUrl: process.env.DATABASE_URL,
  appDatabaseUrl: process.env.APP_DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  resendApiKey: process.env.RESEND_API_KEY,
  mailFrom: process.env.MAIL_FROM || 'Proces Media <no-reply@procesmedia.com.tr>',
  ownerEmail: process.env.OWNER_EMAIL || null,
  // Şu an aktif olan ödeme sağlayıcısı — 'shopier' | 'iyzico'. Diğer sağlayıcının
  // kodu/route'u kod tabanında kalır (kullanılmaz) ama silinmez, ileride tek bir
  // env değişikliğiyle geri dönülebilsin diye.
  paymentProvider: process.env.PAYMENT_PROVIDER || 'shopier',
  // Ürün satışı ve online ödeme geçici olarak kapalı; açmak için SALES_ENABLED=true.
  salesEnabled: process.env.SALES_ENABLED === 'true',
  shopier: {
    apiKey: process.env.SHOPIER_API_KEY,
    apiSecret: process.env.SHOPIER_API_SECRET,
    websiteIndex: process.env.SHOPIER_WEBSITE_INDEX || '1',
  },
  iyzico: {
    apiKey: process.env.IYZICO_API_KEY,
    secretKey: process.env.IYZICO_SECRET_KEY,
    // Yanlışlıkla gerçek para hareketi olmasın diye varsayılan sandbox — canlıya
    // alırken IYZICO_BASE_URL'i https://api.iyzipay.com yapmanız gerekir.
    baseUrl: process.env.IYZICO_BASE_URL || 'https://sandbox-api.iyzipay.com',
  },
  downloadTokenTtlMinutes: Number(process.env.DOWNLOAD_TOKEN_TTL_MINUTES) || 10,
  // Müşteri Paneli: dosyalar site sahibinin Google Drive'ına yüklenir (bkz. services/drive.js).
  // Redirect URI, Google Cloud OAuth istemcisinde birebir tanımlı olmalı.
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI ||
      `${process.env.APP_URL || 'http://localhost:4000'}/api/panel-admin/drive/callback`,
  },
  // Büyük ürün dosyaları (Railway volume'ünün 500MB sınırını aşan) Cloudflare R2'de
  // tutulur — file_path DB'de "r2:<prefix>" ise buradan, aksi halde local uploads/'tan
  // servis edilir (bkz. routes/downloads.js).
  r2: {
    accountId: process.env.R2_ACCOUNT_ID,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    bucket: process.env.R2_BUCKET_NAME,
    endpoint: process.env.R2_ACCOUNT_ID
      ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
      : undefined,
  },
};
