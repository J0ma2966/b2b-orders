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

const _steps = ['PLACED', 'ACCEPTED', 'IN_TRANSIT', 'COMPLETED'];
int _stepOf(String s) => switch (s) {
      'PLACED' => 0,
      'ACCEPTED' || 'ASSEMBLING' || 'READY' || 'ASSIGNED' => 1,
      'IN_TRANSIT' || 'DELIVERY_PROBLEM' || 'NEEDS_CONFIRMATION' => 2,
      _ => 3,
    };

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
    final list = _history ? closed : active;
    final pending = data.pendingOrders;
    return RefreshIndicator(
      color: C.night,
      onRefresh: data.syncOrders,
      child: ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
        PageTitle(context.t('Заказы')),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
          child: Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
            child: Row(children: [
              _seg('${context.t('Активные')} · ${active.length + pending.length}', !_history, () => setState(() => _history = false)),
              _seg(context.t('История'), _history, () => setState(() => _history = true)),
            ]),
          ),
        ),
        if (!_history)
          for (final p in pending) Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 10), child: _PendingCard(p)),
        if (list.isEmpty && (_history || pending.isEmpty))
          EmptyState(
            icon: Icons.inventory_2_outlined,
            title: _history ? context.t('История пуста') : context.t('Активных заказов нет'),
            action: _history ? null : context.t('К поставщикам'),
            onAction: () => ShopShell.of(context).go(0),
          ),
        for (var i = 0; i < list.length; i++)
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            child: !_history && i == 0 ? _HeroOrder(list[i]) : _OrderCard(list[i]),
          ),
      ]),
    );
  }

  Widget _seg(String text, bool on, VoidCallback f) => Expanded(
        child: GestureDetector(
          onTap: f,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            height: 42,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: on ? C.night : Colors.transparent, borderRadius: BorderRadius.circular(12)),
            child: Text(text, style: TextStyle(fontWeight: FontWeight.w600, color: on ? Colors.white : C.muted)),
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

/// Ближайший активный заказ крупно, с ходом доставки (макет).
class _HeroOrder extends StatelessWidget {
  const _HeroOrder(this.o);
  final Map<String, dynamic> o;
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final step = _stepOf('${o['status']}');
    return Material(
      color: C.night,
      borderRadius: BorderRadius.circular(26),
      child: InkWell(
        borderRadius: BorderRadius.circular(26),
        onTap: () => openOrder(context, o['id'] as String),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('№ ${o['number']} · ${o['supplierName']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white70, fontSize: 13)),
                  const SizedBox(height: 2),
                  Text('${l.t('Позиций: {0}', [o['itemsCount']])} · ${money(o['total'] as num)} ${l.t('сум')}',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
                ]),
              ),
              StatusChip('${o['status']}', '${o['statusText']}'),
            ]),
            const SizedBox(height: 14),
            Text(l.t(o['deliveryDate'] != null ? 'Доставка' : 'Оформлен'), style: const TextStyle(color: Colors.white54, fontSize: 12)),
            Text(dayMonth('${o['deliveryDate'] ?? o['placedAt']}', l.code),
                style: const TextStyle(fontFamily: display, fontSize: 30, fontWeight: FontWeight.w600, color: C.lime)),
            const SizedBox(height: 12),
            Row(children: [
              for (var i = 0; i < _steps.length; i++)
                Expanded(
                  child: Container(
                    height: 4,
                    margin: EdgeInsets.only(right: i < _steps.length - 1 ? 4 : 0),
                    decoration: BoxDecoration(color: i <= step ? C.lime : Colors.white24, borderRadius: BorderRadius.circular(9)),
                  ),
                ),
            ]),
            const SizedBox(height: 6),
            Row(children: [
              for (final s in [l.t('Оформлен'), l.t('Принят'), l.t('В пути'), l.t('Получен')])
                Expanded(child: Text(s, style: const TextStyle(color: Colors.white54, fontSize: 11))),
            ]),
          ]),
        ),
      ),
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
      child: Row(children: [
        Initials('${o['supplierName']}', size: 44),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Flexible(child: Text('${o['supplierName']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700))),
              if (o['mark'] != null) ...[
                const SizedBox(width: 6),
                Container(width: 8, height: 8, decoration: const BoxDecoration(color: C.coral, shape: BoxShape.circle)),
              ],
            ]),
            Text('№ ${o['number']} · ${money(o['total'] as num)} ${l.t('сум')} · ${date('${o['placedAt']}')}', style: const TextStyle(color: C.muted, fontSize: 12)),
          ]),
        ),
        const SizedBox(width: 8),
        ConstrainedBox(constraints: const BoxConstraints(maxWidth: 120), child: StatusChip('${o['status']}', '${o['statusText']}')),
      ]),
    );
  }
}
