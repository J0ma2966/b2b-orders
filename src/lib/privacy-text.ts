// Текст политики конфиденциальности на двух языках. Один источник для страницы /privacy
// и для мобильного API (GET /api/v1/legal/privacy). В тексте: {updated}, {operator}, {contact}
// и [[текст ссылки]] — ссылка на страницу удаления аккаунта.

export type PrivacyBlock = { h: string } | { p: string } | { ul: string[] };

export const PRIVACY: Record<"ru" | "uz", { title: string; blocks: PrivacyBlock[] }> = {
  ru: {
    title: "Политика конфиденциальности",
    blocks: [
      { p: "Обновлено: {updated}. Политика действует для платформы «OptoLink» — сайта и приложений для Android и iOS. Оператор персональных данных: {operator}. Связь: {contact}." },
      { h: "Какие данные мы собираем" },
      { ul: [
        "Аккаунт: имя, телефон, e-mail (по желанию), пароль (хранится только в виде хеша), язык интерфейса.",
        "Организация: название магазина или поставщика, ИНН, адрес, телефоны, точка на карте, логотип и фото.",
        "Заказы и расчёты: заказы, приёмка, оплаты, долги, заявки на замену (с фото и видео брака).",
        "Местоположение: только когда вы нажимаете «Моё местоположение» на карте, чтобы отметить точку магазина. В фоне не отслеживается.",
        "Камера: для сканирования QR-кода при приёмке заказа и снимков брака. Снимки загружаются на сервер, только когда вы их отправляете.",
        "Устройство: токен push-уведомлений, сессия входа, IP-адрес и тип браузера или приложения — для безопасности и журнала входов.",
      ] },
      { h: "Зачем" },
      { p: "Только для работы платформы: оформление и доставка заказов, учёт оплат и долгов, уведомления, защита от мошенничества и журнал действий. Рекламы, слежения (tracking) и продажи данных нет. Платформа не проводит платежи и не хранит данные банковских карт." },
      { h: "Кому передаются" },
      { ul: [
        "Участникам вашего заказа: магазин — поставщику и его доставщику (адрес, телефон, заказ), поставщик — магазину.",
        "Для доставки push-уведомлений: Google (Firebase Cloud Messaging) и Apple (APNs) — только текст уведомления и токен устройства.",
        "Плитки карты загружаются с OpenStreetMap.",
        "Государственным органам — в случаях, предусмотренных законом.",
      ] },
      { h: "Хранение и защита" },
      { p: "Данные обрабатываются по Закону Республики Узбекистан «О персональных данных». Соединение только по HTTPS, пароли хранятся в виде хеша bcrypt, сессия входа в приложении хранится в защищённой cookie и не попадает в резервные копии." },
      { h: "Удаление аккаунта" },
      { p: "Аккаунт можно удалить в любой момент в приложении: Профиль → «Удалить аккаунт». Подробнее: [[удаление аккаунта]]. Имя, телефон, e-mail, пароль, сессии и уведомления удаляются сразу. Заказы, оплаты и долги сохраняются как учётные документы организаций — без вашего имени и телефона." },
      { h: "Ваши права" },
      { p: "Вы можете запросить доступ к своим данным, их исправление или удаление: {contact}. Ответ — в течение 30 дней." },
    ],
  },
  uz: {
    title: "Maxfiylik siyosati",
    blocks: [
      { p: "Yangilangan: {updated}. Ushbu siyosat «OptoLink» platformasi — sayt hamda Android va iOS ilovalariga taalluqli. Shaxsiy ma’lumotlar operatori: {operator}. Aloqa: {contact}." },
      { h: "Qanday ma’lumotlar yigʻiladi" },
      { ul: [
        "Hisob: ism, telefon raqami, e-mail (ixtiyoriy), parol (faqat xesh koʻrinishida saqlanadi), interfeys tili.",
        "Tashkilot: doʻkon yoki yetkazib beruvchi nomi, INN, manzil, telefonlar, xaritadagi nuqta, logotip va rasmlar.",
        "Buyurtmalar va hisob-kitoblar: buyurtmalar, qabul qilish, toʻlovlar, qarzlar, almashtirish arizalari (nuqson rasmi va videosi bilan).",
        "Joylashuv: faqat siz xaritada «Mening joylashuvim» tugmasini bosganingizda, doʻkon nuqtasini belgilash uchun. Fonda kuzatilmaydi.",
        "Kamera: buyurtmani qabul qilishda QR-kodni skanerlash va nuqson rasmini olish uchun. Rasmlar faqat siz yuborganingizda serverga yuklanadi.",
        "Qurilma: push-bildirishnomalar tokeni, kirish sessiyasi, IP-manzil va brauzer/ilova turi — xavfsizlik va kirish jurnali uchun.",
      ] },
      { h: "Nima uchun" },
      { p: "Faqat platforma ishlashi uchun: buyurtma berish va yetkazib berish, toʻlov va qarzlarni hisobga olish, bildirishnomalar, firibgarlikdan himoya va harakatlar auditi. Reklama, kuzatuv (tracking) va ma’lumotlarni sotish yoʻq. Platforma pul oʻtkazmaydi va bank kartalari ma’lumotlarini saqlamaydi." },
      { h: "Kimga beriladi" },
      { ul: [
        "Buyurtmangiz ishtirokchilariga: doʻkon — yetkazib beruvchi va uning kuryeriga (manzil, telefon, buyurtma), yetkazib beruvchi — doʻkonga.",
        "Push-bildirishnomalarni yetkazish uchun: Google (Firebase Cloud Messaging) va Apple (APNs) — faqat bildirishnoma matni va qurilma tokeni.",
        "Xarita plitkalari OpenStreetMap’dan yuklanadi.",
        "Qonunda nazarda tutilgan hollarda davlat organlariga.",
      ] },
      { h: "Saqlash va himoya" },
      { p: "Ma’lumotlar Oʻzbekiston Respublikasining «Shaxsga doir ma’lumotlar toʻgʻrisida»gi qonuniga muvofiq qayta ishlanadi. Ulanish faqat HTTPS orqali, parollar bcrypt xeshi koʻrinishida saqlanadi, kirish sessiyasi ilovada himoyalangan cookie’da saqlanadi va zaxira nusxaga tushmaydi." },
      { h: "Hisobni oʻchirish" },
      { p: "Hisobni istalgan vaqtda ilovada oʻchirish mumkin: Profil → «Hisobni oʻchirish». Batafsil: [[hisobni oʻchirish]]. Ism, telefon, e-mail, parol, sessiyalar va bildirishnomalar darhol oʻchiriladi. Buyurtmalar, toʻlovlar va qarzlar tashkilotlarning hisob hujjatlari sifatida ismingiz va telefoningizsiz saqlanadi." },
      { h: "Sizning huquqlaringiz" },
      { p: "Ma’lumotlaringizni koʻrish, tuzatish va oʻchirishni talab qilishingiz mumkin: {contact}. Javob 30 kun ichida beriladi." },
    ],
  },
};
