import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'cart_screen.dart';
import 'product_tile.dart';
import 'shop_data.dart';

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
  String _filter = ''; // '' | fav | promo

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
    if (_filter == 'fav') products = products.where((p) => cat!.favoriteIds.contains(p['id'])).toList();
    if (_filter == 'promo') products = products.where((p) => promoOf(cat!, p) != null).toList();
    if (_category != null) products = products.where((p) => p['categoryId'] == _category).toList();
    if (_q.isNotEmpty) {
      final q = _q.toLowerCase();
      products = products.where((p) => '${p['name']} ${p['brand'] ?? ''} ${p['sku'] ?? ''}'.toLowerCase().contains(q)).toList();
    }
    final group = data.carts().where((g) => g.supplierId == widget.supplierId).firstOrNull;
    final min = s['minOrderTotal'] as num?;

    final lang = context.watch<Lang>();
    final dates = (s['deliveryDates'] as List?)?.cast<String>();
    final days = <int>{for (final d in dates ?? const <String>[]) DateTime.parse(d).weekday}.toList()..sort();
    const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    final account = ((data.debts?['accounts'] as List?) ?? []).cast<Map>().where((a) => a['supplierId'] == widget.supplierId).firstOrNull;
    final limit = account?['creditLimit'] as num?;
    final desc = '${s['description'] ?? ''}'.isNotEmpty ? '${s['description']}' : (cat?.categories ?? []).take(3).map((c) => '${c['name']}').join(' · ');
    Widget pill(String text, {bool dark = false}) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(color: dark ? C.night : Colors.white, borderRadius: BorderRadius.circular(99)),
          child: Text(text, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: dark ? Colors.white : C.night)),
        );
    Widget filter(String text, bool on, VoidCallback f) => GestureDetector(
          onTap: f,
          child: Container(
            margin: const EdgeInsets.only(right: 8),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: on ? C.night : null, borderRadius: BorderRadius.circular(99), border: on ? null : Border.all(color: const Color(0x1A000000))),
            child: Text(text, style: TextStyle(fontSize: 14, color: on ? Colors.white : const Color(0xFF4B5563))),
          ),
        );
    Widget category(String text, bool on, VoidCallback f) => GestureDetector(
          onTap: f,
          child: Container(
            margin: const EdgeInsets.only(right: 8),
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            decoration: BoxDecoration(color: on ? C.night : Colors.white, borderRadius: BorderRadius.circular(99)),
            child: Text(text, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: on ? C.lime : C.night)),
          ),
        );

    return AppPage(
      child: Stack(children: [
        CustomScrollView(slivers: [
          SliverToBoxAdapter(
            child: ClipRRect(
              borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
              child: Container(
                color: Initials.colorOf('${s['name']}'),
                child: Stack(children: [
                  Positioned(
                    top: -24,
                    right: -96,
                    child: Container(width: 288, height: 288, decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: const Color(0x0F000000), width: 52))),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        _round(LucideIcons.chevronLeft, Colors.white, C.night, () => Navigator.pop(context)),
                        const Spacer(),
                        if (s['phone'] != null) _round(LucideIcons.phone, C.night, C.lime, () => launchUrl(Uri.parse('tel:${s['phone']}'))),
                      ]),
                      const SizedBox(height: 20),
                      if (desc.isNotEmpty) Text(desc, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xCC121714))),
                      const SizedBox(height: 4),
                      Text('${s['name']}', style: const TextStyle(fontFamily: display, fontSize: 32, height: 1.05, fontWeight: FontWeight.w700, letterSpacing: -0.6, color: C.night)),
                      const SizedBox(height: 16),
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        pill(min == null || min == 0 ? lang.t('Без минимума') : lang.t('Мин. {0} сум', [money(min)]), dark: true),
                        pill(days.isEmpty || days.length == 7 ? lang.t('Каждый день') : days.map((d) => lang.t(names[d - 1])).join(', ')),
                        if (account?['creditAllowed'] == true) pill(limit != null && limit > 0 ? lang.t('В долг до {0} сум', [money(limit)]) : lang.t('Можно в долг')),
                      ]),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
          if (s['ordersDisabled'] == true)
            SliverToBoxAdapter(
              child: Container(
                margin: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: C.coralSoft, borderRadius: BorderRadius.circular(18)),
                child: Text(lang.t('Поставщик временно не принимает новые заказы.'), style: const TextStyle(color: Color(0xFF7F1D1D), fontWeight: FontWeight.w600)),
              ),
            ),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 20, 16, 12),
              child: TextField(
                onChanged: (v) => setState(() => _q = v.trim()),
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: lang.t('Поиск в каталоге поставщика'),
                  fillColor: Colors.white,
                  contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(99), borderSide: const BorderSide(color: Color(0x1F000000))),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(99), borderSide: const BorderSide(color: Color(0x1F000000))),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(99), borderSide: const BorderSide(color: C.night, width: 1.5)),
                ),
              ),
            ),
          ),
          SliverToBoxAdapter(
            child: SizedBox(
              height: 34,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
                filter(lang.t('Весь каталог'), _filter == '', () => setState(() => _filter = '')),
                filter('★ ${lang.t('Мои товары')}', _filter == 'fav', () => setState(() => _filter = 'fav')),
                filter('🎁 ${lang.t('С акцией')}', _filter == 'promo', () => setState(() => _filter = 'promo')),
              ]),
            ),
          ),
          if ((cat?.categories ?? []).isNotEmpty)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.only(top: 12),
                child: SizedBox(
                  height: 42,
                  child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
                    category(lang.t('Все'), _category == null, () => setState(() => _category = null)),
                    for (final c in cat!.categories) category('${c['name']}', _category == c['id'], () => setState(() => _category = c['id'] as String)),
                  ]),
                ),
              ),
            ),
          const SliverToBoxAdapter(child: SizedBox(height: 12)),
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
            SliverToBoxAdapter(
              child: EmptyState(
                icon: Icons.search_off_rounded,
                title: _filter == 'fav' ? context.t('Отметьте товары звёздочкой — они появятся здесь.') : _filter == 'promo' ? context.t('Сейчас акций нет') : context.t('Ничего не найдено'),
              ),
            )
          else
            SliverPadding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, group == null ? 24 : (min != null && min > 0 ? 170 : 120)),
              sliver: SliverList.separated(
                itemCount: products.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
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
              caption: context.t('{0} товаров в корзине', [group.lines.length]),
              total: group.total,
              action: context.t('В корзину'),
              min: min,
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierCartScreen(supplierId: widget.supplierId))),
            ),
          ),
      ]),
    );
  }

  Widget _round(IconData i, Color bg, Color fg, VoidCallback f) => Material(
        color: bg,
        shape: const CircleBorder(),
        child: InkWell(customBorder: const CircleBorder(), onTap: f, child: SizedBox(width: 48, height: 48, child: Icon(i, color: fg, size: 22))),
      );
}

/// Тёмная полоса внизу: сколько в корзине, сумма, путь до минимальной суммы и кнопка.
class CartBar extends StatelessWidget {
  const CartBar({super.key, required this.caption, required this.total, required this.action, required this.onTap, this.lime = false, this.min});
  final String caption, action;
  final num total;
  final VoidCallback onTap;
  final bool lime;
  final num? min;
  @override
  Widget build(BuildContext context) {
    final m = min ?? 0;
    final short = m - total;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: lime ? C.lime : C.night,
        borderRadius: BorderRadius.circular(28),
        boxShadow: const [BoxShadow(color: Color(0x55000000), blurRadius: 30, offset: Offset(0, 14), spreadRadius: -10)],
      ),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(caption, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: lime ? C.night : Colors.white60, fontSize: 14)),
              Text.rich(TextSpan(children: [
                TextSpan(text: money(total), style: TextStyle(fontFamily: display, fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -0.4, color: lime ? C.night : Colors.white)),
                TextSpan(text: ' ${context.t('сум')}', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: lime ? C.night : Colors.white54)),
              ])),
            ]),
          ),
          Material(
            color: lime ? C.night : C.lime,
            borderRadius: BorderRadius.circular(20),
            child: InkWell(
              borderRadius: BorderRadius.circular(20),
              onTap: onTap,
              child: Container(
                height: 56,
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text(action, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: lime ? Colors.white : C.night)),
                  const SizedBox(width: 8),
                  Icon(LucideIcons.arrowRight, size: 20, color: lime ? Colors.white : C.night),
                ]),
              ),
            ),
          ),
        ]),
        if (m > 0) ...[
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(value: (total / m).clamp(0, 1).toDouble(), minHeight: 8, backgroundColor: Colors.white24, color: short > 0 ? C.coral : C.lime),
          ),
          const SizedBox(height: 8),
          Text(short > 0 ? context.t('До минимальной суммы осталось {0} сум', [money(short)]) : context.t('Минимальная сумма набрана'), style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 14)),
        ],
      ]),
    );
  }
}
