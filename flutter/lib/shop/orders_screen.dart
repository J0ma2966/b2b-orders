import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/outbox.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'order_screen.dart';
import 'shop_data.dart';
import 'shop_shell.dart';

/// Заказы: активные и история. Неотправленные заказы видны сверху с пометкой «ждёт отправки».
class OrdersTab extends StatefulWidget {
  const OrdersTab({super.key});
  @override
  State<OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends State<OrdersTab> {
  bool _history = false;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final active = data.orders.where((o) => o['closed'] != true).toList();
    final closed = data.orders.where((o) => o['closed'] == true).toList();
    // Как на сайте: активные по этапу, затем свежие; крупно — заказ в пути, иначе первый
    const order = ['PLACED', 'ACCEPTED', 'ASSEMBLING', 'READY', 'ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'NEEDS_CONFIRMATION', 'DELIVERY_PROBLEM'];
    active.sort((a, b) {
      final d = order.indexOf('${a['status']}') - order.indexOf('${b['status']}');
      return d != 0 ? d : '${b['placedAt']}'.compareTo('${a['placedAt']}');
    });
    // Все заказы — одинаковыми белыми карточками (просьба пользователя 2026-12-04)
    final list = _history ? closed : active;
    final pending = data.pendingOrders;
    return RefreshIndicator(
      color: C.night,
      onRefresh: data.syncOrders,
      child: ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
        PageTitle(context.t('Заказы')),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(22)),
            child: Row(children: [
              _seg('${context.t('Активные')} · ${active.length + pending.length}', !_history, () => setState(() => _history = false)),
              _seg(context.t('История'), _history, () => setState(() => _history = true)),
            ]),
          ),
        ),
        if (!_history)
          for (final p in pending) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 10), child: _PendingCard(p)),
        if (list.isEmpty && (_history || pending.isEmpty))
          EmptyState(
            icon: Icons.inventory_2_outlined,
            title: _history ? context.t('История пуста') : context.t('Активных заказов нет'),
            action: _history ? null : context.t('К поставщикам'),
            onAction: () => ShopShell.of(context).go(0),
          ),
        for (var i = 0; i < list.length; i++)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
            child: _OrderCard(list[i]),
          ),
      ]),
    );
  }

  Widget _seg(String text, bool on, VoidCallback f) => Expanded(
        child: GestureDetector(
          onTap: f,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            height: 48,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: on ? C.night : Colors.transparent, borderRadius: BorderRadius.circular(18)),
            child: Text(text, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: on ? C.lime : C.muted)),
          ),
        ),
      );
}

void openOrder(BuildContext context, String id) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OrderScreen(orderId: id)));

class _PendingCard extends StatelessWidget {
  const _PendingCard(this.item);
  final OutboxItem item;
  @override
  Widget build(BuildContext context) {
    final failed = item.failed;
    return CardBox(
      color: failed ? C.coralSoft : C.tileYellow,
      child: Row(children: [
        Icon(failed ? Icons.error_outline_rounded : Icons.schedule_send_rounded, color: C.night),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(item.label, style: const TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 2),
            Text(
              failed ? item.error! : context.t('Ждёт отправки. Отправим, когда появится связь'),
              style: TextStyle(fontSize: 13, color: failed ? const Color(0xFF7A2410) : C.night),
            ),
            if (failed)
              Row(children: [
                TextButton(onPressed: () => context.read<Outbox>().retry(item.id), child: Text(context.t('Ещё раз'))),
                TextButton(onPressed: () => context.read<Outbox>().remove(item.id), child: Text(context.t('Отменить'))),
              ]),
          ]),
        ),
      ]),
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard(this.o);
  final Map<String, dynamic> o;
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return CardBox(
      onTap: () => openOrder(context, o['id'] as String),
      padding: const EdgeInsets.all(14),
      radius: 24,
      child: Row(children: [
        Initials('${o['supplierName']}', size: 56),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Flexible(child: Text('${o['supplierName']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 17, height: 1.2))),
              if (o['mark'] != null) ...[
                const SizedBox(width: 6),
                Container(width: 8, height: 8, decoration: const BoxDecoration(color: C.coral, shape: BoxShape.circle)),
              ],
            ]),
            Text('№ ${o['number']} · ${money(o['total'] as num)} ${l.t('сум')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 14)),
          ]),
        ),
        const SizedBox(width: 8),
        ConstrainedBox(constraints: const BoxConstraints(maxWidth: 128), child: StatusChip('${o['status']}', l.srv(o['statusText']))),
      ]),
    );
  }
}
