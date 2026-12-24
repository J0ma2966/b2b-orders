import 'package:intl/intl.dart';

/// «851 000» — деньги в сумах без копеек, если их нет.
String money(num v) {
  final neg = v < 0;
  final abs = v.abs();
  final whole = abs.truncate();
  final frac = ((abs - whole) * 100).round();
  final s = whole.toString();
  final b = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write(' ');
    b.write(s[i]);
  }
  return '${neg ? '−' : ''}$b${frac > 0 ? ',${frac.toString().padLeft(2, '0')}' : ''}';
}

/// Количество: 5, 2,5, 0,125
String qty(num v) {
  if (v == v.truncate()) return v.truncate().toString();
  return v.toStringAsFixed(3).replaceFirst(RegExp(r'0+$'), '').replaceAll('.', ',');
}

/// «7 ноября», «2 dekabr»
String dayMonth(String? iso, String lang) {
  if (iso == null) return '';
  final d = DateTime.parse(iso).toLocal();
  const ru = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const uz = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  return '${d.day} ${(lang == 'uz' ? uz : ru)[d.month - 1]}';
}

String dateTime(String? iso) => iso == null ? '' : DateFormat('dd.MM.yyyy HH:mm').format(DateTime.parse(iso).toLocal());
String date(String? iso) => iso == null ? '' : DateFormat('dd.MM.yyyy').format(DateTime.parse(iso).toLocal());

/// «3 дек. 2026 г.» — короткая дата, как на сайте.
String dateShort(String? iso, String lang) {
  if (iso == null) return '';
  final d = DateTime.parse(iso).toLocal();
  const ru = ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'];
  const uz = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
  return lang == 'uz' ? '${d.day}-${uz[d.month - 1]}, ${d.year}' : '${d.day} ${ru[d.month - 1]} ${d.year} г.';
}
