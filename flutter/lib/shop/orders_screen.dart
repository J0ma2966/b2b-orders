import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/outbox.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'order_screen.dart';
import 'shop_data.dart';
import 'shop_shell.dart';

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
    // Как на сайте: активные по этапу, затем свежие; крупно — заказ в пути, иначе первый
    const order = ['PLACED', 'ACCEPTED', 'ASSEMBLING', 'READY', 'ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'NEEDS_CONFIRMATION', 'DELIVERY_PROBLEM'];
    active.sort((a, b) {
      final d = order.indexOf('${a['status']}') - order.indexOf('${b['status']}');
      return d != 0 ? d : '${b['placedAt']}'.compareTo('${a['placedAt']}');
    });
    final hero = _history || active.isEmpty ? null : (active.where((o) => o['status'] == 'IN_TRANSIT').firstOrNull ?? active.first);
    final list = _history ? closed : active.where((o) => !identical(o, hero)).toList();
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
        if (hero != null) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 10), child: _HeroOrder(hero)),
        if (list.isEmpty && hero == null && (_history || pending.isEmpty))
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

/// Заказ в работе крупно, как на сайте: статус, дата доставки, ход доставки, «Позвонить» и «Открыть».
class _HeroOrder extends StatelessWidget {
  const _HeroOrder(this.o);
  final Map<String, dynamic> o;
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final data = context.watch<ShopData>();
    final st = '${o['status']}';
    final step = _stepOf(st);
    final trouble = const {'DELIVERY_PROBLEM', 'NOT_DELIVERED', 'NEEDS_CONFIRMATION'}.contains(st);
    final phone = data.suppliers.where((s) => s['id'] == o['supplierId']).firstOrNull?['phone'] as String?;
    void open() => openOrder(context, o['id'] as String);
    return ClipRRect(
      borderRadius: BorderRadius.circular(32),
      child: Container(
        color: C.night,
        child: Stack(children: [
          Positioned(top: -64, right: -64, child: Container(width: 192, height: 192, decoration: const BoxDecoration(shape: BoxShape.circle, color: Color(0x0DFFFFFF)))),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  child: GestureDetector(
                    onTap: open,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('№ ${o['number']} · ${o['supplierName']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white60, fontSize: 14)),
                      const SizedBox(height: 2),
                      Text('${l.t('{0} позиций', [o['itemsCount']])} · ${money(o['total'] as num)} ${l.t('сум')}',
                          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 16)),
                    ]),
                  ),
                ),
                const SizedBox(width: 12),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(color: trouble ? C.coral : C.lime, borderRadius: BorderRadius.circular(99)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(Icons.local_shipping_outlined, size: 16, color: trouble ? Colors.white : C.night),
                    const SizedBox(width: 6),
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 110),
                      child: Text('${o['statusText']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: trouble ? Colors.white : C.night)),
                    ),
                  ]),
                ),
              ]),
              const SizedBox(height: 16),
              Text(l.t(o['deliveryDate'] != null ? 'Дата доставки' : 'Оформлен'), style: const TextStyle(color: Colors.white60, fontSize: 14)),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(dayMonth('${o['deliveryDate'] ?? o['placedAt']}', l.code),
                    style: const TextStyle(fontFamily: display, fontSize: 38, height: 1.1, fontWeight: FontWeight.w700, letterSpacing: -0.5, color: C.lime)),
              ),
              const SizedBox(height: 20),
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                for (final (i, name) in [l.t('Оформлен'), l.t('Принят'), l.t('В пути'), l.t('Получен')].indexed) ...[
                  if (i > 0) const SizedBox(width: 6),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Container(height: 8, decoration: BoxDecoration(color: i <= step ? (trouble && i == step ? C.coral : C.lime) : const Color(0x26FFFFFF), borderRadius: BorderRadius.circular(9))),
                      const SizedBox(height: 8),
                      Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, fontWeight: i == step ? FontWeight.w700 : FontWeight.w400, color: i == step ? Colors.white : const Color(0x8CFFFFFF))),
                    ]),
                  ),
                ],
              ]),
              const SizedBox(height: 20),
              Row(children: [
                Expanded(
                  child: _heroBtn(Icons.phone_outlined, l.t('Позвонить'), filled: true, onTap: phone == null || phone.isEmpty ? null : () => launchUrl(Uri.parse('tel:$phone'))),
                ),
                const SizedBox(width: 10),
                Expanded(child: _heroBtn(Icons.description_outlined, l.t('Открыть'), filled: false, onTap: open)),
              ]),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _heroBtn(IconData icon, String label, {required bool filled, VoidCallback? onTap}) => Material(
        color: filled ? C.lime : Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: filled ? BorderSide.none : const BorderSide(color: Color(0x40FFFFFF))),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: SizedBox(
            height: 56,
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(icon, size: 20, color: filled ? C.night : Colors.white),
              const SizedBox(width: 8),
              Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: filled ? C.night : Colors.white))),
            ]),
          ),
        ),
      );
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
        ConstrainedBox(constraints: const BoxConstraints(maxWidth: 128), child: StatusChip('${o['status']}', '${o['statusText']}')),
      ]),
    );
  }
}
