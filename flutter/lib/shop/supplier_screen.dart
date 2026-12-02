import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/connection.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'product_tile.dart';
import 'shop_data.dart';
import 'shop_shell.dart';

/// Каталог поставщика: поиск, «Мои товары», категории. Работает без связи по сохранённому каталогу.
class SupplierScreen extends StatefulWidget {
  const SupplierScreen({super.key, required this.supplierId});
  final String supplierId;
  @override
  State<SupplierScreen> createState() => _SupplierScreenState();
}

class _SupplierScreenState extends State<SupplierScreen> {
  String _q = '';
  String? _category;
  bool _favorites = false;

  @override
  void initState() {
    super.initState();
    unawaited(context.read<ShopData>().syncCatalog(widget.supplierId));
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final online = context.watch<ConnectionMonitor>().online;
    final cat = data.catalogs[widget.supplierId];
    final s = cat?.supplier ?? data.suppliers.firstWhere((x) => x['id'] == widget.supplierId, orElse: () => {'name': ''});
    final loading = data.syncing.contains('catalog.${widget.supplierId}');
    var products = cat?.sorted() ?? [];
    if (_favorites) products = products.where((p) => cat!.favoriteIds.contains(p['id'])).toList();
    if (_category != null) products = products.where((p) => p['categoryId'] == _category).toList();
    if (_q.isNotEmpty) {
      final q = _q.toLowerCase();
      products = products.where((p) => '${p['name']} ${p['brand'] ?? ''} ${p['sku'] ?? ''}'.toLowerCase().contains(q)).toList();
    }
    final group = data.carts().where((g) => g.supplierId == widget.supplierId).firstOrNull;
    final min = s['minOrderTotal'] as num?;

    return AppPage(
      child: Stack(children: [
        CustomScrollView(slivers: [
          SliverToBoxAdapter(
            child: Container(
              margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 18),
              decoration: BoxDecoration(color: C.tileBlue, borderRadius: BorderRadius.circular(28)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  _round(Icons.arrow_back_rounded, Colors.white, C.night, () => Navigator.pop(context)),
                  const Spacer(),
                  if (s['phone'] != null) _round(Icons.call_rounded, C.night, Colors.white, () => launchUrl(Uri.parse('tel:${s['phone']}'))),
                ]),
                const SizedBox(height: 14),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (s['description'] != null && '${s['description']}'.isNotEmpty)
                      Text('${s['description']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)),
                    const SizedBox(height: 4),
                    Headline('${s['name']}', size: 24),
                    const SizedBox(height: 12),
                    Wrap(spacing: 6, runSpacing: 6, children: [
                      Chip2(min == null || min == 0 ? context.t('Без минимума') : context.t('От {0} сум', [money(min)]), color: C.night, fg: Colors.white),
                      if (s['deliveryDates'] == null) Chip2(context.t('Каждый день')),
                      if (s['ordersDisabled'] == true) Chip2(context.t('Заказы приостановлены'), color: C.coralSoft, fg: const Color(0xFF7A2410)),
                    ]),
                  ]),
                ),
              ]),
            ),
          ),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
              child: TextField(
                onChanged: (v) => setState(() => _q = v.trim()),
                decoration: InputDecoration(
                  hintText: context.t('Поиск в каталоге поставщика'),
                  prefixIcon: const Icon(Icons.search_rounded),
                  fillColor: Colors.white,
                  contentPadding: const EdgeInsets.symmetric(vertical: 12),
                ),
              ),
            ),
          ),
          SliverToBoxAdapter(
            child: SizedBox(
              height: 42,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
                Chip2(context.t('Все'), selected: !_favorites && _category == null, onTap: () => setState(() {
                      _favorites = false;
                      _category = null;
                    })),
                const SizedBox(width: 6),
                Chip2(context.t('Мои товары'), icon: Icons.star_rounded, selected: _favorites, onTap: () => setState(() => _favorites = !_favorites)),
                for (final c in cat?.categories ?? <Map<String, dynamic>>[]) ...[
                  const SizedBox(width: 6),
                  Chip2('${c['name']}', selected: _category == c['id'], onTap: () => setState(() => _category = _category == c['id'] ? null : c['id'] as String)),
                ],
              ]),
            ),
          ),
          if (cat == null)
            SliverToBoxAdapter(
              child: loading
                  ? const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator(color: C.night)))
                  : EmptyState(
                      icon: Icons.cloud_download_rounded,
                      title: context.t('Каталог ещё не загружен'),
                      text: context.t('Нужна связь один раз: после этого каталог открывается и без интернета.'),
                      action: online ? context.t('Загрузить') : null,
                      onAction: () => data.syncCatalog(widget.supplierId),
                    ),
            )
          else if (products.isEmpty)
            SliverToBoxAdapter(child: EmptyState(icon: Icons.search_off_rounded, title: context.t('Ничего не найдено')))
          else
            SliverPadding(
              padding: EdgeInsets.fromLTRB(12, 8, 12, group == null ? 24 : 110),
              sliver: SliverList.separated(
                itemCount: products.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (_, i) => ProductTile(product: products[i], supplierId: widget.supplierId),
              ),
            ),
        ]),
        if (group != null)
          Positioned(
            left: 12,
            right: 12,
            bottom: 12 + MediaQuery.paddingOf(context).bottom,
            child: CartBar(
              caption: context.t('В корзине: {0}', [group.lines.length]),
              total: group.total,
              action: context.t('В корзину'),
              onTap: () => ShopShell.of(context).go(1),
            ),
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

/// Тёмная полоса внизу: сколько в корзине и кнопка.
class CartBar extends StatelessWidget {
  const CartBar({super.key, required this.caption, required this.total, required this.action, required this.onTap, this.lime = false});
  final String caption, action;
  final num total;
  final VoidCallback onTap;
  final bool lime;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.fromLTRB(18, 10, 10, 10),
        decoration: BoxDecoration(
          color: lime ? C.lime : C.night,
          borderRadius: BorderRadius.circular(24),
          boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 18, offset: Offset(0, 6))],
        ),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(caption, style: TextStyle(color: lime ? C.night : Colors.white60, fontSize: 12)),
              Money(total, size: 21, color: lime ? C.night : Colors.white, displayFont: true),
            ]),
          ),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: lime ? C.night : C.lime,
              foregroundColor: lime ? Colors.white : C.night,
              minimumSize: const Size(0, 50),
              padding: const EdgeInsets.symmetric(horizontal: 18),
            ),
            onPressed: onTap,
            iconAlignment: IconAlignment.end,
            icon: const Icon(Icons.arrow_forward_rounded, size: 20),
            label: Text(action),
          ),
        ]),
      );
}
