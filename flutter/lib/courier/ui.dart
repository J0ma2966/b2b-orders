import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../theme.dart';
import '../ui/common.dart';
import '../ui/offline_bar.dart';

/// Цвета доставщика из утверждённого дизайна: асфальт и сигнальный жёлтый (как жилет и знаки).
class K {
  static const page = Color(0xFF1D232A);
  static const surface = Color(0xFF28303A);
  static const surface2 = Color(0xFF303945);
  static const line = Color(0xFF414C59);
  static const yellow = Color(0xFFFFD21F);
  static const yellowSoft = Color(0xFF4A421A);
  static const ink = Color(0xFFF1F3F5);
  static const muted = Color(0xFFA3ADB9);
  static const red = Color(0xFFF0575D);
  static const redSoft = Color(0xFF4D2A2F);
  static const redInk = Color(0xFFFFB3B6);
  static const green = Color(0xFF5FD39A);
  static const greenSoft = Color(0xFF255039);
  static const blue = Color(0xFF8AB8FF);
  static const blueSoft = Color(0xFF263A55);
}

ThemeData courierTheme() {
  final r = BorderRadius.circular(16);
  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    fontFamily: sans,
    colorScheme: ColorScheme.fromSeed(
      seedColor: K.yellow,
      brightness: Brightness.dark,
      primary: K.yellow,
      onPrimary: K.page,
      surface: K.surface,
      onSurface: K.ink,
      error: K.red,
    ),
    scaffoldBackgroundColor: K.page,
  );
  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: K.ink, displayColor: K.ink),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: K.surface2,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: K.line)),
      enabledBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: K.line)),
      focusedBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: K.yellow, width: 1.6)),
      errorBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: K.red)),
      labelStyle: const TextStyle(color: K.muted),
      hintStyle: const TextStyle(color: K.muted),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: K.yellow,
        foregroundColor: K.page,
        disabledBackgroundColor: K.surface2,
        disabledForegroundColor: K.muted,
        minimumSize: const Size.fromHeight(58),
        shape: RoundedRectangleBorder(borderRadius: r),
        textStyle: const TextStyle(fontFamily: sans, fontSize: 17, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: K.ink,
        minimumSize: const Size.fromHeight(54),
        side: const BorderSide(color: K.line),
        shape: RoundedRectangleBorder(borderRadius: r),
        textStyle: const TextStyle(fontFamily: sans, fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(foregroundColor: K.yellow, textStyle: const TextStyle(fontFamily: sans, fontSize: 15, fontWeight: FontWeight.w600)),
    ),
    bottomSheetTheme: const BottomSheetThemeData(backgroundColor: K.surface, dragHandleColor: K.line),
    dialogTheme: const DialogThemeData(backgroundColor: K.surface),
    snackBarTheme: const SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: K.yellow,
      contentTextStyle: TextStyle(color: K.page, fontFamily: sans, fontWeight: FontWeight.w600, fontSize: 14),
    ),
  );
}

/// Экран доставщика: тёмная тема и полоска связи сверху.
class CourierPage extends StatelessWidget {
  const CourierPage({super.key, required this.child, this.bottom});
  final Widget child;
  final Widget? bottom;
  @override
  Widget build(BuildContext context) => Theme(data: courierTheme(), child: AppPage(background: K.page, bottom: bottom, child: child));
}

class KCard extends StatelessWidget {
  const KCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.color = K.surface, this.onTap, this.border});
  final Widget child;
  final EdgeInsets padding;
  final Color color;
  final VoidCallback? onTap;
  final Color? border;
  @override
  Widget build(BuildContext context) => Material(
        color: color,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22), side: border == null ? BorderSide.none : BorderSide(color: border!, width: 1.5)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
      );
}

/// Статус доставки плашкой на тёмном фоне.
class KStatus extends StatelessWidget {
  const KStatus(this.status, this.text, {super.key});
  final String status, text;
  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (status) {
      'ASSIGNED' => (K.blueSoft, K.blue),
      'IN_TRANSIT' => (K.yellow, K.page),
      'COMPLETED' || 'PARTIALLY_ACCEPTED' || 'DELIVERED' => (K.greenSoft, K.green),
      'DELIVERY_PROBLEM' || 'NEEDS_CONFIRMATION' || 'NOT_DELIVERED' => (K.redSoft, K.redInk),
      _ => (K.surface2, K.muted),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
      child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: fg)),
    );
  }
}

/// Пометка «ждёт отправки»: действие сохранено на телефоне.
class WaitingNote extends StatelessWidget {
  const WaitingNote(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(color: K.yellowSoft, borderRadius: BorderRadius.circular(14)),
        child: Row(children: [
          const Icon(Icons.schedule_send_rounded, size: 20, color: K.yellow),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(color: K.yellow, fontSize: 13, fontWeight: FontWeight.w600, height: 1.3))),
        ]),
      );
}

class RedNote extends StatelessWidget {
  const RedNote(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(color: K.redSoft, borderRadius: BorderRadius.circular(14)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.error_outline_rounded, size: 20, color: K.redInk),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(color: K.redInk, fontSize: 13, fontWeight: FontWeight.w600, height: 1.3))),
        ]),
      );
}

/// Шапка внутреннего экрана: стрелка назад и заголовок.
class KHeader extends StatelessWidget {
  const KHeader(this.title, {super.key, this.trailing});
  final String title;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 6, 12, 6),
        child: Row(children: [
          IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded, color: K.ink), tooltip: context.t('Назад')),
          Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Headline(title, size: 20, color: K.ink))),
          ?trailing,
        ]),
      );
}

class KTitle extends StatelessWidget {
  const KTitle(this.title, {super.key, this.sub, this.trailing});
  final String title;
  final String? sub;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 18, 16, 12),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Headline(title, size: 26, color: K.ink)),
              if (sub != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(sub!, style: const TextStyle(color: K.muted, fontSize: 13))),
            ]),
          ),
          ?trailing,
        ]),
      );
}

/// Круглая кнопка действия: позвонить, открыть карту.
class RoundAction extends StatelessWidget {
  const RoundAction(this.icon, this.label, this.onTap, {super.key});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Expanded(
        child: Semantics(
          button: true,
          label: label,
          excludeSemantics: true,
          child: Material(
            color: K.surface2,
            borderRadius: BorderRadius.circular(16),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(icon, color: onTap == null ? K.muted : K.yellow, size: 24),
                  const SizedBox(height: 4),
                  Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: onTap == null ? K.muted : K.ink)),
                ]),
              ),
            ),
          ),
        ),
      );
}

void callPhone(String? phone) {
  if (phone == null || phone.isEmpty) return;
  launchUrl(Uri.parse('tel:$phone'));
}

/// Открыть точку в картах: навигатор построит путь от места, где стоит доставщик.
void openMap({num? lat, num? lng, String? address}) {
  final uri = lat != null && lng != null
      ? Uri.parse('https://yandex.ru/maps/?rtext=~$lat,$lng&rtt=auto')
      : Uri.parse('https://yandex.ru/maps/?text=${Uri.encodeComponent(address ?? '')}');
  launchUrl(uri, mode: LaunchMode.externalApplication);
}
