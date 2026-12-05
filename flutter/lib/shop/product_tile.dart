import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../theme.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'product_screen.dart';
import 'shop_data.dart';

typedef J = Map<String, dynamic>;

/// Карточка товара в каталоге: фото, название и по строке на каждую единицу продажи со «− N +».
class ProductTile extends StatelessWidget {
  const ProductTile({super.key, required this.product, required this.supplierId});
  final J product;
  final String supplierId;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final lang = context.watch<Lang>();
    final units = ((product['units'] as List?) ?? []).cast<Map>().map((u) => u.cast<String, dynamic>()).toList();
    final photos = (product['photos'] as List?) ?? [];
    void open() => Navigator.of(context).push(MaterialPageRoute<void>(
          builder: (_) => ProductScreen(supplierId: supplierId, productId: product['id'] as String),
        ));
    final cat = data.catalogs[supplierId];
    final promo = cat == null ? null : promoOf(cat, product);
    final canOrder = (cat?.supplier['ordersDisabled'] ?? false) != true;
    return CardBox(
      padding: const EdgeInsets.all(10),
      radius: 24,
      onTap: open,
      child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        Stack(children: [
          photos.isEmpty
              ? Container(
                  width: 84,
                  height: 84,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: Initials.colorOf('${product['name']}'), borderRadius: BorderRadius.circular(16)),
                  child: Text(Initials.letters('${product['name']}'), style: const TextStyle(fontFamily: display, fontSize: 20, fontWeight: FontWeight.w700, color: Color(0xB3121714))),
                )
              : Photo(photos.first as String, size: 84, radius: 16, color: Colors.white),
          if (promo != null)
            Positioned(
              left: 4,
              bottom: 4,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(99)),
                child: Text(promo.$1 ?? '🎁', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: C.lime)),
              ),
            ),
        ]),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text('${product['name']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, height: 1.35)),
            const SizedBox(height: 4),
            for (final (i, u) in units.indexed) ...[
              if (i > 0) const SizedBox(height: 8),
              UnitRow(supplierId: supplierId, product: product, unit: u, lang: lang, data: data, canOrder: canOrder),
            ],
          ]),
        ),
      ]),
    );
  }
}

/// «коробка по 12 шт.» — сколько базовых единиц в упаковке, как на сайте.
String unitTitle(J product, J unit, Lang lang) {
  final baseId = unit['baseUnitId'];
  final baseQty = unit['baseQty'] as num?;
  if (baseId == null || baseQty == null) return '${unit['label']}';
  final base = ((product['units'] as List?) ?? []).cast<Map>().where((b) => b['id'] == baseId).firstOrNull;
  if (base == null) return '${unit['label']}';
  return lang.t('{0} по {1} {2}', ['${unit['label']}', qty(baseQty), '${base['label']}']);
}

class UnitRow extends StatelessWidget {
  const UnitRow({super.key, required this.supplierId, required this.product, required this.unit, required this.lang, required this.data, this.big = false, this.canOrder = true});
  final String supplierId;
  final J product, unit;
  final Lang lang;
  final ShopData data;
  final bool big, canOrder;

  @override
  Widget build(BuildContext context) {
    final id = unit['id'] as String;
    final available = (unit['available'] as num?) ?? 0;
    final min = (unit['minOrderQty'] as num?) ?? 0;
    final q = data.cartQty(id);
    return Row(children: [
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text.rich(
            TextSpan(children: [
              TextSpan(text: unitTitle(product, unit, lang)),
              if (available <= 0) TextSpan(text: ' · ${lang.t('нет в наличии')}'),
              if (min > 0 && available > 0) TextSpan(text: ' · ${lang.t('от {0}', [qty(min)])}', style: const TextStyle(fontWeight: FontWeight.w600, color: C.limeDark)),
            ]),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(color: available > 0 ? C.muted : const Color(0xFFDC2626), fontSize: 13),
          ),
          Text.rich(TextSpan(children: [
            TextSpan(text: money((unit['price'] as num?) ?? 0), style: TextStyle(fontFamily: display, fontSize: big ? 20 : 17, fontWeight: FontWeight.w700)),
            TextSpan(text: ' ${lang.t('сум')}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.muted)),
          ])),
        ]),
      ),
      if (canOrder && (available > 0 || q > 0))
        QtyStepper(
          value: q,
          min: min,
          step: unit['fraction'] == true ? 0.5 : 1,
          max: available,
          onChanged: (v) => data.setQty(supplierId, id, v, label: '${product['name']} — ${qty(v)} ${unit['label']}'),
        ),
    ]);
  }
}

/// Акция товара: (короткая надпись «10+1» или null для «Подарок»). null — акции нет.
(String?,)? promoOf(Catalog c, J product) {
  final ids = {for (final u in (product['units'] as List? ?? [])) (u as Map)['id']};
  for (final p in c.promotions) {
    if (!ids.contains(p['triggerUnitId'])) continue;
    final same = p['giftUnitId'] == p['triggerUnitId'];
    return (same ? '${qty((p['triggerQty'] as num?) ?? 0)}+${qty((p['giftQty'] as num?) ?? 0)}' : null,);
  }
  return null;
}

/// Карточка товара в ленте на главной (сетка в две колонки), как на сайте: фото 4:3, звёздочка,
/// название, поставщик и по строке на каждую единицу продажи с кнопкой «+».
class ProductGridCard extends StatelessWidget {
  const ProductGridCard({super.key, required this.product, required this.supplier});
  final J product, supplier;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final lang = context.watch<Lang>();
    final sid = supplier['id'] as String;
    final cat = data.catalogs[sid];
    final units = ((product['units'] as List?) ?? []).cast<Map>().map((u) => u.cast<String, dynamic>()).toList();
    final photos = (product['photos'] as List?) ?? [];
    final fav = cat?.favoriteIds.contains(product['id']) ?? false;
    final promo = cat == null ? null : promoOf(cat, product);
    final canOrder = supplier['ordersDisabled'] != true;
    void open() => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ProductScreen(supplierId: sid, productId: product['id'] as String)));
    return ClipRRect(
      borderRadius: BorderRadius.circular(24),
      child: Container(
        color: Colors.white,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Stack(children: [
            GestureDetector(
              onTap: open,
              child: AspectRatio(
                aspectRatio: 4 / 3,
                child: photos.isEmpty
                    ? Container(
                        color: const Color(0xFFF0F7E0),
                        alignment: Alignment.center,
                        child: Text('${product['name']}'.characters.take(1).toString(), style: const TextStyle(fontFamily: display, fontSize: 30, fontWeight: FontWeight.w600, color: Color(0x663D5A00))),
                      )
                    : LayoutBuilder(builder: (_, b) => Padding(padding: const EdgeInsets.all(8), child: Photo(photos.first as String, size: b.maxWidth - 16, radius: 0, color: Colors.white))),
              ),
            ),
            if (promo != null)
              Positioned(
                top: 8,
                left: 8,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(99)),
                  child: Text('🎁 ${promo.$1 != null ? lang.t('Акция {0}', [promo.$1]) : lang.t('Подарок')}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                ),
              ),
            Positioned(
              top: 8,
              right: 8,
              child: GestureDetector(
                onTap: () => data.toggleFavorite(sid, product['id'] as String),
                child: Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, border: Border.all(color: const Color(0x14000000))),
                  child: Icon(fav ? Icons.star_rounded : Icons.star_border_rounded, size: 20, color: fav ? const Color(0xFFF59E0B) : const Color(0xFF9CA3AF)),
                ),
              ),
            ),
          ]),
          GestureDetector(
            onTap: open,
            child: Container(
              constraints: const BoxConstraints(minHeight: 50),
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
              child: Text('${product['name']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, height: 1.43, fontWeight: FontWeight.w500)),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
            child: Text('${supplier['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted)),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
            child: Column(children: [
              for (final (i, u) in units.indexed) ...[
                if (i > 0) const SizedBox(height: 6),
                _GridUnit(supplierId: sid, product: product, unit: u, canOrder: canOrder),
              ],
            ]),
          ),
        ]),
      ),
    );
  }
}

class _GridUnit extends StatelessWidget {
  const _GridUnit({required this.supplierId, required this.product, required this.unit, required this.canOrder});
  final String supplierId;
  final J product, unit;
  final bool canOrder;
  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final lang = context.watch<Lang>();
    final id = unit['id'] as String;
    final avail = (unit['available'] as num?) ?? 0;
    final min = (unit['minOrderQty'] as num?) ?? 0;
    final q = data.cartQty(id);
    final info = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('${money((unit['price'] as num?) ?? 0)} ${lang.t('сум')}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, height: 1.25)),
      Text('${unit['label']} · ${avail > 0 ? qty(avail) : lang.t('нет в наличии')}',
          maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: avail > 0 ? C.muted : const Color(0xFFDC2626))),
      if (min > 0) Text(lang.t('от {0}', ['${qty(min)} ${unit['label']}']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.limeDark)),
    ]);
    if (!canOrder || (avail <= 0 && q <= 0)) return Align(alignment: Alignment.centerLeft, child: info);
    final stepper = QtyStepper(
      value: q,
      min: min,
      step: unit['fraction'] == true ? 0.5 : 1,
      max: avail,
      compact: true,
      onChanged: (v) => data.setQty(supplierId, id, v, label: '${product['name']} — ${qty(v)} ${unit['label']}'),
    );
    // В корзине счётчик «− N +» занимает всю ширину под ценой, как на сайте
    if (q > 0) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [info, const SizedBox(height: 6), Align(alignment: Alignment.centerRight, child: stepper)]);
    return Row(children: [Expanded(child: info), stepper]);
  }
}
