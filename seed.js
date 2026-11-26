// Boshlang'ich kitoblar (baza bo'sh bo'lganda bir marta yoziladi)
const b = (title, author, category, price, oldPrice, rating, reviews, pages, publisher, coverType, badge, isBestseller, theme, pattern, description) =>
  ({ title, author, category, price, oldPrice, rating, reviews, pages, publisher, coverType, badge, isBestseller, theme, pattern, description });

module.exports = [
  b("O'tkan kunlar", "Abdulla Qodiriy", "O'zbek adabiyoti", 55000, 68000, 5.0, 342, 432, "Yangi Asr Avlodi", "Qattiq muqova", "Bestseller", 1, "emerald", "ornament",
    "O'zbek romanchiligining asoschisi Abdulla Qodiriyning shoh asari. Otabek va Kumushbibining pok sevgisi, XIX asr o'rtalaridagi tarixiy-ijtimoiy muhit va ma'naviy qadriyatlar yuksak badiiy mahorat bilan tasvirlangan."),
  b("Ufq", "Said Ahmad", "O'zbek adabiyoti", 68000, null, 4.9, 198, 688, "G'afur G'ulom nashriyoti", "Qattiq muqova", "Klassika", 1, "amber", "rays",
    "O'zbek xalqining Ikkinchi jahon urushi yillaridagi matonati, sadoqati va tinch hayot uchun kurashi haqida hikoya qiluvchi mashhur trilogiya."),
  b("Martin Iden", "Jek London", "Jahon adabiyoti", 62000, 74000, 4.9, 276, 464, "Asaxiy Books", "Qattiq muqova", "Bestseller", 1, "navy", "waves",
    "Oddiy dengizchining ulkan iroda, tinimsiz o'qish va mehnat orqali mashhur yozuvchiga aylanishi hamda jamiyatdagi soxtaliklar bilan to'qnashuvi haqidagi ta'sirli roman."),
  b("Alkimyogar", "Paulo Koelyo", "Jahon adabiyoti", 48000, null, 4.8, 412, 224, "Zukko Kitobxon", "Yumshoq muqova", "Ommabop", 1, "ochre", "sun",
    "O'z orzusi va taqdir yo'lini izlab sahro bo'ylab safarga chiqqan cho'pon Santyagoning falsafiy va ilhomlantiruvchi sarguzashti."),
  b("Oydin tunlar", "Fyodor Dostoyevskiy", "Psixologiya", 42000, 50000, 4.8, 164, 192, "Yoshlar Matbuoti", "Yumshoq muqova", "Chegirma", 0, "indigo", "frame",
    "Peterburgning oydin tunlarida uchrashgan ikki yolg'iz qalbning ichki kechinmalari, orzulari va nozik psixologik holatlari haqida lirik qissa."),
  b("Choliqushi", "Rashod Nuri Guntekin", "Jahon adabiyoti", 58000, null, 4.9, 289, 512, "Yangi Asr Avlodi", "Qattiq muqova", "Bestseller", 1, "burgundy", "ornament",
    "Jasur, mag'rur va mehribon o'qituvchi Farida hayoti, uning qiyinchiliklarga to'la taqdiri va sadoqatli muhabbati haqidagi eng sevimli turk romani."),
  b("Atom odatlar", "Jeyms Klir", "Biznes va rivojlanish", 65000, 78000, 5.0, 520, 336, "Asaxiy Books", "Qattiq muqova", "Bestseller", 1, "teal", "minimal",
    "Har kuni atigi 1% yaxshilanish orqali hayotingizda ulkan natijalarga erishish, foydali odatlarni shakllantirish va zararli odatlardan voz kechish bo'yicha amaliy qo'llanma."),
  b("Boy ota, kambag'al ota", "Robert Kiyosaki", "Biznes va rivojlanish", 54000, null, 4.7, 315, 288, "Factor Books", "Yumshoq muqova", "Top savdo", 1, "plum", "frame",
    "Moliyaviy savodxonlik, aktiv va passivlar farqi hamda pulni o'zingiz uchun ishlashga majbur qilish sirlari haqida dunyoga mashhur biznes kitobi."),
  b("Sariq devni minib", "Xudoyberdi To'xtaboyev", "Bolalar adabiyoti", 38000, 45000, 4.9, 245, 256, "Yangi Asr Avlodi", "Qattiq muqova", "Bolalar uchun", 0, "sage", "sun",
    "Sehrli qalpoqchani topib olgan Hoshimjonning qiziqarli, kulgili va tarbiyaviy ahamiyatga ega ajoyib sarguzashtlari."),
  b("Yulduzli tunlar", "Pirimqul Qodirov", "O'zbek adabiyoti", 64000, null, 4.9, 210, 560, "Sharq nashriyoti", "Qattiq muqova", "Tarixiy", 1, "crimson", "ornament",
    "Buyuk shoh va shoir Zahiriddin Muhammad Boburning murakkab hayot yo'li, Vatan sog'inchi va ilm-fan homiyligi haqida muhtasham tarixiy roman."),
  b("1984", "Jorj Oruell", "Psixologiya", 52000, 60000, 4.8, 294, 352, "Nihol nashriyoti", "Yumshoq muqova", "Chegirma", 0, "charcoal", "minimal",
    "Totalitar jamiyat, inson erkinligi, axborot manipulyatsiyasi va shaxsiy tafakkur uchun kurash haqida XX asrning eng mashhur antiutopik asari."),
  b("Kichkina shahzoda", "Antuan de Sent-Ekzyuperi", "Bolalar adabiyoti", 35000, null, 5.0, 380, 128, "Zukko Kitobxon", "Qattiq muqova", "Sovg'abop", 1, "slate", "rays",
    "Do'stlik, mehr-oqibat va mas'uliyat haqida ham bolalar, ham kattalar qalbidan chuqur joy olgan betakror falsafiy ertak-qissa."),
];
