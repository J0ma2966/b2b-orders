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
    return CardBox(
      padding: const EdgeInsets.all(12),
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => ProductScreen(supplierId: supplierId, productId: product['id'] as String),
      )),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Photo(photos.isEmpty ? null : photos.first as String, size: 76),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${product['name']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15, height: 1.25)),
            for (final u in units) ...[
              const SizedBox(height: 8),
              UnitRow(supplierId: supplierId, product: product, unit: u, lang: lang, data: data),
            ],
          ]),
        ),
      ]),
    );
  }
}

class UnitRow extends StatelessWidget {
  const UnitRow({super.key, required this.supplierId, required this.product, required this.unit, required this.lang, required this.data, this.big = false});
  final String supplierId;
  final J product, unit;
  final Lang lang;
  final ShopData data;
  final bool big;

  @override
  Widget build(BuildContext context) {
    final id = unit['id'] as String;
    final available = (unit['available'] as num?) ?? 0;
    final min = (unit['minOrderQty'] as num?) ?? 0;
    final q = data.cartQty(id);
    return Row(children: [
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${unit['label']}', style: const TextStyle(color: C.muted, fontSize: 12)),
          Money((unit['price'] as num?) ?? 0, size: big ? 20 : 16),
          if (available <= 0)
            Text(lang.t('Нет в наличии'), style: const TextStyle(color: Color(0xFFB4381A), fontSize: 12))
          else if (min > 1)
            Text(lang.t('Минимум для заказа: {0}', [qty(min)]), style: const TextStyle(color: C.muted, fontSize: 12)),
        ]),
      ),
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
