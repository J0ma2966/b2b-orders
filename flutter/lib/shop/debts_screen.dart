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
import 'supplier_screen.dart';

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
    final overdue = accounts.where((a) => ((a['overdueAmount'] as num?) ?? 0) > 0).firstOrNull;
    final due = accounts.where((a) => a['dueDate'] != null && ((a['balance'] as num?) ?? 0) > 0).toList()..sort((x, y) => '${x['dueDate']}'.compareTo('${y['dueDate']}'));
    final nextDue = due.firstOrNull;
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
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(32)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.t('Общий долг'), style: const TextStyle(color: Colors.white70, fontSize: 14)),
                FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Money(total, size: 40, color: Colors.white, displayFont: true)),
                if (limitSum > 0) ...[
                  const SizedBox(height: 14),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(9),
                    child: LinearProgressIndicator(value: (total / limitSum).clamp(0, 1).toDouble(), minHeight: 8, color: C.lime, backgroundColor: const Color(0x26FFFFFF)),
                  ),
                  const SizedBox(height: 8),
                  Row(children: [
                    Text(l.t('Использовано {0}%', [(total * 100 / limitSum).round()]), style: const TextStyle(color: Colors.white70, fontSize: 14)),
                    const Spacer(),
                    Text('${l.t('Лимит')} ${money(limitSum)} ${l.t('сум')}', style: const TextStyle(color: Colors.white70, fontSize: 14)),
                  ]),
                ],
                if (overdue != null || nextDue != null) ...[
                  const SizedBox(height: 20),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: BoxDecoration(color: C.coral, borderRadius: BorderRadius.circular(16)),
                    child: Row(children: [
                      Icon(overdue != null ? Icons.warning_amber_rounded : Icons.calendar_today_outlined, size: 20, color: C.night),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          overdue != null
                              ? l.t('Просрочено у {0}: {1} дн.', [overdue['supplierName'], overdue['overdueDays']])
                              : l.t('Ближайшая оплата: {0}', [date(nextDue!['dueDate'] as String?)]),
                          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: C.night),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Text(money(((overdue?['overdueAmount'] ?? nextDue?['balance']) as num?) ?? 0).replaceAll(RegExp(r'\s'), ' '),
                          style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 16, color: C.night)),
                    ]),
                  ),
                ],
              ]),
            ),
          ),
          const SizedBox(height: 16),
          if (accounts.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: CardBox(
                radius: 28,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Column(children: [
                  for (final (i, a) in accounts.indexed) ...[
                    if (i > 0) const Divider(height: 1, thickness: 1, color: Color(0x0F000000)),
                    _account(context, l, data, a),
                  ],
                ]),
              ),
            ),
          if (entries.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 28, 16, 12), child: Headline(l.t('Операции'), size: 20)),
          if (entries.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: CardBox(
                radius: 28,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Column(children: [
                  for (final (i, (a, e)) in entries.take(60).indexed) ...[
                    if (i > 0) const Divider(height: 1, thickness: 1, color: Color(0x0F000000)),
                    _entry(context, l, a, e),
                  ],
                ]),
              ),
            ),
          if (accounts.isEmpty)
            EmptyState(icon: Icons.verified_rounded, title: l.t('Долгов нет'), action: l.t('К поставщикам'), onAction: () => ShopShell.of(context).go(0)),
        ],
      ]),
    );
  }

  Widget _account(BuildContext context, Lang l, ShopData data, Map a) {
    final balance = (a['balance'] as num?) ?? 0;
    final limit = a['creditLimit'] as num?;
    final over = (a['overdueAmount'] as num?) ?? 0;
    final usage = limit != null && limit > 0 ? (balance / limit).clamp(0, 1).toDouble() : 0.0;
    final hot = over > 0 || usage >= 0.8;
    final logo = data.suppliers.where((s) => s['id'] == a['supplierId']).firstOrNull?['logo'] as String?;
    return InkWell(
      onTap: a['supplierId'] == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierScreen(supplierId: a['supplierId'] as String))),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Row(children: [
          logo != null ? Photo(logo, size: 56, radius: 16, fit: BoxFit.cover) : Initials('${a['supplierName']}', size: 56),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Text('${a['supplierName']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, height: 1.35))),
                const SizedBox(width: 8),
                Text.rich(
                  TextSpan(children: [
                    TextSpan(
                        text: balance < 0 ? l.t('переплата {0}', [money(-balance)]) : money(balance),
                        style: TextStyle(fontWeight: FontWeight.w700, color: balance < 0 ? C.limeDark : C.ink)),
                    if (limit != null && balance >= 0) TextSpan(text: ' / ${money(limit)}', style: const TextStyle(color: C.muted)),
                  ]),
                  style: const TextStyle(fontSize: 14),
                ),
              ]),
              if (limit != null) ...[
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(9),
                  child: LinearProgressIndicator(value: usage, minHeight: 6, color: hot ? C.coral : C.night, backgroundColor: hot ? C.coralSoft : const Color(0x14000000)),
                ),
              ],
              const SizedBox(height: 6),
              Text(
                over > 0
                    ? l.t('просрочено {0} сум на {1} дн.', [money(over), a['overdueDays']])
                    : usage >= 0.8
                        ? l.t('Лимит почти исчерпан')
                        : a['dueDate'] != null && balance > 0
                            ? l.t('к оплате до {0}', [date(a['dueDate'] as String?)])
                            : a['creditAllowed'] == true
                                ? l.t(limit != null ? 'Работа в долг разрешена' : 'Работа в долг разрешена, без лимита')
                                : l.t('Работа в долг не разрешена'),
                style: TextStyle(fontSize: 14, fontWeight: hot ? FontWeight.w600 : FontWeight.w400, color: hot ? const Color(0xFF991B1B) : C.muted),
              ),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _entry(BuildContext context, Lang l, Map a, Map e) {
    final amount = (e['amount'] as num?) ?? 0;
    final charge = amount > 0;
    final after = (e['balanceAfter'] as num?) ?? 0;
    final method = switch (e['paymentMethod']) { 'CASH' => l.t('Наличные'), 'CARD' => l.t('Банковская карта'), 'TRANSFER' => l.t('Безналичный расчёт'), _ => null };
    return InkWell(
      onTap: e['orderId'] == null ? null : () => openOrder(context, e['orderId'] as String),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Row(children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(color: charge ? C.coralSoft : const Color(0xFFF0F7E0), shape: BoxShape.circle),
            child: Icon(charge ? Icons.north_east_rounded : Icons.south_west_rounded, size: 20, color: charge ? const Color(0xFF991B1B) : C.limeDark),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text.rich(
                TextSpan(children: [
                  TextSpan(text: _entryTitle(l, e)),
                  if (method != null) TextSpan(text: ' · $method', style: const TextStyle(fontWeight: FontWeight.w500, color: C.muted)),
                ]),
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, height: 1.35),
              ),
              Text(['${a['supplierName']}', dateShort(e['occurredAt'] as String?, l.code), if ('${e['comment'] ?? ''}'.isNotEmpty) l.srv(e['comment'])].join(' · '),
                  maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 14)),
            ]),
          ),
          const SizedBox(width: 8),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text('${charge ? '+' : '−'}${money(amount.abs()).replaceAll(RegExp(r'\s'), ' ')}',
                style: TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 16, color: charge ? const Color(0xFF991B1B) : C.limeDark)),
            Text(after > 0 ? '${l.t('долг')} ${money(after)} ${l.t('сум')}' : after < 0 ? l.t('переплата {0}', [money(-after)]) : l.t('нет'), style: const TextStyle(color: C.muted, fontSize: 12)),
          ]),
        ]),
      ),
    );
  }

  static String _entryTitle(Lang l, Map e) {
    final n = e['orderNumber'];
    return switch (e['type']) {
      'ORDER_CHARGE' => l.t('Заказ № {0}', [n]),
      'ORDER_PAYMENT' => l.t('Оплата заказа № {0}', [n]),
      'DEBT_PAYMENT' => l.t('Погашение'),
      _ => l.t('Корректировка'),
    };
  }
}
