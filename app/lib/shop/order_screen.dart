import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'shop_data.dart';
import 'shop_shell.dart';

/// Заказ целиком. Сохраняется на телефоне: без связи открывается вместе с QR для доставщика.
class OrderScreen extends StatefulWidget {
  const OrderScreen({super.key, required this.orderId});
  final String orderId;
  @override
  State<OrderScreen> createState() => _OrderScreenState();
}

class _OrderScreenState extends State<OrderScreen> {
  @override
  void initState() {
    super.initState();
    unawaited(context.read<ShopData>().order(widget.orderId));
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final l = context.watch<Lang>();
    final online = context.watch<ConnectionMonitor>().online;
    final o = data.orderDetails[widget.orderId];
    final loading = data.syncing.contains('order.${widget.orderId}');
    final pendingAction = data.outbox.items.where((i) => i.path.startsWith('/shop/orders/${widget.orderId}/')).firstOrNull;

    if (o == null) {
      return AppPage(
        child: Column(children: [
          _Top(title: ''),
          Expanded(
            child: loading
                ? const Center(child: CircularProgressIndicator(color: C.night))
                : EmptyState(
                    icon: Icons.cloud_off_rounded,
                    title: l.t('Заказ ещё не загружен'),
                    text: l.t('Откройте его один раз при связи — потом он будет доступен и без интернета.'),
                    action: online ? l.t('Загрузить') : null,
                    onAction: () => data.order(widget.orderId),
                  ),
          ),
        ]),
      );
    }

    final items = ((o['items'] as List?) ?? []).cast<Map>();
    final events = ((o['events'] as List?) ?? []).cast<Map>();
    final can = (o['can'] as Map?) ?? {};
    final receipt = o['receipt'] as Map?;
    final qr = o['qrPayload'] as String?;
    final courier = o['courier'] as Map?;

    return AppPage(
      child: RefreshIndicator(
        color: C.night,
        onRefresh: () => data.order(widget.orderId),
        child: ListView(padding: const EdgeInsets.only(bottom: 32), children: [
          _Top(title: '№ ${o['number']}'),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(26)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text('${o['supplierName']}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 16))),
                  StatusChip('${o['status']}', '${o['statusText']}'),
                ]),
                const SizedBox(height: 10),
                Money(o['total'] as num, size: 28, color: C.lime, displayFont: true),
                Text('${l.t('Позиций: {0}', [o['itemsCount']])} · ${l.t('Оформлен')} ${dateTime(o['placedAt'] as String?)}',
                    style: const TextStyle(color: Colors.white60, fontSize: 13)),
                if (o['deliveryDate'] != null)
                  Text('${l.t('Доставка')}: ${dayMonth(o['deliveryDate'] as String, l.code)}', style: const TextStyle(color: Colors.white60, fontSize: 13)),
                if (loading) ...[
                  const SizedBox(height: 10),
                  const LinearProgressIndicator(minHeight: 2, color: C.lime, backgroundColor: Colors.white12),
                ],
              ]),
            ),
          ),
          if (qr != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
              child: CardBox(
                child: Column(children: [
                  Headline(l.t('QR для доставщика'), size: 17),
                  const SizedBox(height: 4),
                  Text(l.t('Покажите этот код доставщику при получении. Работает и без интернета.'),
                      textAlign: TextAlign.center, style: const TextStyle(color: C.muted, fontSize: 13)),
                  const SizedBox(height: 12),
                  QrImageView(data: qr, size: 220, backgroundColor: Colors.white),
                  SelectableText(qr.replaceFirst('B2B-ORDER:', ''), style: const TextStyle(fontSize: 18, letterSpacing: 2, fontWeight: FontWeight.w700)),
                ]),
              ),
            ),
          if (pendingAction != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
              child: CardBox(
                color: pendingAction.failed ? C.coralSoft : C.tileYellow,
                child: Text(pendingAction.failed ? '${pendingAction.label}: ${pendingAction.error}' : '${pendingAction.label} — ${l.t('ждёт отправки')}'),
              ),
            ),
          if (o['cancelReason'] != null || o['cancelRequestReason'] != null || o['problemReason'] != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
              child: CardBox(
                color: C.coralSoft,
                child: Text(
                  [
                    if (o['cancelRequestReason'] != null && o['cancelledAt'] == null) '${l.t('Запрошена отмена')}: ${o['cancelRequestReason']}',
                    if (o['cancelReason'] != null) '${l.t('Причина отмены')}: ${o['cancelReason']}',
                    if (o['problemReason'] != null) '${l.t('Проблема при доставке')}: ${o['problemNote'] ?? o['problemReason']}',
                  ].join('\n'),
                  style: const TextStyle(color: Color(0xFF7A2410)),
                ),
              ),
            ),
          _Section(l.t('Товары')),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: CardBox(
              child: Column(children: [
                for (final i in items)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${i['name']}', style: const TextStyle(fontWeight: FontWeight.w500)),
                          Text(
                            [
                              '${qty(i['qty'] as num)} × ${money(i['price'] as num)} · ${i['unitLabel']}',
                              if (i['kind'] == 'BONUS') l.t('подарок'),
                              if (i['kind'] == 'FORCED') l.t('добавил поставщик'),
                              if (i['acceptedQty'] != null && i['acceptedQty'] != i['qty']) '${l.t('принято')} ${qty(i['acceptedQty'] as num)}',
                            ].join(' · '),
                            style: TextStyle(color: i['kind'] == 'FORCED' ? const Color(0xFFB4381A) : C.muted, fontSize: 12),
                          ),
                        ]),
                      ),
                      Text(money(i['lineTotal'] as num), style: const TextStyle(fontWeight: FontWeight.w600)),
                    ]),
                  ),
                const Divider(color: C.line),
                Row(children: [Text(l.t('Итого')), const Spacer(), Money(o['total'] as num, size: 17)]),
                if (receipt != null && receipt['orderDebt'] != null && (receipt['orderDebt'] as num) > 0)
                  Row(children: [Text(l.t('В долг по заказу')), const Spacer(), Money(receipt['orderDebt'] as num, size: 15, color: const Color(0xFFB4381A))]),
              ]),
            ),
          ),
          _Section(l.t('Доставка')),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: CardBox(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _Line(Icons.place_outlined, '${o['deliveryAddress'] ?? ''}'),
                _Line(Icons.person_outline_rounded, '${o['contactName'] ?? ''} · ${o['contactPhone'] ?? ''}'),
                _Line(Icons.payments_outlined, switch (o['paymentMethod']) {
                  'CARD' => l.t('Карта'),
                  'TRANSFER' => l.t('Перечисление'),
                  _ => l.t('Наличные'),
                }),
                if (courier != null) _Line(Icons.local_shipping_outlined, '${l.t('Доставщик')}: ${courier['name']}'),
                if (o['comment'] != null) _Line(Icons.chat_bubble_outline_rounded, '${o['comment']}'),
              ]),
            ),
          ),
          if (events.isNotEmpty) ...[
            _Section(l.t('История')),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: CardBox(
                child: Column(children: [
                  for (final e in events.reversed)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 5),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        const Padding(padding: EdgeInsets.only(top: 5), child: Icon(Icons.circle, size: 8, color: C.limeDark)),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${e['text']}', style: const TextStyle(fontSize: 14)),
                            Text('${dateTime(e['at'] as String?)} · ${e['actor']}', style: const TextStyle(color: C.muted, fontSize: 12)),
                          ]),
                        ),
                      ]),
                    ),
                ]),
              ),
            ),
          ],
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 16, 12, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                if (o['supplierPhone'] != null)
                  Expanded(
                    child: FilledButton.icon(
                      style: limeButton(),
                      onPressed: () => launchUrl(Uri.parse('tel:${o['supplierPhone']}')),
                      icon: const Icon(Icons.call_rounded, size: 20),
                      label: Text(l.t('Позвонить')),
                    ),
                  ),
                if (o['supplierPhone'] != null && can['repeat'] == true) const SizedBox(width: 8),
                if (can['repeat'] == true)
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final shell = ShopShell.of(context);
                        await data.repeatOrder(widget.orderId, label: l.t('Повторить заказ № {0}', [o['number']]));
                        shell.go(1);
                      },
                      icon: const Icon(Icons.replay_rounded, size: 20),
                      label: Text(l.t('Повторить')),
                    ),
                  ),
              ]),
              if (can['cancel'] == true || can['requestCancel'] == true) ...[
                const SizedBox(height: 8),
                TextButton(
                  style: TextButton.styleFrom(foregroundColor: const Color(0xFFB4381A)),
                  onPressed: () => _cancel(context, data, o, can['cancel'] == true),
                  child: Text(can['cancel'] == true ? l.t('Отменить заказ') : l.t('Попросить отмену')),
                ),
              ],
            ]),
          ),
        ]),
      ),
    );
  }

  Future<void> _cancel(BuildContext context, ShopData data, Map<String, dynamic> o, bool direct) async {
    final l = context.read<Lang>();
    final c = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(direct ? l.t('Отменить заказ') : l.t('Попросить отмену')),
        content: TextField(controller: c, autofocus: true, maxLines: 3, minLines: 1, decoration: InputDecoration(labelText: l.t('Причина отмены'))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l.t('Назад'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: Text(l.t('Отправить'))),
        ],
      ),
    );
    if (reason == null || reason.isEmpty) return;
    await data.cancelOrder(widget.orderId, reason, label: l.t('Отмена заказа № {0}', [o['number']]));
  }
}

class _Top extends StatelessWidget {
  const _Top({required this.title});
  final String title;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 4, 12, 4),
        child: Row(children: [
          IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded)),
          Headline(title, size: 20),
        ]),
      );
}

class _Section extends StatelessWidget {
  const _Section(this.t);
  final String t;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.fromLTRB(20, 18, 20, 8), child: Headline(t, size: 16));
}

class _Line extends StatelessWidget {
  const _Line(this.icon, this.text);
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 18, color: C.muted),
          const SizedBox(width: 10),
          Expanded(child: Text(text)),
        ]),
      );
}
