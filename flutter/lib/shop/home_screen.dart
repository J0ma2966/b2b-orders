import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/session.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'search_screen.dart';
import 'shop_data.dart';
import 'shop_shell.dart';
import 'supplier_screen.dart';

/// Главная магазина: «Что сегодня закажем?», поиск, остаток по кредиту и поставщики.
class HomeTab extends StatelessWidget {
  const HomeTab({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final me = context.watch<Session>().me!;
    final shopName = '${me.activeShop?['name'] ?? ''}';
    final accounts = ((data.debts?['accounts'] as List?) ?? []).cast<Map>();
    num? creditLeft;
    for (final a in accounts) {
      final limit = a['creditLimit'] as num?;
      if (a['creditAllowed'] == true && limit != null) {
        final bal = (a['balance'] as num?) ?? 0;
        creditLeft = (creditLeft ?? 0) + (limit - (bal > 0 ? bal : 0)).clamp(0, double.infinity);
      }
    }
    return RefreshIndicator(
      color: C.night,
      onRefresh: data.syncAll,
      child: ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
        Container(
          margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
          decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(28)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Initials(shopName, size: 42, dark: true),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(shopName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 15)),
                  Text(me.fullName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white54, fontSize: 12)),
                ]),
              ),
              const LangSwitch(dark: true),
            ]),
            const SizedBox(height: 22),
            Text.rich(
              TextSpan(children: [
                TextSpan(text: '${context.t('Что сегодня')}\n'),
                TextSpan(text: context.t('закажем?'), style: const TextStyle(color: C.lime)),
              ]),
              style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 25, height: 1.15, color: Colors.white),
            ),
            const SizedBox(height: 16),
            GestureDetector(
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SearchScreen())),
              child: Container(
                height: 50,
                padding: const EdgeInsets.only(left: 16, right: 5),
                decoration: BoxDecoration(color: C.night2, borderRadius: BorderRadius.circular(16)),
                child: Row(children: [
                  Expanded(child: Text(context.t('Товар или поставщик'), style: const TextStyle(color: Colors.white38))),
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(12)),
                    child: const Icon(Icons.search_rounded, color: C.night),
                  ),
                ]),
              ),
            ),
            if (creditLeft != null) ...[
              const SizedBox(height: 12),
              GestureDetector(
                onTap: () => ShopShell.of(context).go(3),
                child: Container(
                  padding: const EdgeInsets.fromLTRB(16, 12, 10, 12),
                  decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(18)),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(context.t('Осталось по лимиту в долг'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500)),
                        const SizedBox(height: 2),
                        Money(creditLeft, size: 21, displayFont: true),
                      ]),
                    ),
                    Container(
                      width: 40,
                      height: 40,
                      decoration: const BoxDecoration(color: C.night, shape: BoxShape.circle),
                      child: const Icon(Icons.north_east_rounded, color: Colors.white, size: 20),
                    ),
                  ]),
                ),
              ),
            ],
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 22, 20, 10),
          child: Row(children: [
            Headline(context.t('Вам доставляют'), size: 18),
            const Spacer(),
            if (data.syncing.contains('suppliers'))
              const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: C.night)),
          ]),
        ),
        if (data.suppliers.isEmpty && data.loaded && !data.syncing.contains('suppliers'))
          EmptyState(
            icon: Icons.storefront_rounded,
            title: context.t('Поставщиков пока нет'),
            text: context.t('Когда поставщики начнут доставлять в ваш район, они появятся здесь.'),
          ),
        for (final s in data.suppliers)
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            child: SupplierCard(s, catalog: data.catalogs[s['id']]),
          ),
      ]),
    );
  }
}

class SupplierCard extends StatelessWidget {
  const SupplierCard(this.s, {super.key, this.catalog});
  final Map<String, dynamic> s;
  final Catalog? catalog;
  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Lang>();
    final min = s['minOrderTotal'] as num?;
    return CardBox(
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierScreen(supplierId: s['id'] as String))),
      child: Row(children: [
        s['logo'] != null ? Photo(s['logo'] as String, size: 50, radius: 15, fit: BoxFit.cover) : Initials('${s['name']}', size: 50),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${s['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            const SizedBox(height: 4),
            Text(
              [
                min == null || min == 0 ? lang.t('Без минимума') : lang.t('От {0} сум', [money(min)]),
                if (s['ordersDisabled'] == true) lang.t('Заказы приостановлены'),
                if (catalog != null) lang.t('Товаров: {0}', [catalog!.products.length]),
              ].join(' · '),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: s['ordersDisabled'] == true ? const Color(0xFFB4381A) : C.muted, fontSize: 13),
            ),
          ]),
        ),
        const Icon(Icons.chevron_right_rounded, color: C.muted),
      ]),
    );
  }
}
