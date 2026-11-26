'use strict';
/**
 * Telegram sozlash yordamchisi:  npm run telegram
 *  1) Botga Telegramda /start yozing (yoki botni guruhga qo'shib, guruhda biror xabar yozing)
 *  2) Shu buyruqni ishga tushiring — u chat ID ni topadi va .env ga yozib qo'yadi
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const base = process.env.TELEGRAM_API_BASE || 'https://api.telegram.org';

async function api(method, payload) {
  const r = await fetch(`${base}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
    signal: AbortSignal.timeout(15000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.description || `HTTP ${r.status}`);
  return d.result;
}

(async () => {
  if (!token) {
    console.log('XATO: .env faylida TELEGRAM_BOT_TOKEN yo\'q.\n  1) Telegramda @BotFather ga /newbot yozing\n  2) Bergan tokenni .env ga TELEGRAM_BOT_TOKEN=... qilib yozing');
    process.exit(1);
  }
  let me;
  try { me = await api('getMe'); }
  catch (e) { console.log('XATO: token noto\'g\'ri yoki Telegramga ulanib bo\'lmadi:', e.message); process.exit(1); }
  console.log(`Bot topildi: @${me.username}`);

  const updates = await api('getUpdates', { timeout: 0, allowed_updates: ['message', 'my_chat_member', 'channel_post'] });
  const found = new Map();
  for (const u of updates) {
    const chat = (u.message || u.channel_post || u.my_chat_member || {}).chat;
    if (chat) found.set(String(chat.id), chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || '');
  }
  if (!found.size) {
    console.log(`\nHali hech kim botga yozmagan.\n  -> Telegramda @${me.username} ni oching va /start bosing (guruh bo'lsa — botni guruhga qo'shib, u yerda xabar yozing).\n  -> Keyin "npm run telegram" ni qayta ishga tushiring.`);
    process.exit(1);
  }
  console.log('\nTopilgan chatlar:');
  for (const [id, name] of found) console.log(`  ${id}  ${name}`);

  const ids = [...found.keys()];
  const envPath = path.join(__dirname, '.env');
  let env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const line = `TELEGRAM_CHAT_ID=${ids.join(',')}`;
  env = /^TELEGRAM_CHAT_ID=.*$/m.test(env) ? env.replace(/^TELEGRAM_CHAT_ID=.*$/m, line) : env.replace(/\s*$/, '\n') + line + '\n';
  fs.writeFileSync(envPath, env);
  console.log(`\n.env ga yozildi: ${line}`);
  if (ids.length > 1) console.log('Eslatma: bir nechta chat topildi — keraksizlarini .env dan o\'chirib qo\'ying (vergul bilan ajratilgan).');

  try {
    for (const id of ids) await api('sendMessage', { chat_id: id, text: '✅ Mutolaa: Telegram ulandi. Yangi buyurtmalar shu yerga keladi.' });
    console.log('Test xabar yuborildi — Telegramni tekshiring. Endi serverni qayta ishga tushiring: npm start');
  } catch (e) { console.log('Test xabar yuborilmadi:', e.message); }
})().catch(e => { console.log('XATO:', e.message); process.exit(1); });
