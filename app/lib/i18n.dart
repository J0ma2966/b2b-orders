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
};
