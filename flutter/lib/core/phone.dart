// Телефоны Узбекистана: +998 и 9 цифр. Человек вводит только 9 цифр после +998.

String digitsOnly(String s) => s.replaceAll(RegExp(r'\D'), '');

/// 9 цифр номера без кода страны, или null, если номер неполный.
String? localDigits(String input) {
  var d = digitsOnly(input);
  if (d.length == 12 && d.startsWith('998')) d = d.substring(3);
  return d.length == 9 ? d : null;
}

/// «+998901234567» для API, или null.
String? normalizePhone(String input) {
  final d = localDigits(input);
  return d == null ? null : '+998$d';
}

/// «90 123-45-67» из любых цифр (для поля ввода и показа).
String formatLocal(String input) {
  var d = digitsOnly(input);
  if (d.length > 9 && d.startsWith('998')) d = d.substring(3);
  if (d.length > 9) d = d.substring(0, 9);
  final b = StringBuffer();
  for (var i = 0; i < d.length; i++) {
    if (i == 2) b.write(' ');
    if (i == 5 || i == 7) b.write('-');
    b.write(d[i]);
  }
  return b.toString();
}

/// «+998 90 123-45-67»
String formatPhone(String phone) => '+998 ${formatLocal(phone)}';
