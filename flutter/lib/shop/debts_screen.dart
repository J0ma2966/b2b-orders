import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'orders_screen.dart';
import 'shop_data.dart';
import 'shop_shell.dart';

/// Задолженность: общий долг, счёт у каждого поставщика и операции. Только владелец магазина.
class DebtsTab extends StatelessWidget {
  const DebtsTab({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final l = context.watch<Lang>();
    final d = data.debts;
    final accounts = ((d?['accounts'] as List?) ?? []).cast<Map>();
    final entries = <(Map, Map)>[
      for (final a in accounts)
        for (final e in ((a['entries'] as List?) ?? []).cast<Map>()) (a, e),
    ]..sort((x, y) => '${y.$2['occurredAt']}'.compareTo('${x.$2['occurredAt']}'));
    final total = (d?['totalDebt'] as num?) ?? 0;
    num limitSum = 0;
    for (final a in accounts) {
      limitSum += (a['creditLimit'] as num?) ?? 0;
    }
    return RefreshIndicator(
      color: C.night,
      onRefresh: data.syncDebts,
      child: ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
        PageTitle(l.t('Задолженность')),
        if (data.debtsForbidden)
          EmptyState(icon: Icons.lock_outline_rounded, title: l.t('Долги видит только владелец магазина'))
        else if (d == null)
          EmptyState(icon: Icons.cloud_off_rounded, title: l.t('Данные ещё не загружены'), text: l.t('Нужна связь один раз.'))
        else ...[
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(26)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.t('Общий долг'), style: const TextStyle(color: Colors.white60, fontSize: 13)),
                Money(total, size: 34, color: Colors.white, displayFont: true),
                if (limitSum > 0) ...[
                  const SizedBox(height: 12),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(9),
                    child: LinearProgressIndicator(value: (total / limitSum).clamp(0, 1).toDouble(), minHeight: 6, color: C.lime, backgroundColor: Colors.white24),
                  ),
                  const SizedBox(height: 8),
                  Row(children: [
                    Text(l.t('Использовано {0}%', [(total * 100 / limitSum).round()]), style: const TextStyle(color: Colors.white60, fontSize: 12)),
                    const Spacer(),
                    Text('${l.t('Лимит')} ${money(limitSum)} ${l.t('сум')}', style: const TextStyle(color: Colors.white60, fontSize: 12)),
                  ]),
                ],
              ]),
            ),
          ),
          const SizedBox(height: 10),
          for (final a in accounts)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
              child: CardBox(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Initials('${a['supplierName']}', size: 40),
                    const SizedBox(width: 10),
                    Expanded(child: Text('${a['supplierName']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700))),
                    Text.rich(TextSpan(children: [
                      TextSpan(text: money(a['balance'] as num), style: const TextStyle(fontWeight: FontWeight.w700)),
                      if (a['creditLimit'] != null) TextSpan(text: ' / ${money(a['creditLimit'] as num)}', style: const TextStyle(color: C.muted)),
                    ])),
                  ]),
                  const SizedBox(height: 8),
                  Text(
                    (a['overdueAmount'] as num? ?? 0) > 0
                        ? l.t('Просрочено {0} сум, {1} дн.', [money(a['overdueAmount'] as num), a['overdueDays']])
                        : (a['balance'] as num) < 0
                            ? l.t('Переплата {0} сум', [money(-(a['balance'] as num))])
                            : a['creditAllowed'] == true
                                ? l.t('Работа в долг разрешена')
                                : l.t('Оплата при получении'),
                    style: TextStyle(color: (a['overdueAmount'] as num? ?? 0) > 0 ? const Color(0xFFB4381A) : C.muted, fontSize: 13),
                  ),
                ]),
              ),
            ),
          if (entries.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(20, 14, 20, 8), child: Headline(l.t('Операции'), size: 18)),
          for (final (a, e) in entries.take(60))
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
              child: CardBox(
                padding: const EdgeInsets.all(12),
                onTap: e['orderId'] == null ? null : () => openOrder(context, e['orderId'] as String),
                child: Row(children: [
                  Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(color: (e['amount'] as num) > 0 ? C.coralSoft : C.tileMint, shape: BoxShape.circle),
                    child: Icon((e['amount'] as num) > 0 ? Icons.north_east_rounded : Icons.south_west_rounded, size: 18),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(_entryTitle(l, e), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                      Text('${a['supplierName']} · ${date(e['occurredAt'] as String?)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 12)),
                    ]),
                  ),
                  Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text('${(e['amount'] as num) > 0 ? '+' : ''}${money(e['amount'] as num)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    Text('${l.t('долг')} ${money(e['balanceAfter'] as num)}', style: const TextStyle(color: C.muted, fontSize: 11)),
                  ]),
                ]),
              ),
            ),
          if (accounts.isEmpty)
            EmptyState(icon: Icons.verified_rounded, title: l.t('Долгов нет'), action: l.t('К поставщикам'), onAction: () => ShopShell.of(context).go(0)),
        ],
      ]),
    );
  }

  static String _entryTitle(Lang l, Map e) {
    final n = e['orderNumber'];
    return switch (e['type']) {
      'ORDER_CHARGE' => l.t('Заказ № {0}', [n]),
      'ORDER_PAYMENT' => l.t('Оплата заказа № {0}', [n]),
      'DEBT_PAYMENT' => l.t('Погашение долга'),
      _ => l.t('Корректировка'),
    };
  }
}
