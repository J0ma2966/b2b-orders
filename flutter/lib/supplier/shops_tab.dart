import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/phone.dart';
import '../i18n.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'shop_screen.dart';
import 'supplier_data.dart';
import 'supplier_shell.dart';
import 'ui.dart';

/// Магазины и их долги: сначала просроченные, потом долг в срок, потом переплата.
class ShopsTab extends StatefulWidget {
  const ShopsTab({super.key});
  @override
  State<ShopsTab> createState() => _ShopsTabState();
}

class _ShopsTabState extends State<ShopsTab> {
  String _filter = 'all';
  final _q = TextEditingController();

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final sum = data.shopsSummary;
    num amt(String k) => ((sum[k] as Map?)?['amount'] as num?) ?? 0;
    int cnt(String k) => (((sum[k] as Map?)?['shops'] as num?) ?? 0).toInt();
    final q = _q.text.trim().toLowerCase();
    final list = data.shops.where((s) => (_filter == 'all' || s['tone'] == _filter) && (q.isEmpty || '${s['name']}'.toLowerCase().contains(q))).toList();
    return RefreshIndicator(
      color: V.violet,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
        VTitle(l.t('Магазины'), sub: l.t('Магазинов: {0} · общий долг {1} сум', [data.shops.length, money((sum['owed'] as num?) ?? 0)])),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            _tile(l, 'overdue', Icons.warning_amber_rounded, l.t('Просрочено'), amt('overdue'), cnt('overdue')),
            const SizedBox(width: 8),
            _tile(l, 'due', Icons.schedule_rounded, l.t('Долг в срок'), amt('due'), cnt('due')),
            const SizedBox(width: 8),
            _tile(l, 'prepay', Icons.account_balance_wallet_outlined, l.t('Переплата'), amt('prepay'), cnt('prepay')),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
          child: TextField(
            controller: _q,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(hintText: l.t('Название магазина'), prefixIcon: const Icon(Icons.search_rounded, color: V.muted), isDense: true),
          ),
        ),
        if (list.isEmpty) EmptyNote(Icons.storefront_outlined, data.shops.isEmpty ? l.t('Магазинов пока нет') : l.t('Ничего не найдено'), text: data.shops.isEmpty ? l.t('Магазин появится здесь после первого заказа.') : null),
        for (final s in list) Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: _row(context, data, l, s)),
      ]),
    );
  }

  Widget _tile(Lang l, String tone, IconData icon, String label, num amount, int shops) {
    final (fg, bg) = toneColors(tone);
    final on = _filter == tone;
    return Expanded(
      child: Semantics(
        button: true,
        selected: on,
        label: label,
        excludeSemantics: true,
        child: GestureDetector(
          onTap: () => setState(() => _filter = on ? 'all' : tone),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(14), border: Border.all(color: on ? fg : Colors.transparent, width: 1.5)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(icon, size: 14, color: fg),
                const SizedBox(width: 4),
                Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: fg, fontSize: 11.5, fontWeight: FontWeight.w700))),
              ]),
              const SizedBox(height: 10),
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(money(amount), style: TextStyle(color: fg, fontWeight: FontWeight.w800, fontSize: 16))),
              Text(l.t('{0} маг.', [shops]), style: TextStyle(color: fg.withValues(alpha: 0.75), fontSize: 11)),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _row(BuildContext context, SupplierData data, Lang l, J s) {
    final pending = data.pendingPayments(s['id'] as String);
    final balance = data.balance(s);
    final tone = pending > 0 ? toneOf(balance, overdue: s['tone'] == 'overdue') : '${s['tone']}';
    final (fg, bg) = toneColors(tone);
    final tag = pending > 0
        ? l.t('ждёт отправки')
        : switch (tone) {
            'overdue' => l.t('просрочено {0} дн.', [s['overdueDays'] ?? 0]),
            'due' => s['dueDate'] == null ? l.t('долг') : l.t('до {0}', [dayMonth(s['dueDate'] as String?, l.code)]),
            'prepay' => l.t('на счёту'),
            _ => '',
          };
    return VCard(
      stripe: tone == 'none' ? null : fg,
      padding: const EdgeInsets.fromLTRB(12, 12, 14, 12),
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierShopScreen(id: s['id'] as String))),
      child: Row(children: [
        VInitials(Initials.letters('${s['name']}'), fg: tone == 'none' ? V.violet : fg, bg: tone == 'none' ? V.violetSoft : bg),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${s['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
            Text('${l.t('Заказов: {0}', [s['completedOrders'] ?? 0])} · ${formatPhone('${s['phone'] ?? ''}')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: V.muted, fontSize: 12.5)),
          ]),
        ),
        const SizedBox(width: 8),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(balance < 0 ? '+${money(-balance)}' : money(balance), style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: tone == 'none' ? V.ink : fg)),
          if (tag.isNotEmpty)
            Container(
              margin: const EdgeInsets.only(top: 3),
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(color: pending > 0 ? V.amberSoft : bg, borderRadius: BorderRadius.circular(6)),
              child: Text(tag, style: TextStyle(color: pending > 0 ? V.amber : fg, fontSize: 11, fontWeight: FontWeight.w700)),
            ),
        ]),
      ]),
    );
  }
}
