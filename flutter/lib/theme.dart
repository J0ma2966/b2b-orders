import 'package:material_ui/material_ui.dart';

/// Цвета из утверждённого дизайна (src/app/globals.css): магазин — ночной чёрный и салатовый,
/// поставщик — фиолетовый с белым, доставщик — тёмный с жёлтым. Логотип «Звено»: зелёный + фиолетовый.
class C {
  static const night = Color(0xFF121714);
  static const night2 = Color(0xFF1F2622);
  static const lime = Color(0xFFC6EF66);
  static const limeDark = Color(0xFF3D5A00);
  static const coral = Color(0xFFFF7A59);
  static const coralSoft = Color(0xFFFFE2D8);
  static const page = Color(0xFFF0F0EA);
  static const surface = Colors.white;
  static const ink = Color(0xFF121714);
  static const muted = Color(0xFF6B7280);
  static const line = Color(0xFFE5E5DF);
  static const brandGreen = Color(0xFF16A34A);
  static const brandViolet = Color(0xFF5B3FD6);
  static const amber = Color(0xFFFDD25E);
  static const tileYellow = Color(0xFFFDD25E);
  static const tilePink = Color(0xFFFFBCD0);
  static const tileBlue = Color(0xFFB1CFFD);
  static const tileMint = Color(0xFFB9EAD1);
  static const tileViolet = Color(0xFFD8CAFD);
  static const tilePeach = Color(0xFFFFD8B4);
}

const display = 'Unbounded';
const sans = 'Onest';

ThemeData appTheme() {
  final base = ThemeData(
    useMaterial3: true,
    fontFamily: sans,
    colorScheme: ColorScheme.fromSeed(
      seedColor: C.lime,
      primary: C.night,
      onPrimary: Colors.white,
      secondary: C.lime,
      onSecondary: C.night,
      surface: C.surface,
      error: const Color(0xFFDC2626),
    ),
    scaffoldBackgroundColor: C.page,
  );
  final r = BorderRadius.circular(16);
  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: C.ink, displayColor: C.ink),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFFF6F6F1),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: C.line)),
      enabledBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: C.line)),
      focusedBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: C.night, width: 1.6)),
      errorBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: Color(0xFFDC2626))),
      labelStyle: const TextStyle(color: C.muted),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: C.night,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(54),
        shape: RoundedRectangleBorder(borderRadius: r),
        textStyle: const TextStyle(fontFamily: sans, fontSize: 16, fontWeight: FontWeight.w600),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: C.ink,
        minimumSize: const Size.fromHeight(52),
        side: const BorderSide(color: C.line),
        shape: RoundedRectangleBorder(borderRadius: r),
        textStyle: const TextStyle(fontFamily: sans, fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: C.ink,
        textStyle: const TextStyle(fontFamily: sans, fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: C.night),
  );
}

/// Кнопка-акцент салатового цвета (главное действие экрана, как в макете).
ButtonStyle limeButton() => FilledButton.styleFrom(backgroundColor: C.lime, foregroundColor: C.night);
