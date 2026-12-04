import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/session.dart';
import '../i18n.dart';
import '../shop/notifications_screen.dart';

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
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: const BorderSide(color: Color(0xFFE5E7EB))),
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
        padding: const EdgeInsets.fromLTRB(16, 18, 16, 12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: Color(0xFF111827), height: 1.25)),
              if (sub != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(sub!, style: const TextStyle(color: G.g500, fontSize: 14, height: 1.4))),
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
        margin: const EdgeInsets.symmetric(horizontal: 16),
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: const Color(0x99E5E7EB), borderRadius: BorderRadius.circular(16)),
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
                    decoration: BoxDecoration(
                      color: i == index ? Colors.white : Colors.transparent,
                      borderRadius: BorderRadius.circular(12),
                      boxShadow: i == index ? const [BoxShadow(color: Color(0x14000000), blurRadius: 2, offset: Offset(0, 1))] : null,
                    ),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Text(items[i].$1, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: i == index ? const Color(0xFF5B21B6) : G.g600)),
                        if (items[i].$2 > 0) ...[
                          const SizedBox(width: 5),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                            decoration: BoxDecoration(color: V.violet, borderRadius: BorderRadius.circular(99)),
                            child: Text('${items[i].$2}', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w500)),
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
        padding: const EdgeInsets.fromLTRB(20, 16, 12, 8),
        child: Row(children: [
          Expanded(child: Text(text, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: V.ink))),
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

/// Шапка кабинета поставщика, как на сайте: название, язык, уведомления, выход.
class SupplierHeader extends StatelessWidget {
  const SupplierHeader({super.key});
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    Widget btn(IconData i, String tip, VoidCallback f) =>
        IconButton(onPressed: f, tooltip: tip, icon: Icon(i, size: 20, color: const Color(0xFF4B5563)), constraints: const BoxConstraints.tightFor(width: 40, height: 40), padding: EdgeInsets.zero);
    return Container(
      height: 56,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: const BoxDecoration(color: Color(0xF2FFFFFF), border: Border(bottom: BorderSide(color: Color(0x14000000)))),
      child: Row(children: [
        Expanded(child: Text(l.t('Кабинет поставщика'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: V.violet))),
        const LangSwitch(accent: V.violet, words: true, onAccent: Colors.white),
        const SizedBox(width: 4),
        Builder(builder: (context) {
          final session = context.watch<Session>();
          final unread = ((session.me?.json['unreadNotifications'] as num?) ?? 0).toInt();
          return Badge(
            isLabelVisible: unread > 0,
            backgroundColor: const Color(0xFFDC2626),
            offset: const Offset(-4, 4),
            label: Text(unread > 99 ? '99+' : '$unread'),
            child: btn(LucideIcons.bell, l.t('Уведомления'), () async {
              await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen()));
              session.refreshMe().ignore();
            }),
          );
        }),
        btn(LucideIcons.logOut, l.t('Выйти'), () => context.read<Session>().signOut()),
      ]),
    );
  }
}

/// Серые тона сайта.
class G {
  static const g900 = Color(0xFF111827);
  static const g700 = Color(0xFF374151);
  static const g600 = Color(0xFF4B5563);
  static const g500 = Color(0xFF6B7280);
  static const g400 = Color(0xFF9CA3AF);
  static const g300 = Color(0xFFD1D5DB);
  static const g200 = Color(0xFFE5E7EB);
  static const g100 = Color(0xFFF3F4F6);
}

/// Один белый блок со строками через тонкую линию, как списки на сайте.
class VList extends StatelessWidget {
  const VList({super.key, required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: VCard(
          padding: EdgeInsets.zero,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (var i = 0; i < children.length; i++) ...[if (i > 0) const Divider(height: 1, thickness: 1, color: G.g100), children[i]],
          ]),
        ),
      );
}

/// Поле поиска, как на сайте: белое, скруглённое.
class VSearch extends StatelessWidget {
  const VSearch({super.key, required this.controller, required this.hint, required this.onChanged, this.icon = false});
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String> onChanged;
  final bool icon;
  @override
  Widget build(BuildContext context) {
    final b = OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: G.g200));
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
      child: TextField(
        controller: controller,
        onChanged: onChanged,
        style: const TextStyle(fontSize: 16),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: const TextStyle(color: G.g400, fontSize: 16),
          prefixIcon: icon ? const Icon(LucideIcons.search, size: 18, color: G.g400) : null,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          border: b,
          enabledBorder: b,
          focusedBorder: b.copyWith(borderSide: const BorderSide(color: V.violet, width: 2)),
        ),
      ),
    );
  }
}

/// Ссылка в шапке страницы («Лист сборки», «Скачать в Excel»).
class VLink extends StatelessWidget {
  const VLink(this.text, this.onTap, {super.key, this.icon});
  final String text;
  final VoidCallback onTap;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            if (icon != null) Padding(padding: const EdgeInsets.only(right: 4), child: Icon(icon, size: 14, color: V.violet)),
            Text(text, style: const TextStyle(color: V.violet, fontSize: 14)),
          ]),
        ),
      );
}

/// Буквы для значка магазина, как на сайте: «Магазин «Нур»» → «Н», «Baraka Market» → «BM».
String shopInitials(String name) {
  final skip = RegExp(r"^(магазин|минимаркет|супермаркет|do[ʻ'‘]koni|minimarketi|supermarketi)$", caseSensitive: false);
  final words = name.replaceAll(RegExp(r"""[«»"'()]"""), ' ').split(RegExp(r'\s+')).where((w) => w.length > 1 && !skip.hasMatch(w)).toList();
  final r = words.take(2).map((w) => w[0]).join();
  return (r.isEmpty ? (name.isEmpty ? '?' : name.substring(0, 1)) : r).toUpperCase();
}

/// Заголовок внутренней страницы: стрелка назад, название, пояснение, действия справа.
class VBackTitle extends StatelessWidget {
  const VBackTitle(this.title, {super.key, this.sub, this.trailing});
  final String title;
  final String? sub;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            InkWell(
              onTap: () => Navigator.pop(context),
              borderRadius: BorderRadius.circular(8),
              child: Semantics(button: true, label: context.t('Назад'), child: const Padding(padding: EdgeInsets.fromLTRB(0, 4, 8, 4), child: Icon(LucideIcons.chevronLeft, size: 22, color: G.g700))),
            ),
            Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: G.g900, height: 1.25))),
          ]),
          if (sub != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(sub!, style: const TextStyle(color: G.g500, fontSize: 14, height: 1.4))),
          if (trailing != null) Padding(padding: const EdgeInsets.only(top: 10), child: trailing!),
        ]),
      );
}
