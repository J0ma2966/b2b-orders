import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../ui/format.dart';
import 'order_screen.dart';
import 'supplier_data.dart';
import 'supplier_shell.dart';
import 'ui.dart';

const _statusRu = {
  'PLACED': 'Новый',
  'ACCEPTED': 'Принят',
  'ASSEMBLING': 'Собирается',
  'READY': 'Готов',
  'ASSIGNED': 'У доставщика',
  'IN_TRANSIT': 'В пути',
  'REJECTED': 'Отклонён',
  'CANCELLED_BY_SUPPLIER': 'Отменён',
  'CANCELLED_BY_SHOP': 'Отменён магазином',
  'COMPLETED': 'Завершён',
  'PARTIALLY_ACCEPTED': 'Частично принят',
  'NOT_DELIVERED': 'Не доставлен',
  'NEEDS_CONFIRMATION': 'Просят отменить',
  'DELIVERY_PROBLEM': 'Проблема',
};

/// Короткий статус для плашки (с учётом решений, которые ещё не отправлены).
String orderStatusText(Lang l, OrderView v) => _statusRu.containsKey(v.status) ? l.t(_statusRu[v.status]!) : '${v.o['statusText']}';

void openSupplierOrder(BuildContext context, String id) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierOrderScreen(id: id)));

/// Заказы поставщика по этапам. Список хранится на телефоне.
class OrdersTab extends StatefulWidget {
  const OrdersTab({super.key});
  @override
  State<OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends State<OrdersTab> {
  final _q = TextEditingController();

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final seg = SupplierShell.of(context).ordersSegment;
    return ValueListenableBuilder<int>(
      valueListenable: seg,
      builder: (context, index, _) {
        final fresh = data.byStatus(const {'PLACED'});
        final work = data.byStatus(const {'ACCEPTED', 'ASSEMBLING', 'NEEDS_CONFIRMATION', 'DELIVERY_PROBLEM'});
        final ready = data.byStatus(const {'READY', 'ASSIGNED', 'IN_TRANSIT'});
        final history = data.closed.map(data.view).toList();
        var list = [fresh, work, ready, history][index];
        final q = _q.text.trim().toLowerCase().replaceFirst('№', '');
        if (q.isNotEmpty) list = list.where((v) => '${v.o['number']}'.contains(q) || '${v.shop['name']}'.toLowerCase().contains(q)).toList();
        return RefreshIndicator(
          color: V.violet,
          onRefresh: data.sync,
          child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
            VTitle(l.t('Заказы')),
            Segments(
              index: index,
              onTap: (i) => seg.value = i,
              items: [(l.t('Новые'), fresh.length), (l.t('В работе'), work.length), (l.t('Готовы'), ready.length), (l.t('История'), 0)],
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
              child: TextField(
                controller: _q,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(hintText: l.t('Номер или магазин'), prefixIcon: const Icon(Icons.search_rounded, color: V.muted), isDense: true),
              ),
            ),
            if (list.isEmpty)
              EmptyNote(
                Icons.inbox_outlined,
                [l.t('Новых заказов нет'), l.t('В работе заказов нет'), l.t('Готовых заказов нет'), l.t('Завершённых заказов пока нет')][index],
              ),
            for (final v in list) Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: OrderCard(v: v)),
          ]),
        );
      },
    );
  }
}

/// Пометка о деньгах магазина под заказом: просрочка, долг, переплата.
Widget? debtNote(Lang l, J o) {
  final d = o['shopDebt'] as Map?;
  final over = (o['overLimit'] as num?) ?? 0;
  if (d == null) return null;
  final balance = (d['balance'] as num?) ?? 0;
  final overdueDays = (d['overdueDays'] as num?) ?? 0;
  if (overdueDays > 0) return Note.error(l.t('Долг просрочен {0} дн. · только с оплатой', [overdueDays]));
  if (over > 0) return Note.error(l.t('Выше кредита: получить при доставке {0} сум', [money(over)]));
  if (balance > 0) return Note(l.t('Долг магазина {0} сум', [money(balance)]), icon: Icons.schedule_rounded, fg: V.amber, bg: V.amberSoft);
  if (balance < 0) return Note.ok(l.t('На счёту {0} сум · спишется с заказа', [money(-balance)]));
  return null;
}

class OrderCard extends StatelessWidget {
  const OrderCard({super.key, required this.v});
  final OrderView v;

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final o = v.o;
    final d = o['shopDebt'] as Map?;
    final tone = d == null ? 'none' : toneOf((d['balance'] as num?) ?? 0, overdue: ((d['overdueDays'] as num?) ?? 0) > 0);
    final note = v.closed ? null : debtNote(l, o);
    return VCard(
      onTap: () => openSupplierOrder(context, v.id),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text('№ ${o['number']} · ${dateTime(o['placedAt'] as String?)}', style: const TextStyle(color: V.muted, fontSize: 12.5))),
          VStatus(v.status, orderStatusText(l, v)),
        ]),
        const SizedBox(height: 6),
        Row(children: [
          if (tone != 'none') ...[Container(width: 8, height: 8, decoration: BoxDecoration(color: toneColors(tone).$1, shape: BoxShape.circle)), const SizedBox(width: 8)],
          Expanded(child: Text('${v.shop['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: Text('${money(v.total)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17))),
          const Icon(Icons.inventory_2_outlined, size: 15, color: V.muted),
          const SizedBox(width: 4),
          Text(l.t('Позиций: {0}', [o['itemsCount'] ?? 0]), style: const TextStyle(color: V.muted, fontSize: 13)),
        ]),
        if (v.courier != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(children: [
              const Icon(Icons.local_shipping_outlined, size: 15, color: V.muted),
              const SizedBox(width: 6),
              Expanded(child: Text('${v.courier!['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: V.muted, fontSize: 13))),
            ]),
          ),
        if (v.waiting) Padding(padding: const EdgeInsets.only(top: 10), child: Note.waiting(l.t('Ждёт отправки. Отправим, когда появится связь'))),
        if (v.error != null) Padding(padding: const EdgeInsets.only(top: 10), child: Note.error(v.error!)),
        if (note != null && !v.waiting && v.error == null) Padding(padding: const EdgeInsets.only(top: 10), child: note),
      ]),
    );
  }
}
