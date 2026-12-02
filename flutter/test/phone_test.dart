import 'package:flutter_test/flutter_test.dart';
import 'package:optolink/core/phone.dart';

void main() {
  test('normalizes Uzbek numbers', () {
    expect(normalizePhone('90 123-45-67'), '+998901234567');
    expect(normalizePhone('+998 90 123 45 67'), '+998901234567');
    expect(normalizePhone('90 123'), isNull);
  });
  test('formats as typed', () {
    expect(formatLocal('901234567'), '90 123-45-67');
    expect(formatLocal('9012'), '90 12');
    expect(formatLocal('+998901234567'), '90 123-45-67');
    expect(formatPhone('+998901234567'), '+998 90 123-45-67');
  });
}
