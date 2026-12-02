import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Языки приложения: русский и узбекский (латиница). Ключ — русская фраза, как на сайте
/// (src/lib/i18n/uz.ts); переводы совпадают с сайтом, чтобы человек видел одни и те же слова.
class Lang extends ChangeNotifier {
  Lang([this._code = 'ru']);
  String _code;
  String get code => _code;

  static Future<Lang> load() async {
    try {
      final p = await SharedPreferences.getInstance();
      return Lang(p.getString('lang') ?? 'ru');
    } catch (_) {
      return Lang();
    }
  }

  Future<void> set(String code) async {
    if (code == _code) return;
    _code = code;
    notifyListeners();
    try {
      (await SharedPreferences.getInstance()).setString('lang', code);
    } catch (_) {}
  }

  /// Перевод с подстановкой {0}, {1}…
  String t(String ru, [List<Object?> args = const []]) {
    var s = _code == 'uz' ? (uz[ru] ?? ru) : ru;
    for (var i = 0; i < args.length; i++) {
      s = s.replaceAll('{$i}', '${args[i]}');
    }
    return s;
  }
}

const uz = <String, String>{
  // Вход
  'Вход': 'Kirish',
  'Войти': 'Kirish',
  'Телефон': 'Telefon',
  'Пароль': 'Parol',
  'Забыли пароль?': 'Parolni unutdingizmi?',
  'Нет аккаунта?': 'Akkauntingiz yoʻqmi?',
  'Регистрация магазина': 'Doʻkonni roʻyxatdan oʻtkazish',
  'Вы поставщик?': 'Siz yetkazib beruvchimisiz?',
  'Подать заявку': 'Ariza topshirish',
  'Войти по коду из Telegram': 'Telegramʼdagi kod bilan kirish',
  'Войти по коду из SMS': 'SMS-kod bilan kirish',
  'Войти по паролю': 'Parol bilan kirish',
  'Введите телефон': 'Telefonni kiriting',
  'Введите пароль': 'Parolni kiriting',
  'Неверный номер телефона': 'Telefon raqami notoʻgʻri',
  'Политика конфиденциальности': 'Maxfiylik siyosati',
  'Оптовые заказы для магазинов': 'Doʻkonlar uchun ulgurji buyurtmalar',
  'Заказы, доставка и долги — в одном приложении': 'Buyurtmalar, yetkazish va qarzlar — bitta ilovada',
  // Код
  'Код': 'Kod',
  'Получить код': 'Kodni olish',
  'Введите 6 цифр кода': 'Kodning 6 ta raqamini kiriting',
  'Открыть Telegram': 'Telegramni ochish',
  'Откройте бота, нажмите «Start». В первый раз бот попросит «Поделиться номером».':
      'Botni oching va «Start»ni bosing. Birinchi marta bot «Raqamni ulashish»ni soʻraydi.',
  'Код придёт в SMS на этот номер.': 'Kod shu raqamga SMS orqali keladi.',
  'Отправить код ещё раз': 'Kodni qayta yuborish',
  'Отправить код ещё раз через {0} с': 'Kodni {0} soniyadan keyin qayta yuborish',
  'Другой номер': 'Boshqa raqam',
  'Восстановление пароля': 'Parolni tiklash',
  'Войдите по коду, затем задайте новый пароль.': 'Kod bilan kiring, soʻng yangi parol oʻrnating.',
  // Пароль
  'Новый пароль': 'Yangi parol',
  'Текущий пароль': 'Joriy parol',
  'Повторите пароль': 'Parolni takrorlang',
  'Пароли не совпадают': 'Parollar mos kelmadi',
  'Минимум {0} символов': 'Kamida {0} ta belgi',
  'Сохранить': 'Saqlash',
  'Сменить пароль': 'Parolni oʻzgartirish',
  'Задайте свой пароль': 'Oʻz parolingizni oʻrnating',
  'Пароль выдан временно. Придумайте свой, чтобы продолжить.':
      'Parol vaqtincha berilgan. Davom etish uchun oʻzingiznikini oʻylab toping.',
  'Пароль сохранён': 'Parol saqlandi',
  // Связь
  'Нет связи': 'Aloqa yoʻq',
  'Нет связи. Показаны сохранённые данные': 'Aloqa yoʻq. Saqlangan maʼlumotlar koʻrsatilmoqda',
  'Нет связи. Обновлено в {0}': 'Aloqa yoʻq. {0} da yangilangan',
  'Ждут отправки: {0}. Отправим, когда появится связь': 'Yuborishni kutmoqda: {0}. Aloqa paydo boʻlganda yuboramiz',
  'Отправляем: {0}…': 'Yuborilmoqda: {0}…',
  'Не отправлено: {0}. Нажмите, чтобы посмотреть': 'Yuborilmadi: {0}. Koʻrish uchun bosing',
  'Проверить': 'Tekshirish',
  'Для входа нужна связь. Войти нужно один раз, дальше приложение работает и без интернета.':
      'Kirish uchun aloqa kerak. Bir marta kirsangiz, keyin ilova internetsiz ham ishlaydi.',
  'Сервер не ответил. Попробуйте ещё раз.': 'Server javob bermadi. Yana urinib koʻring.',
  // Разделы
  'Магазин': 'Doʻkon',
  'Поставщик': 'Yetkazib beruvchi',
  'Доставщик': 'Kuryer',
  'Выйти': 'Chiqish',
  'Выйти из аккаунта': 'Akkauntdan chiqish',
  'Здравствуйте, {0}': 'Assalomu alaykum, {0}',
  'Раздел «{0}» появится в следующем шаге.': '«{0}» boʻlimi keyingi bosqichda paydo boʻladi.',
  'Кабинет администратора работает на сайте.': 'Administrator kabineti saytda ishlaydi.',
  'Открыть сайт': 'Saytni ochish',
  'У вас пока нет магазина или поставщика.': 'Sizda hali doʻkon yoki yetkazib beruvchi yoʻq.',
  'Язык': 'Til',
  'Сервер': 'Server',
  'Адрес сервера': 'Server manzili',
  'Отмена': 'Bekor qilish',
  // Магазин
  'Адрес доставки': 'Yetkazib berish manzili',
  'Активные': 'Faol',
  'Артикул': 'Artikul',
  'Без минимума': 'Minimumsiz',
  'Бренд': 'Brend',
  'В корзину': 'Savatga',
  'В пути': 'Yoʻlda',
  'Вам доставляют': 'Sizga yetkazib beradi',
  'Владелец': 'Egasi',
  'Все': 'Hammasi',
  'Главная': 'Bosh sahifa',
  'Дата доставки': 'Yetkazish sanasi',
  'Долги': 'Qarzlar',
  'Доставка': 'Yetkazib berish',
  'Задолженность': 'Qarzdorlik',
  'Заказы': 'Buyurtmalar',
  'История': 'Tarix',
  'Итого': 'Jami',
  'Каждый день': 'Har kuni',
  'Карта': 'Karta',
  'Категория': 'Kategoriya',
  'Комментарий': 'Izoh',
  'Контактное лицо': 'Masʼul shaxs',
  'Корзина': 'Savat',
  'Корзина пуста': 'Savat boʻsh',
  'Корректировка': 'Tuzatish',
  'Лимит': 'Limit',
  'Магазин заблокирован, заказы недоступны': 'Doʻkon bloklangan, buyurtmalar mavjud emas',
  'Назад': 'Orqaga',
  'Наличные': 'Naqd pul',
  'Нет в наличии': 'Mavjud emas',
  'Ничего не найдено': 'Hech narsa topilmadi',
  'Общий долг': 'Umumiy qarz',
  'Операции': 'Operatsiyalar',
  'Осталось по лимиту в долг': 'Nasiya limitidan qoldi',
  'Отменить заказ': 'Buyurtmani bekor qilish',
  'Оформить': 'Rasmiylashtirish',
  'Оформить заказ': 'Buyurtmani rasmiylashtirish',
  'Оформить заказ может только владелец магазина': 'Buyurtmani faqat doʻkon egasi rasmiylashtira oladi',
  'Оформлен': 'Rasmiylashtirilgan',
  'Оформление заказа': 'Buyurtmani rasmiylashtirish',
  'Подарок': 'Sovgʻa',
  'Позвонить': 'Qoʻngʻiroq qilish',
  'Поиск в каталоге поставщика': 'Yetkazib beruvchi katalogidan qidirish',
  'Получен': 'Olingan',
  'Попросить отмену': 'Bekor qilishni soʻrash',
  'Поставщик временно не принимает заказы': 'Yetkazib beruvchi vaqtincha buyurtma qabul qilmayapti',
  'Поставщики': 'Yetkazib beruvchilar',
  'Принят': 'Qabul qilingan',
  'Причина отмены': 'Bekor qilish sababi',
  'Проблема при доставке': 'Yetkazishda muammo',
  'Профиль': 'Profil',
  'Работа в долг разрешена': 'Nasiyaga ishlashga ruxsat berilgan',
  'Сотрудник': 'Xodim',
  'Способ оплаты': 'Toʻlov usuli',
  'Товар или поставщик': 'Mahsulot yoki yetkazib beruvchi',
  'Товары': 'Mahsulotlar',
  'Укажите адрес доставки': 'Yetkazib berish manzilini kiriting',
  'Укажите контактное лицо': 'Masʼul shaxsni kiriting',
  'Язык приложения': 'Ilova tili',
  'сум': 'soʻm',
  'QR для доставщика': 'Kuryer uchun QR',
  'Позиций: {0}': 'Pozitsiyalar: {0}',
  'Товаров: {0}': 'Mahsulotlar: {0}',
  'В корзине: {0}': 'Savatda: {0}',
  'Активных заказов нет': 'Faol buyurtmalar yoʻq',
  'В долг по заказу': 'Buyurtma boʻyicha nasiya',
  'Данные ещё не загружены': 'Maʼlumotlar hali yuklanmagan',
  'Долги видит только владелец магазина': 'Qarzlarni faqat doʻkon egasi koʻradi',
  'Долгов нет': 'Qarz yoʻq',
  'Ещё раз': 'Yana bir bor',
  'Ждёт отправки. Отправим, когда появится связь': 'Yuborishni kutmoqda. Aloqa paydo boʻlganda yuboramiz',
  'Загрузить': 'Yuklash',
  'Заказ ещё не загружен': 'Buyurtma hali yuklanmagan',
  'Заказ отправлен поставщику': 'Buyurtma yetkazib beruvchiga yuborildi',
  'Заказ № {0}': 'Buyurtma № {0}',
  'Заказ: {0}, {1} сум': 'Buyurtma: {0}, {1} soʻm',
  'Заказы приостановлены': 'Buyurtmalar toʻxtatilgan',
  'Запрошена отмена': 'Bekor qilish soʻralgan',
  'Использовано {0}%': '{0}% ishlatilgan',
  'История пуста': 'Tarix boʻsh',
  'К поставщикам': 'Yetkazib beruvchilarga',
  'Каталог ещё не загружен': 'Katalog hali yuklanmagan',
  'Когда поставщики начнут доставлять в ваш район, они появятся здесь.': 'Yetkazib beruvchilar hududingizga yetkazishni boshlaganda, ular shu yerda paydo boʻladi.',
  'Минимальная сумма заказа {0} сум': 'Buyurtmaning minimal summasi {0} soʻm',
  'Минимум для заказа: {0}': 'Buyurtma uchun minimum: {0}',
  'Мои магазины': 'Mening doʻkonlarim',
  'Мои товары': 'Mening mahsulotlarim',
  'Нет связи. Заказ сохранён и уйдёт, когда появится связь': 'Aloqa yoʻq. Buyurtma saqlandi va aloqa paydo boʻlganda yuboriladi',
  'Нужна связь один раз.': 'Bir marta aloqa kerak.',
  'Нужна связь один раз: после этого каталог открывается и без интернета.': 'Bir marta aloqa kerak: shundan soʻng katalog internetsiz ham ochiladi.',
  'Оплата заказа № {0}': 'Buyurtma № {0} toʻlovi',
  'Оплата при получении': 'Qabul qilishda toʻlov',
  'От {0} сум': '{0} soʻmdan',
  'Откройте его один раз при связи — потом он будет доступен и без интернета.': 'Aloqa boʻlganda uni bir marta oching — keyin internetsiz ham ochiladi.',
  'Откройте поставщика и добавьте товары — корзина работает и без интернета.': 'Yetkazib beruvchini oching va mahsulot qoʻshing — savat internetsiz ham ishlaydi.',
  'Отмена заказа № {0}': 'Buyurtma № {0} ni bekor qilish',
  'Отменить': 'Bekor qilish',
  'Отправить': 'Yuborish',
  'Переплата {0} сум': 'Ortiqcha toʻlov {0} soʻm',
  'Перечисление': 'Pul oʻtkazish',
  'Повторить': 'Takrorlash',
  'Повторить заказ № {0}': 'Buyurtma № {0} ni takrorlash',
  'Погашение долга': 'Qarzni toʻlash',
  'Поиск идёт по каталогам, которые вы уже открывали.': 'Qidiruv siz ochgan kataloglar boʻyicha ishlaydi.',
  'Покажите этот код доставщику при получении. Работает и без интернета.': 'Qabul qilishda bu kodni kuryerga koʻrsating. Internetsiz ham ishlaydi.',
  'Поставщик сейчас недоступен для вашего магазина': 'Yetkazib beruvchi hozir doʻkoningiz uchun mavjud emas',
  'Поставщиков пока нет': 'Hozircha yetkazib beruvchilar yoʻq',
  'Превышен кредитный лимит у этого поставщика': 'Bu yetkazib beruvchida nasiya limiti oshib ketgan',
  'Просрочено {0} сум, {1} дн.': '{0} soʻm muddati oʻtgan, {1} kun',
  'Снят с продажи — уберётся при оформлении': 'Sotuvdan olingan — rasmiylashtirishda olib tashlanadi',
  'Товар снят с продажи': 'Mahsulot sotuvdan olingan',
  'Цена изменилась': 'Narx oʻzgardi',
  'Что сегодня': 'Bugun nima',
  'закажем?': 'buyurtma qilamiz?',
  'Чтобы уложиться в кредит, при получении нужно оплатить {0} сум': 'Nasiya limitiga sigʻish uchun qabul qilishda {0} soʻm toʻlash kerak',
  'добавил поставщик': 'yetkazib beruvchi qoʻshgan',
  'долг': 'qarz',
  'ждёт отправки': 'yuborishni kutmoqda',
  'подарок': 'sovgʻa',
  'принято': 'qabul qilindi',
};
