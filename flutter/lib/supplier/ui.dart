import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import '../ui/common.dart';
import '../ui/offline_bar.dart';

/// Цвета поставщика из утверждённого дизайна: фиолетовый с белым. Долги: просрочен — красный,
/// в срок — жёлтый, переплата — зелёный.
class V {
  static const violet = Color(0xFF6D28D9);
  static const violet2 = Color(0xFF7C3AED);
  static const violetSoft = Color(0xFFEDE9FE);
  static const violetBg = Color(0xFFF5F3FF);
  static const page = Color(0xFFF6F5FA);
  static const ink = Color(0xFF1C1830);
  static const muted = Color(0xFF7A7690);
  static const line = Color(0xFFE9E7F2);
  static const red = Color(0xFFDC2626);
  static const redSoft = Color(0xFFFEECEC);
  static const amber = Color(0xFFD97706);
  static const amberSoft = Color(0xFFFFF4DB);
  static const green = Color(0xFF059669);
  static const greenSoft = Color(0xFFE3F6EE);
  static const blue = Color(0xFF2563EB);
  static const blueSoft = Color(0xFFE6EEFF);
}

ThemeData supplierTheme() {
  final r = BorderRadius.circular(14);
  final base = ThemeData(
    useMaterial3: true,
    fontFamily: sans,
    colorScheme: ColorScheme.fromSeed(seedColor: V.violet, primary: V.violet, onPrimary: Colors.white, surface: Colors.white, onSurface: V.ink, error: V.red),
    scaffoldBackgroundColor: V.page,
  );
  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: V.ink, displayColor: V.ink),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      border: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: V.line)),
      enabledBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: V.line)),
      focusedBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: V.violet, width: 1.6)),
      errorBorder: OutlineInputBorder(borderRadius: r, borderSide: const BorderSide(color: V.red)),
      labelStyle: const TextStyle(color: V.muted),
      hintStyle: const TextStyle(color: V.muted),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: V.violet,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(54),
        shape: RoundedRectangleBorder(borderRadius: r),
        textStyle: const TextStyle(fontFamily: sans, fontSize: 16, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: V.ink,
        backgroundColor: Colors.white,
        minimumSize: const Size.fromHeight(52),
        side: const BorderSide(color: V.line),
        shape: RoundedRectangleBorder(borderRadius: r),
        textStyle: const TextStyle(fontFamily: sans, fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: V.violet, textStyle: const TextStyle(fontFamily: sans, fontSize: 15, fontWeight: FontWeight.w600))),
    bottomSheetTheme: const BottomSheetThemeData(backgroundColor: Colors.white, surfaceTintColor: Colors.transparent),
    dialogTheme: const DialogThemeData(backgroundColor: Colors.white, surfaceTintColor: Colors.transparent),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: V.ink),
  );
}

class SupplierPage extends StatelessWidget {
  const SupplierPage({super.key, required this.child, this.bottom});
  final Widget child;
  final Widget? bottom;
  @override
  Widget build(BuildContext context) => Theme(data: supplierTheme(), child: AppPage(background: V.page, bottom: bottom, child: child));
}

class VCard extends StatelessWidget {
  const VCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.color = Colors.white, this.onTap, this.stripe});
  final Widget child;
  final EdgeInsets padding;
  final Color color;
  final VoidCallback? onTap;

  /// Цветная полоска слева (состояние долга).
  final Color? stripe;
  @override
  Widget build(BuildContext context) => Material(
        color: color,
        borderRadius: BorderRadius.circular(18),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: stripe == null
              ? Padding(padding: padding, child: child)
              : IntrinsicHeight(
                  child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Container(width: 4, color: stripe),
                    Expanded(child: Padding(padding: padding, child: child)),
                  ]),
                ),
        ),
      );
}

/// Цвета состояния долга: (текст, фон).
(Color, Color) toneColors(String tone) => switch (tone) {
      'overdue' => (V.red, V.redSoft),
      'due' => (V.amber, V.amberSoft),
      'prepay' => (V.green, V.greenSoft),
      _ => (V.muted, V.page),
    };

String toneOf(num balance, {bool overdue = false}) => balance > 0 ? (overdue ? 'overdue' : 'due') : (balance < 0 ? 'prepay' : 'none');

class VStatus extends StatelessWidget {
  const VStatus(this.status, this.text, {super.key});
  final String status, text;
  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (status) {
      'PLACED' => (V.violet, Colors.white),
      'ACCEPTED' || 'ASSEMBLING' => (V.amberSoft, V.amber),
      'READY' => (V.blueSoft, V.blue),
      'ASSIGNED' || 'IN_TRANSIT' => (V.violetSoft, V.violet),
      'COMPLETED' || 'PARTIALLY_ACCEPTED' || 'DELIVERED' => (V.greenSoft, V.green),
      'DELIVERY_PROBLEM' || 'NEEDS_CONFIRMATION' || 'NOT_DELIVERED' || 'REJECTED' || 'CANCELLED_BY_SHOP' || 'CANCELLED_BY_SUPPLIER' => (V.redSoft, V.red),
      _ => (V.page, V.muted),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
      child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: fg)),
    );
  }
}

/// Цветная строка-пометка: долг магазина, ожидание отправки, ошибка.
class Note extends StatelessWidget {
  const Note(this.text, {super.key, this.icon = Icons.info_outline_rounded, this.fg = V.violet, this.bg = V.violetBg});
  const Note.waiting(this.text, {super.key})
      : icon = Icons.schedule_send_rounded,
        fg = V.amber,
        bg = V.amberSoft;
  const Note.error(this.text, {super.key})
      : icon = Icons.error_outline_rounded,
        fg = V.red,
        bg = V.redSoft;
  const Note.ok(this.text, {super.key})
      : icon = Icons.account_balance_wallet_outlined,
        fg = V.green,
        bg = V.greenSoft;
  final String text;
  final IconData icon;
  final Color fg, bg;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 18, color: fg),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: TextStyle(color: fg, fontSize: 13, fontWeight: FontWeight.w600, height: 1.3))),
        ]),
      );
}

class VHeader extends StatelessWidget {
  const VHeader(this.title, {super.key, this.trailing});
  final String title;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        child: Row(children: [
          Material(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => Navigator.pop(context),
              child: Semantics(button: true, label: context.t('Назад'), child: const SizedBox(width: 42, height: 42, child: Icon(Icons.chevron_left_rounded, color: V.ink))),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: V.ink))),
          ?trailing,
        ]),
      );
}

class VTitle extends StatelessWidget {
  const VTitle(this.title, {super.key, this.sub, this.trailing});
  final String title;
  final String? sub;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 18, 16, 10),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: V.ink, height: 1.15)),
              if (sub != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(sub!, style: const TextStyle(color: V.muted, fontSize: 13))),
            ]),
          ),
          ?trailing,
        ]),
      );
}

/// Переключатель разделов списка («Новые 3 · В работе · Готовы · Все»).
class Segments extends StatelessWidget {
  const Segments({super.key, required this.items, required this.index, required this.onTap});
  final List<(String, int)> items;
  final int index;
  final ValueChanged<int> onTap;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.symmetric(horizontal: 12),
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: const Color(0xFFEAE8F3), borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          for (var i = 0; i < items.length; i++)
            Expanded(
              child: Semantics(
                button: true,
                selected: i == index,
                label: items[i].$1,
                excludeSemantics: true,
                child: GestureDetector(
                  onTap: () => onTap(i),
                  behavior: HitTestBehavior.opaque,
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    height: 36,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: i == index ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(9)),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Text(items[i].$1, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: i == index ? V.violet : V.ink)),
                        if (items[i].$2 > 0) ...[
                          const SizedBox(width: 5),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                            decoration: BoxDecoration(color: V.violet, borderRadius: BorderRadius.circular(99)),
                            child: Text('${items[i].$2}', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                          ),
                        ],
                      ]),
                    ),
                  ),
                ),
              ),
            ),
        ]),
      );
}

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 16, 8),
        child: Row(children: [
          Expanded(child: Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: V.ink))),
          ?trailing,
        ]),
      );
}

class EmptyNote extends StatelessWidget {
  const EmptyNote(this.icon, this.title, {super.key, this.text});
  final IconData icon;
  final String title;
  final String? text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 40),
        child: Column(children: [
          Container(width: 68, height: 68, decoration: const BoxDecoration(color: V.violetSoft, shape: BoxShape.circle), child: Icon(icon, size: 30, color: V.violet)),
          const SizedBox(height: 14),
          Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: V.ink)),
          if (text != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(text!, textAlign: TextAlign.center, style: const TextStyle(color: V.muted, height: 1.4))),
        ]),
      );
}

/// Квадратик с буквами названия на мягком фоне.
class VInitials extends StatelessWidget {
  const VInitials(this.letters, {super.key, this.fg = V.violet, this.bg = V.violetSoft, this.size = 42});
  final String letters;
  final Color fg, bg;
  final double size;
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
        child: Text(letters, style: TextStyle(color: fg, fontWeight: FontWeight.w800, fontSize: size * 0.33)),
      );
}

/// Нижняя панель кнопок на внутренних экранах.
class BottomActions extends StatelessWidget {
  const BottomActions({super.key, required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => children.isEmpty
      ? const SizedBox.shrink()
      : Theme(
          data: supplierTheme(),
          child: Container(
            decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: V.line))),
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  for (var i = 0; i < children.length; i++) ...[if (i > 0) const SizedBox(height: 8), children[i]],
                ]),
              ),
            ),
          ),
        );
}
