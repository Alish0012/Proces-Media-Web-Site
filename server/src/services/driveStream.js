// Drive'dan dayanıklı okuma: bağlantı koparsa, erken biterse ya da 30 sn hiç veri gelmezse
// kaldığı bayttan yeniden istenir; indiren taraf kesintiyi fark etmez.
const drive = require('./drive');

const STALL_MS = 30_000;
const MAX_FAILS = 6; // arada hiç veri gelmeden üst üste

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// [start, end] (uçlar dahil) aralığını Uint8Array parçaları olarak verir.
async function* readRange(driveId, start, end, signal) {
  let pos = start;
  let fails = 0;
  while (pos <= end) {
    const attempt = new AbortController();
    const stop = () => attempt.abort();
    signal?.addEventListener('abort', stop);
    let timer;
    const guard = (promise) => {
      timer = setTimeout(stop, STALL_MS);
      return promise.finally(() => clearTimeout(timer));
    };
    try {
      signal?.throwIfAborted();
      const res = await guard(drive.download(driveId, { range: `bytes=${pos}-${end}`, signal: attempt.signal }));
      const reader = res.body.getReader();
      while (pos <= end) {
        const { done, value } = await guard(reader.read());
        if (done) break;
        pos += value.length;
        fails = 0;
        yield value;
      }
      if (pos <= end) throw new Error('Drive bağlantısı erken bitti');
    } catch (err) {
      if (signal?.aborted || err.status === 404 || ++fails > MAX_FAILS) throw err;
      await sleep(Math.min(8000, 500 * 2 ** fails));
    } finally {
      signal?.removeEventListener('abort', stop);
      attempt.abort();
    }
  }
}

module.exports = { readRange };
