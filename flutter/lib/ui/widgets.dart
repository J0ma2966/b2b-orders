import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../theme.dart';
import 'common.dart';
import 'format.dart';

/// Фото товара: сохраняется на телефоне после первого показа, без связи берётся оттуда.
class Photo extends StatelessWidget {
  const Photo(this.path, {super.key, this.size = 64, this.radius = 14, this.fit = BoxFit.contain, this.color = const Color(0xFFF3F3EE)});
  final String? path;
  final double? size;
  final double radius;
  final BoxFit fit;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final base = context.read<ApiClient>().baseUrl;
    final empty = Icon(Icons.inventory_2_outlined, color: Colors.black26, size: (size ?? 80) * 0.4);
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: Container(
        width: size,
        height: size,
        color: color,
        alignment: Alignment.center,
        child: path == null
            ? empty
            : CachedNetworkImage(
                imageUrl: path!.startsWith('http') ? path! : '$base$path',
                fit: fit,
                width: size,
                height: size,
                fadeInDuration: const Duration(milliseconds: 150),
                placeholder: (_, _) => const SizedBox.shrink(),
                errorWidget: (_, _, _) => empty,
              ),
      ),
    );
  }
}

/// Квадратик с буквами названия («ТО» — «Ташкент Опт»), цвет — по названию.
class Initials extends StatelessWidget {
  const Initials(this.name, {super.key, this.size = 44, this.dark = false});
  final String name;
  final double size;
  final bool dark;
  static const _colors = [C.tileYellow, C.tileBlue, C.tilePink, C.tileMint, C.tileViolet, C.tilePeach];

  /// Цвет плитки по названию — тот же расчёт, что на сайте: один поставщик всегда одного цвета.
  static Color colorOf(String seed) {
    var h = 0;
    for (final c in seed.codeUnits) {
      h = (h * 31 + c) & 0xFFFFFFFF;
    }
    return _colors[h % _colors.length];
  }

  static String letters(String name) {
    final words = name.replaceAll(RegExp(r'[«»"()]|ООО|ИП|MChJ|XK', caseSensitive: false), ' ').trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    if (words.isEmpty) return '?';
    return (words.length == 1 ? words[0].substring(0, words[0].length.clamp(1, 2)) : '${words[0][0]}${words[1][0]}').toUpperCase();
  }

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: dark ? C.lime : colorOf(name),
          borderRadius: BorderRadius.circular(size * 0.3),
        ),
        child: Text(letters(name), style: TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: size * 0.32, color: C.night)),
      );
}

/// «− N +»: количество в корзине. Ноль — одна кнопка «+».
class QtyStepper extends StatelessWidget {
  const QtyStepper({super.key, required this.value, required this.onChanged, this.min = 0, this.step = 1, this.max, this.compact = false});
  final num value;
  final num min, step;
  final num? max;
  final bool compact;
  final ValueChanged<num> onChanged;

  void _set(num v) {
    HapticFeedback.selectionClick();
    onChanged(v);
  }

  @override
  Widget build(BuildContext context) {
    final h = compact ? 36.0 : 40.0;
    if (value <= 0) {
      return SizedBox(
        height: h,
        width: h,
        child: IconButton.filled(
          style: IconButton.styleFrom(backgroundColor: C.lime, foregroundColor: C.night, padding: EdgeInsets.zero),
          onPressed: max != null && max! <= 0 ? null : () => _set(min > step ? min : step),
          icon: const Icon(Icons.add_rounded, size: 22),
        ),
      );
    }
    final canUp = max == null || value + step <= max!;
    return Container(
      height: h,
      decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(99)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        _btn(Icons.remove_rounded, () => _set(value - step < min ? 0 : value - step)),
        ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 28),
          child: Text(qty(value), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
        ),
        _btn(Icons.add_rounded, canUp ? () => _set(value + step) : null),
      ]),
    );
  }

  Widget _btn(IconData i, VoidCallback? f) => InkResponse(
        onTap: f,
        radius: 22,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Icon(i, size: 20, color: f == null ? Colors.black26 : C.night),
        ),
      );
}

/// «851 000 сум» — сумма крупно, «сум» мелко.
class Money extends StatelessWidget {
  const Money(this.value, {super.key, this.size = 16, this.color = C.ink, this.weight = FontWeight.w700, this.displayFont = false});
  final num value;
  final double size;
  final Color color;
  final FontWeight weight;
  final bool displayFont;
  @override
  Widget build(BuildContext context) => Text.rich(
        TextSpan(children: [
          TextSpan(text: money(value), style: TextStyle(fontSize: size, fontWeight: weight, fontFamily: displayFont ? display : sans)),
          TextSpan(text: ' ${context.t('сум')}', style: TextStyle(fontSize: size * 0.6, fontWeight: FontWeight.w500)),
        ]),
        style: TextStyle(color: color),
      );
}

class Chip2 extends StatelessWidget {
  const Chip2(this.text, {super.key, this.color = Colors.white, this.fg = C.ink, this.icon, this.onTap, this.selected = false});
  final String text;
  final Color color, fg;
  final IconData? icon;
  final VoidCallback? onTap;
  final bool selected;
  @override
  Widget build(BuildContext context) => Material(
        color: selected ? C.night : color,
        borderRadius: BorderRadius.circular(99),
        child: InkWell(
          borderRadius: BorderRadius.circular(99),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (icon != null) ...[Icon(icon, size: 15, color: selected ? Colors.white : fg), const SizedBox(width: 5)],
              Text(text, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: selected ? Colors.white : fg)),
            ]),
          ),
        ),
      );
}

/// Статус заказа цветной плашкой.
class StatusChip extends StatelessWidget {
  const StatusChip(this.status, this.text, {super.key, this.badge = false});
  final String status, text;

  /// Маленькая плашка, как на страницах заказа на сайте (жёлтая, синяя, зелёная, красная).
  final bool badge;
  static (Color, Color) badgeColors(String s) {
    final (bg, _) = colors(s);
    if (bg == C.coralSoft) return (const Color(0xFFFEF9C3), const Color(0xFF854D0E));
    if (bg == const Color(0x80B1CFFD)) return (const Color(0xFFDBEAFE), const Color(0xFF1E40AF));
    if (bg == const Color(0xFFF0F7E0)) return (const Color(0xFFDCFCE7), const Color(0xFF166534));
    if (bg == const Color(0xFFFEE2E2)) return (const Color(0xFFFEE2E2), const Color(0xFF991B1B));
    return (const Color(0xFFF3F4F6), const Color(0xFF374151));
  }

  // Цвета как на сайте (ORDER_STATUS_COLOR): синий, жёлтый, зелёный, красный, серый
  static (Color, Color) colors(String s) => switch (s) {
        'PLACED' || 'ACCEPTED' => (const Color(0x80B1CFFD), C.night),
        'ASSEMBLING' || 'READY' || 'ASSIGNED' || 'IN_TRANSIT' || 'PARTIALLY_ACCEPTED' || 'NEEDS_CONFIRMATION' => (C.coralSoft, const Color(0xFF7F1D1D)),
        'DELIVERED' || 'COMPLETED' => (const Color(0xFFF0F7E0), C.limeDark),
        'CANCELLED_BY_SHOP' || 'CANCELLED_BY_SUPPLIER' || 'REJECTED' || 'NOT_DELIVERED' || 'DELIVERY_PROBLEM' => (const Color(0xFFFEE2E2), const Color(0xFF991B1B)),
        _ => (C.page, const Color(0xFF4B5563)),
      };
  @override
  Widget build(BuildContext context) {
    final (bg, fg) = badge ? badgeColors(status) : colors(status);
    return Container(
      padding: badge ? const EdgeInsets.symmetric(horizontal: 10, vertical: 2) : const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
      child: Text(text, style: TextStyle(fontSize: 12, fontWeight: badge ? FontWeight.w500 : FontWeight.w700, color: fg), maxLines: 1, overflow: TextOverflow.ellipsis),
    );
  }
}

class CardBox extends StatelessWidget {
  const CardBox({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.color = Colors.white, this.onTap, this.radius = 22});
  final Widget child;
  final EdgeInsets padding;
  final Color color;
  final VoidCallback? onTap;
  final double radius;
  @override
  Widget build(BuildContext context) => Material(
        color: color,
        borderRadius: BorderRadius.circular(radius),
        child: InkWell(borderRadius: BorderRadius.circular(radius), onTap: onTap, child: Padding(padding: padding, child: child)),
      );
}

/// Пустой экран с объяснением, что делать.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, this.text, this.action, this.onAction});
  final IconData icon;
  final String title;
  final String? text, action;
  final VoidCallback? onAction;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 40),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(color: C.lime.withValues(alpha: 0.5), shape: BoxShape.circle),
            child: Icon(icon, size: 34, color: C.night),
          ),
          const SizedBox(height: 16),
          Text(title, textAlign: TextAlign.center, style: const TextStyle(fontFamily: display, fontSize: 17, fontWeight: FontWeight.w600)),
          if (text != null) ...[
            const SizedBox(height: 8),
            Text(text!, textAlign: TextAlign.center, style: const TextStyle(color: C.muted, height: 1.4)),
          ],
          if (action != null) ...[
            const SizedBox(height: 16),
            FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(200, 48)), onPressed: onAction, child: Text(action!)),
          ],
        ]),
      );
}

/// Шапка раздела крупным шрифтом, как в макете («Корзина 5»).
class PageTitle extends StatelessWidget {
  const PageTitle(this.title, {super.key, this.badge, this.trailing});
  final String title;
  final int? badge;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 16),
        child: Row(children: [
          Flexible(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Headline(title, size: 32))),
          if (badge != null && badge! > 0) ...[
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(99)),
              child: Text('$badge', style: const TextStyle(color: C.lime, fontWeight: FontWeight.w700, fontSize: 13)),
            ),
          ],
          if (trailing != null) ...[const SizedBox(width: 8), trailing!],
        ]),
      );
}
