import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'product_tile.dart';
import 'shop_data.dart';

/// Карточка товара: фото, цена за каждую единицу, характеристики, описание, «Мои товары».
class ProductScreen extends StatelessWidget {
  const ProductScreen({super.key, required this.supplierId, required this.productId});
  final String supplierId, productId;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final lang = context.watch<Lang>();
    final cat = data.catalogs[supplierId];
    final p = cat?.products[productId];
    if (p == null) return AppPage(child: EmptyState(icon: Icons.search_off_rounded, title: context.t('Товар снят с продажи')));
    final units = ((p['units'] as List?) ?? []).cast<Map>().map((u) => u.cast<String, dynamic>()).toList();
    final photos = ((p['photos'] as List?) ?? []).cast<String>();
    final fav = cat!.favoriteIds.contains(productId);
    final attrs = ((p['attributes'] as List?) ?? []).cast<Map>();
    final category = cat.categories.where((c) => c['id'] == p['categoryId']).firstOrNull;
    return AppPage(
      child: ListView(padding: const EdgeInsets.only(bottom: 32), children: [
        Container(
          margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
          height: 330,
          decoration: BoxDecoration(color: C.tileBlue, borderRadius: BorderRadius.circular(28)),
          child: Stack(children: [
            Positioned.fill(
              child: photos.isEmpty
                  ? const Icon(Icons.inventory_2_outlined, size: 90, color: Colors.black26)
                  : PageView(children: [
                      for (final ph in photos) Padding(padding: const EdgeInsets.fromLTRB(24, 64, 24, 56), child: Photo(ph, size: null, color: Colors.transparent)),
                    ]),
            ),
            Positioned(
              left: 12,
              top: 12,
              child: _round(Icons.arrow_back_rounded, Colors.white, C.night, () => Navigator.pop(context)),
            ),
            Positioned(
              right: 12,
              top: 12,
              child: _round(fav ? Icons.favorite_rounded : Icons.favorite_border_rounded, C.night, fav ? C.coral : Colors.white,
                  () => data.toggleFavorite(supplierId, productId)),
            ),
            Positioned(
              left: 12,
              bottom: 12,
              child: Container(
                padding: const EdgeInsets.fromLTRB(4, 4, 12, 4),
                decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(99)),
                child: Row(children: [
                  Initials('${cat.supplier['name']}', size: 26),
                  const SizedBox(width: 8),
                  Text('${cat.supplier['name']}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 13)),
                ]),
              ),
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
          child: Headline('${p['name']}', size: 23),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: CardBox(
            child: Column(children: [
              for (var i = 0; i < units.length; i++) ...[
                if (i > 0) const Divider(height: 20, color: C.line),
                UnitRow(supplierId: supplierId, product: p, unit: units[i], lang: lang, data: data, big: true),
              ],
            ]),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
          child: Wrap(spacing: 8, runSpacing: 8, children: [
            if (category != null) _Fact(context.t('Категория'), '${category['name']}'),
            if (p['brand'] != null) _Fact(context.t('Бренд'), '${p['brand']}'),
            if (p['sku'] != null) _Fact(context.t('Артикул'), '${p['sku']}'),
            for (final a in attrs) _Fact('${a['name']}', '${a['value']}'),
          ]),
        ),
        if (p['description'] != null && '${p['description']}'.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            child: Text('${p['description']}', style: const TextStyle(height: 1.45, fontSize: 15)),
          ),
      ]),
    );
  }

  Widget _round(IconData i, Color bg, Color fg, VoidCallback f) => Material(
        color: bg,
        shape: const CircleBorder(),
        child: InkWell(customBorder: const CircleBorder(), onTap: f, child: SizedBox(width: 44, height: 44, child: Icon(i, color: fg, size: 22))),
      );
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value);
  final String label, value;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: const TextStyle(color: C.muted, fontSize: 12)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ]),
      );
}
