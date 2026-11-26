'use strict';
/**
 * Telegram xabarlari: ishonchli yetkazish.
 *  - Har bir xabar avval bazadagi navbatga (telegram_outbox) yoziladi
 *  - Yuborilmasa (internet uzilishi, Telegram xatosi) — avtomatik qayta uriniladi (10s, 20s, 40s ... 10 daqiqagacha)
 *  - Server qayta ishga tushsa ham yuborilmagan xabarlar yo'qolmaydi
 *  - Bir nechta chat ID (vergul bilan) qo'llab-quvvatlanadi, har biriga alohida yetkaziladi (takrorlanmaydi)
 */
function createTelegram(db) {
  const apiBase = () => process.env.TELEGRAM_API_BASE || 'https://api.telegram.org';
  const token = () => (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatIds = () => (process.env.TELEGRAM_CHAT_ID || '').split(',').map(s => s.trim()).filter(Boolean);
  const configured = () => Boolean(token()) && chatIds().length > 0;
  const MAX_AGE_MS = 24 * 60 * 60 * 1000;

  const state = { lastOk: null, lastError: null, botName: null, tokenError: null, meAt: 0 };
  let timer = null;
  let running = false;

  db.exec(`CREATE TABLE IF NOT EXISTS telegram_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat TEXT NOT NULL,
    text TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_try INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    last_error TEXT
  )`);

  function hint(code, desc) {
    const d = String(desc || '');
    if (code === 401 || /unauthorized/i.test(d)) return "Bot tokeni noto'g'ri (@BotFather bergan tokenni tekshiring)";
    if (/chat not found/i.test(d)) return "Chat ID noto'g'ri yoki botga hali /start yozilmagan";
    if (code === 403 || /blocked|kicked|forbidden/i.test(d)) return "Bot bloklangan yoki guruhdan chiqarilgan — botga qayta /start yozing";
    if (code === 429) return "Telegram so'rovlarni vaqtincha cheklamoqda — birozdan so'ng qayta uriniladi";
    return d || `Telegram xatosi (${code})`;
  }

  async function call(method, payload) {
    let r;
    try {
      r = await fetch(`${apiBase()}/bot${token()}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
        signal: AbortSignal.timeout(10000),
      });
    } catch (e) {
      const err = new Error('Telegram serveriga ulanib bo\'lmadi (internet yoki firewall/VPN ni tekshiring)');
      err.network = true;
      throw err;
    }
    let data = {};
    try { data = await r.json(); } catch (_) { /* JSON emas */ }
    if (!r.ok || !data.ok) {
      const err = new Error(hint(r.status, data.description));
      err.status = r.status;
      err.raw = data.description || '';
      err.retryAfter = data.parameters && data.parameters.retry_after;
      throw err;
    }
    return data.result;
  }

  async function sendOne(chat, text) {
    const body = text.length > 3900 ? text.slice(0, 3890) + '…' : text;
    try {
      return await call('sendMessage', { chat_id: chat, text: body, parse_mode: 'HTML', disable_web_page_preview: true });
    } catch (e) {
      // HTML belgilarida xato bo'lsa, oddiy matn sifatida yuboramiz — xabar baribir yetib boradi
      if (/parse entities/i.test(e.raw || '')) {
        return call('sendMessage', { chat_id: chat, text: body.replace(/<[^>]+>/g, ''), disable_web_page_preview: true });
      }
      throw e;
    }
  }

  async function processOutbox() {
    if (running) return;
    running = true;
    try {
      const rows = db.prepare('SELECT * FROM telegram_outbox WHERE next_try <= ? ORDER BY id LIMIT 20').all(Date.now());
      for (const r of rows) {
        if (!configured()) break;
        try {
          await sendOne(r.chat, r.text);
          db.prepare('DELETE FROM telegram_outbox WHERE id=?').run(r.id);
          state.lastOk = Date.now();
          state.lastError = null;
        } catch (e) {
          state.lastError = e.message;
          if (Date.now() - r.created_at > MAX_AGE_MS) {
            db.prepare('DELETE FROM telegram_outbox WHERE id=?').run(r.id);
            console.error(`[TELEGRAM] Xabar 24 soat davomida yuborilmadi va o'chirildi: ${e.message}`);
            continue;
          }
          const attempts = r.attempts + 1;
          let delay = Math.min(600, 10 * 2 ** Math.min(attempts, 6)) * 1000;
          if (e.retryAfter) delay = Math.max(delay, e.retryAfter * 1000 + 500);
          db.prepare('UPDATE telegram_outbox SET attempts=?, next_try=?, last_error=? WHERE id=?')
            .run(attempts, Date.now() + delay, e.message, r.id);
          console.error(`[TELEGRAM] Yuborilmadi (${attempts}-urinish, keyingisi ${Math.round(delay / 1000)}s dan so'ng): ${e.message}`);
          if (e.status === 429 || e.network) break; // hammasi baribir o'xshash xato beradi
        }
      }
    } catch (e) {
      console.error('[TELEGRAM] Navbat xatosi:', e.message);
    } finally {
      running = false;
    }
  }

  /** Xabarni navbatga qo'yadi (hech qachon xato tashlamaydi — buyurtma jarayoniga xalaqit bermaydi) */
  function enqueue(text) {
    try {
      if (!configured()) {
        console.log('[TELEGRAM] Sozlanmagan (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID) — xabar yuborilmadi');
        return false;
      }
      const t = Date.now();
      const ins = db.prepare('INSERT INTO telegram_outbox (chat,text,attempts,next_try,created_at) VALUES (?,?,0,?,?)');
      for (const c of chatIds()) ins.run(c, String(text), t, t);
      setImmediate(processOutbox);
      return true;
    } catch (e) {
      console.error('[TELEGRAM] Navbatga qo\'yib bo\'lmadi:', e.message);
      return false;
    }
  }

  async function getStatus(force) {
    if (configured() && (force || Date.now() - state.meAt > 60000)) {
      try { state.botName = (await call('getMe')).username; state.tokenError = null; }
      catch (e) { state.botName = null; state.tokenError = e.message; }
      state.meAt = Date.now();
    }
    const pending = db.prepare('SELECT COUNT(*) AS c FROM telegram_outbox').get().c;
    return {
      configured: configured(),
      tokenOk: configured() && !state.tokenError && !!state.botName,
      botName: state.botName,
      tokenError: state.tokenError,
      chats: chatIds().length,
      pending: Number(pending),
      lastOk: state.lastOk,
      lastError: state.lastError,
    };
  }

  /** Hozirning o'zida test xabar yuboradi va har bir chat uchun natijani qaytaradi */
  async function test() {
    if (!configured()) return { configured: false, results: [] };
    const results = [];
    for (const chat of chatIds()) {
      try {
        await sendOne(chat, '✅ <b>Mutolaa</b>: test xabar. Telegram ulanishi ishlayapti!');
        state.lastOk = Date.now();
        results.push({ chat, ok: true });
      } catch (e) {
        results.push({ chat, ok: false, error: e.message });
      }
    }
    return { configured: true, results };
  }

  function start() {
    if (timer) return;
    timer = setInterval(processOutbox, 15000);
    if (timer.unref) timer.unref();
    if (!configured()) {
      console.warn('[TELEGRAM] Sozlanmagan. .env ga TELEGRAM_BOT_TOKEN va TELEGRAM_CHAT_ID yozing (yordam: npm run telegram)');
      return;
    }
    getStatus(true).then(s => {
      if (s.tokenOk) {
        console.log(`[TELEGRAM] Bot ulandi: @${s.botName}`);
        enqueue('✅ <b>Mutolaa</b> serveri ishga tushdi. Yangi buyurtmalar haqida xabarlar shu chatga keladi.');
      } else {
        console.error('[TELEGRAM] Ulanib bo\'lmadi:', s.tokenError);
      }
    });
    setImmediate(processOutbox); // oldingi yuborilmagan xabarlar bo'lsa, yuboramiz
  }

  function stop() { if (timer) clearInterval(timer); timer = null; }

  return { enqueue, getStatus, test, start, stop, processOutbox };
}

module.exports = { createTelegram };
