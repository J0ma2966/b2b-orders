import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'product_tile.dart' hide J;
import 'shop_data.dart';

/// Карточка товара как на сайте: цветная шапка с фото, название и цена, выбор единицы продажи,
/// характеристики и нижняя плашка «− N + В корзину».
class ProductScreen extends StatefulWidget {
  const ProductScreen({super.key, required this.supplierId, required this.productId});
  final String supplierId, productId;
  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  String? _unitId;
  num _qty = 1;
  int _photo = 0;
  String? _added;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final lang = context.watch<Lang>();
    final supplierId = widget.supplierId, productId = widget.productId;
    final cat = data.catalogs[supplierId];
    final p = cat?.products[productId];
    if (p == null) return AppPage(child: EmptyState(icon: Icons.search_off_rounded, title: context.t('Товар снят с продажи')));
    final units = ((p['units'] as List?) ?? []).cast<Map>().map((u) => u.cast<String, dynamic>()).toList();
    final photos = ((p['photos'] as List?) ?? []).cast<String>();
    final fav = cat!.favoriteIds.contains(productId);
    final attrs = ((p['attributes'] as List?) ?? []).cast<Map>();
    final category = cat.categories.where((c) => c['id'] == p['categoryId']).firstOrNull;
    final sName = '${cat.supplier['name']}';
    final canOrder = cat.supplier['ordersDisabled'] != true;
    num avail(J u) => (u['available'] as num?) ?? 0;
    num minOf(J u) => (u['minOrderQty'] as num?) ?? 0;
    final first = units.where((u) => avail(u) > 0).firstOrNull ?? units.firstOrNull;
    final unit = units.where((u) => u['id'] == _unitId).firstOrNull ?? first;
    final main = units.firstOrNull;
    final desc = '${p['description'] ?? ''}';
    final facts = <(String, String)>[
      if (category != null) (lang.t('Категория'), '${category['name']}'),
      if (p['brand'] != null && '${p['brand']}'.isNotEmpty) (lang.t('Бренд'), '${p['brand']}'),
      for (final a in attrs) ('${a['name']}', '${a['value'] ?? ''}'.isEmpty ? lang.t('да') : '${a['value']}'),
    ];
    final w = MediaQuery.sizeOf(context).width;
    final side = (w * 0.78 - 32).clamp(0, 320).toDouble();

    Widget? bar;
    if (canOrder && unit != null) {
      final inCart = data.cartQty(unit['id'] as String);
      final max = (avail(unit) - inCart).clamp(0, double.infinity);
      final floor = inCart <= 0 && minOf(unit) > 1 ? minOf(unit) : 1;
      final q = _qty < floor ? floor : _qty;
      final price = (unit['price'] as num?) ?? 0;
      Widget rb(IconData i, VoidCallback? f) => IconButton(onPressed: f, icon: Icon(i, size: 20), color: Colors.white, disabledColor: Colors.white38, constraints: const BoxConstraints.tightFor(width: 48, height: 48));
      bar = Column(mainAxisSize: MainAxisSize.min, children: [
        if (_added != null)
          Container(
            width: double.infinity,
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(16)),
            child: Row(children: [
              const Icon(LucideIcons.check, size: 16, color: C.lime),
              const SizedBox(width: 8),
              Expanded(child: Text(_added!, style: const TextStyle(color: C.lime, fontWeight: FontWeight.w600, fontSize: 14))),
            ]),
          ),
        Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(28), boxShadow: const [BoxShadow(color: Color(0x55000000), blurRadius: 30, offset: Offset(0, 14), spreadRadius: -10)]),
          child: Row(children: [
            Container(
              height: 64,
              padding: const EdgeInsets.symmetric(horizontal: 4),
              decoration: BoxDecoration(color: C.night2, borderRadius: BorderRadius.circular(20)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                rb(LucideIcons.minus, q <= floor ? null : () => setState(() => _qty = q - 1 < floor ? floor : q - 1)),
                ConstrainedBox(
                  constraints: const BoxConstraints(minWidth: 30),
                  child: Text(qty(q), textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w700)),
                ),
                rb(LucideIcons.plus, q >= max ? null : () => setState(() => _qty = q + 1 > max ? max : q + 1)),
              ]),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Opacity(
                opacity: max <= 0 ? 0.5 : 1,
                child: Material(
                  color: C.lime,
                  borderRadius: BorderRadius.circular(20),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(20),
                    onTap: max <= 0
                        ? null
                        : () {
                            final add = q > max ? max : q;
                            data.setQty(supplierId, unit['id'] as String, inCart + add, label: '${p['name']} — ${qty(inCart + add)} ${unit['label']}');
                            setState(() {
                              _qty = 1;
                              _added = lang.t('Добавлено в корзину');
                            });
                          },
                    child: SizedBox(
                      height: 64,
                      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Text(max <= 0 ? lang.t('Нет в наличии') : lang.t('В корзину'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: C.night, height: 1.2)),
                        if (max > 0) Text('${money(price * q)} ${lang.t('сум')}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.night)),
                      ]),
                    ),
                  ),
                ),
              ),
            ),
          ]),
        ),
      ]);
    }

    return AppPage(
      child: Stack(children: [
        ListView(padding: EdgeInsets.only(bottom: bar == null ? 32 : 130), children: [
          ClipRRect(
            borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
            child: Container(
              color: Initials.colorOf(sName),
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  _round(LucideIcons.chevronLeft, Colors.white, C.night, () => Navigator.pop(context)),
                  const Spacer(),
                  _round(fav ? Icons.favorite_rounded : LucideIcons.heart, C.night, fav ? C.coral : Colors.white, () => data.toggleFavorite(supplierId, productId)),
                ]),
                const SizedBox(height: 8),
                Center(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(32),
                    child: Container(
                      width: side,
                      height: side,
                      color: const Color(0x66FFFFFF),
                      child: photos.isEmpty
                          ? Center(child: Text(Initials.letters('${p['name']}'), style: const TextStyle(fontFamily: display, fontSize: 60, fontWeight: FontWeight.w700, color: Color(0x66121714))))
                          : PageView(
                              onPageChanged: (i) => setState(() => _photo = i),
                              children: [for (final ph in photos) Padding(padding: const EdgeInsets.all(12), child: Photo(ph, size: null, radius: 20, color: Colors.white))],
                            ),
                    ),
                  ),
                ),
                if (photos.length > 1)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      for (var i = 0; i < photos.length; i++)
                        Container(width: i == _photo ? 18 : 7, height: 7, margin: const EdgeInsets.symmetric(horizontal: 3), decoration: BoxDecoration(color: i == _photo ? C.night : const Color(0x33121714), borderRadius: BorderRadius.circular(99))),
                    ]),
                  ),
                const SizedBox(height: 12),
                GestureDetector(
                  onTap: () => Navigator.pop(context),
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(6, 6, 16, 6),
                    decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(99)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Container(
                        width: 32,
                        height: 32,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: Initials.colorOf(sName), shape: BoxShape.circle),
                        child: Text(Initials.letters(sName), style: const TextStyle(fontFamily: display, fontSize: 11, fontWeight: FontWeight.w700, color: C.night)),
                      ),
                      const SizedBox(width: 8),
                      Flexible(child: Text(sName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14))),
                    ]),
                  ),
                ),
              ]),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${p['name']}', style: const TextStyle(fontFamily: display, fontSize: 28, height: 1.25, fontWeight: FontWeight.w700, letterSpacing: -0.5, color: C.night)),
                  if (desc.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(desc, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 16, height: 1.5))),
                ]),
              ),
              if (main != null) ...[
                const SizedBox(width: 16),
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(money((main['price'] as num?) ?? 0), style: const TextStyle(fontFamily: display, fontSize: 28, height: 1.25, fontWeight: FontWeight.w700, color: C.night)),
                  Text('${lang.t('сум')} / ${main['label']}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.muted)),
                ]),
              ],
            ]),
          ),
          if (units.length > 1) ...[
            Padding(padding: const EdgeInsets.fromLTRB(16, 20, 16, 10), child: Text(lang.t('Единица продажи'), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: _grid([
                for (final u in units)
                  () {
                    final on = u['id'] == unit?['id'];
                    final inCart = data.cartQty(u['id'] as String);
                    return GestureDetector(
                      onTap: () => setState(() {
                        _unitId = u['id'] as String;
                        _qty = inCart <= 0 && minOf(u) > 1 ? minOf(u) : 1;
                        _added = null;
                      }),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                        decoration: BoxDecoration(color: on ? C.night : Colors.white, borderRadius: BorderRadius.circular(20)),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(unitTitle(p, u, lang), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: on ? Colors.white70 : C.muted)),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text('${money((u['price'] as num?) ?? 0)} ${lang.t('сум')}', style: TextStyle(fontFamily: display, fontSize: 18, fontWeight: FontWeight.w700, color: on ? C.lime : C.night)),
                          ),
                          Text(
                            [
                              avail(u) > 0 ? lang.t('в наличии {0}', [qty(avail(u))]) : lang.t('нет в наличии'),
                              if (minOf(u) > 0) lang.t('от {0}', [qty(minOf(u))]),
                              if (inCart > 0) lang.t('в корзине {0}', [qty(inCart)]),
                            ].join(' · '),
                            style: TextStyle(fontSize: 12, color: avail(u) > 0 ? (on ? Colors.white60 : C.muted) : const Color(0xFFDC2626)),
                          ),
                        ]),
                      ),
                    );
                  }(),
              ]),
            ),
          ] else if (unit != null && data.cartQty(unit['id'] as String) > 0)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              child: Text(lang.t('в корзине {0}', ['${qty(data.cartQty(unit['id'] as String))} ${unit['label']}']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.limeDark)),
            ),
          if (facts.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
              child: _grid([
                for (final f in facts)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(f.$1, style: const TextStyle(color: C.muted, fontSize: 14)),
                      Text(f.$2, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    ]),
                  ),
              ]),
            ),
          if (desc.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 20, 16, 0), child: Text(desc, style: const TextStyle(height: 1.45, fontSize: 14, color: Color(0xFF374151)))),
        ]),
        if (bar != null) Positioned(left: 12, right: 12, bottom: 10 + MediaQuery.paddingOf(context).bottom, child: bar),
      ]),
    );
  }

  /// Сетка в две колонки с карточками одинаковой высоты в строке.
  Widget _grid(List<Widget> items) => Column(children: [
        for (var i = 0; i < items.length; i += 2)
          Padding(
            padding: EdgeInsets.only(top: i == 0 ? 0 : 10),
            child: IntrinsicHeight(
              child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Expanded(child: items[i]),
                const SizedBox(width: 10),
                Expanded(child: i + 1 < items.length ? items[i + 1] : const SizedBox()),
              ]),
            ),
          ),
      ]);

  Widget _round(IconData i, Color bg, Color fg, VoidCallback f) => Material(
        color: bg,
        shape: const CircleBorder(),
        child: InkWell(customBorder: const CircleBorder(), onTap: f, child: SizedBox(width: 48, height: 48, child: Icon(i, color: fg, size: 22))),
      );
}
