import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../theme.dart';
import '../ui/common.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'home_screen.dart';
import 'product_tile.dart';
import 'shop_data.dart';

/// Поиск по всем сохранённым каталогам и поставщикам — работает без связи.
class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key});
  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  String _q = '';
  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final q = _q.toLowerCase();
    final suppliers = q.isEmpty ? <Map<String, dynamic>>[] : data.suppliers.where((s) => '${s['name']}'.toLowerCase().contains(q)).toList();
    final hits = <(String, Map<String, dynamic>)>[];
    if (q.length >= 2) {
      for (final e in data.catalogs.entries) {
        for (final p in e.value.sorted()) {
          if ('${p['name']} ${p['brand'] ?? ''} ${p['sku'] ?? ''}'.toLowerCase().contains(q)) hits.add((e.key, p));
        }
      }
    }
    return AppPage(
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 12, 8),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded)),
            Expanded(
              child: TextField(
                autofocus: true,
                onChanged: (v) => setState(() => _q = v.trim()),
                decoration: InputDecoration(hintText: context.t('Товар или поставщик'), fillColor: Colors.white, prefixIcon: const Icon(Icons.search_rounded)),
              ),
            ),
          ]),
        ),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(12, 4, 12, 24), children: [
            for (final s in suppliers) Padding(padding: const EdgeInsets.only(bottom: 8), child: SupplierCard(s, catalog: data.catalogs[s['id']])),
            for (final (sid, p) in hits.take(100)) Padding(padding: const EdgeInsets.only(bottom: 8), child: ProductTile(product: p, supplierId: sid)),
            if (q.length >= 2 && suppliers.isEmpty && hits.isEmpty)
              EmptyState(
                icon: Icons.search_off_rounded,
                title: context.t('Ничего не найдено'),
                text: context.t('Поиск идёт по каталогам, которые вы уже открывали.'),
              ),
            if (q.isEmpty)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Text(context.t('Поиск идёт по каталогам, которые вы уже открывали.'), textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
              ),
          ]),
        ),
      ]),
    );
  }
}
