# Mutolaa — onlayn kitob do'koni (to'liq loyiha)

## Imkoniyatlar

**Foydalanuvchi (mijoz):**
- Telefon raqami + parol bilan ro'yxatdan o'tish va kirish
- Kitoblarni ko'rish, qidirish, savat, sevimlilar
- Buyurtma berish (faqat tizimga kirgan holda)
- "Mening buyurtmalarim" — holatini ko'rish

**Admin:**
- Faqat admin kitob qo'sha oladi, tahrirlaydi va o'chiradi
- Barcha buyurtmalarni ko'radi va holatini o'zgartiradi (yangi → tasdiqlandi → yetkazilmoqda → yetkazildi / bekor)
- Statistika: tushum, mijozlar, buyurtmalar soni
- Yangi buyurtma kelganda: **Telegram xabari** + saytda bildirishnoma va ovoz

**To'lov kartasi (pul tushadigan karta):**
- Kartani **faqat admin** qo'shadi: Admin panel → "💳 To'lov kartalari"
- Har bir qo'shish/o'chirish uchun admin **parolini qayta kiritadi**, Telegramga ogohlantirish ketadi (karta almashtirib firibgarlik qilishdan himoya)
- Karta raqami tekshiriladi (16 raqam + Luhn)
- Mijoz checkoutda "Karta orqali" ni tanlasa, faqat admin qo'shgan faol karta ko'rinadi (nusxalash tugmasi bilan). Karta qo'shilmagan bo'lsa — faqat naqd to'lov
- To'lov holati: "kutilmoqda" → admin tushganini tekshirib "To'landi" deb belgilaydi. Tushum statistikasi faqat to'langan buyurtmalarni hisoblaydi

**Xavfsizlik:**
- Parollar bcrypt bilan shifrlanadi; sessiya httpOnly cookie (JWT)
- Admin roli faqat `.env` orqali beriladi — ro'yxatdan o'tish orqali admin bo'lib bo'lmaydi
- Barcha admin amallari serverda ham tekshiriladi (brauzerda tugmani yashirish yetarli emas)
- Narxlar serverda bazadan hisoblanadi (mijoz narxni o'zgartira olmaydi)
- Kirish/ro'yxatdan o'tishda urinishlar cheklangan

## Ishga tushirish

Kerak: **Node.js 18+** (nodejs.org)

```bash
npm install
cp .env.example .env        # Windows: copy .env.example .env
# .env faylini oching: JWT_SECRET, ADMIN_PHONE, ADMIN_PASSWORD, Telegram ma'lumotlarini kiriting
npm start
```

Brauzerda: http://localhost:3000

Admin sifatida kirish: `.env` dagi `ADMIN_PHONE` va `ADMIN_PASSWORD` bilan "Kirish" tugmasi orqali kiring.
Kirgach, yuqoridagi ismingiz bosilsa — "Admin panel" chiqadi.

## Telegram xabarini sozlash (bir marta)

1. Telegramda **@BotFather** → `/newbot` → bot yarating, **TOKEN** oling
2. `.env` ga yozing: `TELEGRAM_BOT_TOKEN=...`
3. Yaratgan botingizni Telegramda oching va **/start** bosing (guruhga xabar kerak bo'lsa — botni guruhga qo'shib, u yerda biror xabar yozing)
4. Terminalda: `npm run telegram` — chat ID ni o'zi topib `.env` ga yozadi va test xabar yuboradi
5. `npm start` bilan serverni qayta ishga tushiring

Tekshirish: saytga admin bo'lib kiring → Admin panel → **✈ Telegram** → "Test xabar yuborish".
Bir nechta kishiga xabar kerak bo'lsa: `TELEGRAM_CHAT_ID=111111,222222` (vergul bilan).

**Ishonchlilik:** xabar avval bazadagi navbatga yoziladi. Internet uzilsa yoki Telegram xato bersa, xabar yo'qolmaydi — avtomatik qayta uriniladi (10s, 20s, 40s ... 10 daqiqagacha), server qayta ishga tushsa ham davom etadi. Admin panelda bot holati, navbatdagi xabarlar soni va oxirgi xato (tushunarli izoh bilan) ko'rinadi.

Eslatma: Telegram ba'zi tarmoqlarda (VPN/firewall) bloklangan bo'lishi mumkin — server joylashgan joydan `api.telegram.org` ochiq bo'lishi kerak.

## Internetga joylash (production)

- `.env` da `NODE_ENV=production` qo'ying va **HTTPS** ishlating (cookie `Secure` bo'ladi)
- VPS (Ubuntu) + Nginx + `pm2 start server.js`, yoki Render/Railway kabi xizmatlar
- Baza — `mutolaa.db` fayli; uni muntazam zaxiralang (backup). Render kabi xizmatlarda doimiy disk (persistent disk) ulang, aks holda qayta ishga tushganda baza o'chadi
- `.env` va `mutolaa.db` fayllarini hech kimga bermang

## Fayl tuzilishi

```
server.js        — backend (API, baza, auth)
telegram.js      — Telegram xabarlari (navbat, qayta urinish)
telegram-setup.js — chat ID ni avtomatik topish (npm run telegram)
seed.js          — boshlang'ich 12 ta kitob
public/index.html — sayt (frontend)
.env.example     — sozlamalar namunasi
```

## Keyingi qadamlar (kerak bo'lsa)

- Click/Payme avtomatik to'lov (shartnoma va merchant kalitlari kerak; hozir to'lov kartaga qo'lda o'tkaziladi va admin tasdiqlaydi)
- Parolni tiklash (SMS orqali), kitob rasmlarini yuklash
