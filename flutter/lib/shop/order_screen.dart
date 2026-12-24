import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/connection.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/invoice_screen.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'shop_data.dart';
import 'cart_screen.dart';
import 'replacement_new_screen.dart';
import 'supplier_screen.dart';

/// Заказ целиком. Сохраняется на телефоне: без связи открывается вместе с QR для доставщика.
class OrderScreen extends StatefulWidget {
  const OrderScreen({super.key, required this.orderId});
  final String orderId;
  @override
  State<OrderScreen> createState() => _OrderScreenState();
}

class _OrderScreenState extends State<OrderScreen> {
  bool _qr = false;
  final _reason = TextEditingController();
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
    final status = '${o['status']}';
    final step = _stepOf[status];
    final received = const ['DELIVERED', 'COMPLETED', 'PARTIALLY_ACCEPTED'].contains(status);
    const pad = EdgeInsets.fromLTRB(16, 16, 16, 0);
    Widget alert(String text, {bool error = true}) => Padding(
          padding: pad,
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: error ? const Color(0xFFFEF2F2) : const Color(0xFFFFFBEB),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: error ? const Color(0xFFFECACA) : const Color(0xFFFDE68A)),
            ),
            child: Text(text, style: TextStyle(color: error ? const Color(0xFFB91C1C) : const Color(0xFF92400E), fontSize: 14, height: 1.4)),
          ),
        );
    Widget link(String text, VoidCallback f) => GestureDetector(
          onTap: f,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99), border: Border.all(color: const Color(0x1A000000))),
            child: Text(text, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
          ),
        );
    final details = <(String, Widget)>[
      (l.t('Оформлен'), Text(dateTime(o['placedAt'] as String?))),
      if (o['paymentMethod'] != null)
        (
          l.t('Оплата'),
          Text(switch (o['paymentMethod']) {
            'CARD' => l.t('Банковская карта'),
            'TRANSFER' => l.t('Безналичный расчёт'),
            _ => l.t('Наличные'),
          })
        ),
      if ('${o['deliveryAddress'] ?? ''}'.isNotEmpty) (l.t('Адрес'), Text('${o['deliveryAddress']}')),
      if ('${o['contactName'] ?? ''}'.isNotEmpty) (l.t('Контакт'), Text('${o['contactName']}, ${formatPhone('${o['contactPhone'] ?? ''}')}')),
      if (o['deliveryDate'] != null) (l.t('Желаемая дата'), Text(dateShort(o['deliveryDate'] as String, l.code))),
      if (courier != null)
        (
          l.t('Доставщик'),
          Text.rich(TextSpan(children: [
            TextSpan(text: '${courier['name']}, '),
            WidgetSpan(
              alignment: PlaceholderAlignment.baseline,
              baseline: TextBaseline.alphabetic,
              child: GestureDetector(
                onTap: () => launchUrl(Uri.parse('tel:${courier['phone']}')),
                child: Text(formatPhone('${courier['phone'] ?? ''}'), style: const TextStyle(color: C.limeDark, fontWeight: FontWeight.w600, fontSize: 15)),
              ),
            ),
          ]))
        ),
      if ('${o['comment'] ?? ''}'.isNotEmpty) (l.t('Комментарий'), Text('${o['comment']}')),
    ];

    return AppPage(
      child: RefreshIndicator(
        color: C.night,
        onRefresh: () => data.order(widget.orderId),
        child: ListView(padding: const EdgeInsets.only(bottom: 32), children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Material(
                color: Colors.white,
                shape: const CircleBorder(),
                child: InkWell(customBorder: const CircleBorder(), onTap: () => Navigator.pop(context), child: const SizedBox(width: 44, height: 44, child: Icon(LucideIcons.chevronLeft, size: 22, color: C.night))),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('Заказ №{0}', [o['number']]), style: const TextStyle(fontFamily: display, fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: -0.4, color: C.night)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    StatusChip(status, l.srv(o['statusText']), badge: true),
                    GestureDetector(
                      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierScreen(supplierId: '${o['supplierId']}'))),
                      child: Text('${o['supplierName']}', style: const TextStyle(color: C.limeDark, fontWeight: FontWeight.w600, fontSize: 15)),
                    ),
                  ]),
                ]),
              ),
            ]),
          ),
          if (loading) const Padding(padding: EdgeInsets.fromLTRB(16, 10, 16, 0), child: LinearProgressIndicator(minHeight: 2, color: C.limeDark, backgroundColor: Colors.black12)),
          if (pendingAction != null)
            Padding(
              padding: pad,
              child: CardBox(
                color: pendingAction.failed ? C.coralSoft : C.tileYellow,
                child: Text(pendingAction.failed ? '${pendingAction.label}: ${pendingAction.error}' : '${pendingAction.label} — ${l.t('ждёт отправки')}'),
              ),
            ),
          if (items.any((i) => i['kind'] == 'FORCED')) alert(l.t('Поставщик добавил в заказ товары по своей инициативе — они отмечены в списке.'), error: false),
          if (o['cancelReason'] != null) alert('${l.t('Причина отмены')}: ${o['cancelReason']}'),
          if (status == 'NEEDS_CONFIRMATION' && o['cancelRequestReason'] != null) alert(l.t('Вы попросили отменить заказ: {0}. Ждём решения поставщика.', ['${o['cancelRequestReason']}']), error: false),
          if (o['problemReason'] != null) alert(l.t('Заказ не доставлен: {0}', ['${o['problemNote'] ?? o['problemReason']}'])),
          if (step != null) Padding(padding: pad, child: CardBox(radius: 16, padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 18), child: _Tracker(step: step, trouble: status == 'DELIVERY_PROBLEM' || status == 'NEEDS_CONFIRMATION'))),
          if (qr != null)
            Padding(
              padding: pad,
              child: Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.lime, width: 2)),
                child: !_qr
                    ? SizedBox(width: double.infinity, child: FilledButton(style: limeButton(), onPressed: () => setState(() => _qr = true), child: Text(l.t('Подтвердить получение'))))
                    : Column(children: [
                        Text(l.t('Проверьте товар и сумму, затем покажите QR доставщику.'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF4B5563), fontSize: 14)),
                        const SizedBox(height: 8),
                        QrImageView(data: qr, size: 256, backgroundColor: Colors.white),
                        const SizedBox(height: 4),
                        SelectableText(qr.replaceFirst('B2B-ORDER:', '').replaceFirstMapped(RegExp(r'^(.{5})'), (m) => '${m[1]} '), style: const TextStyle(fontFamily: 'monospace', fontSize: 18, letterSpacing: 3)),
                        Text(l.t('Работает и без интернета.'), style: const TextStyle(color: C.muted, fontSize: 12)),
                        TextButton(onPressed: () => setState(() => _qr = false), child: Text(l.t('Скрыть'), style: const TextStyle(color: Color(0xFF4B5563), decoration: TextDecoration.underline))),
                      ]),
              ),
            ),
          if (received)
            Padding(
              padding: pad,
              child: Wrap(spacing: 8, runSpacing: 8, children: [
                link('🧾 ${l.t('Чек')}', () => Navigator.push(context, MaterialPageRoute(builder: (_) => InvoiceScreen(orderId: widget.orderId, role: 'shop', receipt: true)))),
                link('📄 ${l.t('Накладная')}', () => Navigator.push(context, MaterialPageRoute(builder: (_) => InvoiceScreen(orderId: widget.orderId, role: 'shop')))),
                link('🔁 ${l.t('Заявка на замену')}', () async {
                  final ok = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => NewReplacementScreen(orderId: widget.orderId)));
                  if (ok == true) unawaited(data.order(widget.orderId));
                }),
              ]),
            ),
          if (o['closed'] == true && can['repeat'] == true)
            Padding(
              padding: pad,
              child: Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton(
                  onPressed: () async {
                    final nav = Navigator.of(context);
                    await data.repeatOrder(widget.orderId, label: l.t('Повторить заказ № {0}', [o['number']]));
                    nav.pushReplacement(MaterialPageRoute<void>(builder: (_) => SupplierCartScreen(supplierId: '${o['supplierId']}')));
                  },
                  child: Text(l.t('Повторить заказ')),
                ),
              ),
            ),
          Padding(
            padding: pad,
            child: CardBox(
              radius: 16,
              padding: EdgeInsets.zero,
              child: Column(children: [
                for (final i in items)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFF3F4F6)))),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${i['name']}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15)),
                          Text(
                            [
                              '${qty(i['qty'] as num)} ${i['unitLabel']} × ${money(i['price'] as num)} ${l.t('сум')}',
                              if (i['kind'] == 'BONUS') l.t('подарок'),
                              if (i['kind'] == 'FORCED') l.t('добавил поставщик'),
                              if (i['acceptedQty'] != null && i['acceptedQty'] != i['qty']) '${l.t('принято')} ${qty(i['acceptedQty'] as num)}',
                            ].join(' · '),
                            style: TextStyle(color: i['kind'] == 'FORCED' ? const Color(0xFFB4381A) : C.muted, fontSize: 13),
                          ),
                        ]),
                      ),
                      const SizedBox(width: 12),
                      Text('${money(i['lineTotal'] as num)} ${l.t('сум')}', style: const TextStyle(fontSize: 15)),
                    ]),
                  ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  child: Row(children: [
                    Text(l.t('Итого'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    const Spacer(),
                    Text('${money(o['total'] as num)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                  ]),
                ),
                if (receipt != null && receipt['orderDebt'] != null && (receipt['orderDebt'] as num) > 0)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
                    child: Row(children: [Text(l.t('В долг по заказу')), const Spacer(), Text('${money(receipt['orderDebt'] as num)} ${l.t('сум')}', style: const TextStyle(color: Color(0xFFB91C1C), fontWeight: FontWeight.w600))]),
                  ),
              ]),
            ),
          ),
          if (events.isNotEmpty)
            Padding(
              padding: pad,
              child: CardBox(
                radius: 16,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('История'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
                  const SizedBox(height: 12),
                  Container(
                    decoration: const BoxDecoration(border: Border(left: BorderSide(color: Color(0xFFE5E7EB), width: 2))),
                    padding: const EdgeInsets.only(left: 12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      for (final (n, e) in events.indexed)
                        Padding(
                          padding: EdgeInsets.only(top: n == 0 ? 0 : 12),
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(l.srv(e['text']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                            Text(['${dateTime(e['at'] as String?)} · ${l.srv(e['actor'])}', if ('${e['comment'] ?? ''}'.isNotEmpty) l.srv(e['comment'])].join('\n'), style: const TextStyle(color: C.muted, fontSize: 12)),
                          ]),
                        ),
                    ]),
                  ),
                ]),
              ),
            ),
          Padding(
            padding: pad,
            child: CardBox(
              radius: 16,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                for (final (n, d) in details.indexed)
                  Container(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    decoration: BoxDecoration(border: n == 0 ? null : const Border(top: BorderSide(color: Color(0xFFF3F4F6)))),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(d.$1, style: const TextStyle(color: C.muted, fontSize: 14)),
                      const SizedBox(height: 4),
                      DefaultTextStyle.merge(style: const TextStyle(fontSize: 15, color: C.ink), child: d.$2),
                    ]),
                  ),
              ]),
            ),
          ),
          if (o['supplierPhone'] != null)
            Padding(
              padding: pad,
              child: FilledButton.icon(
                style: limeButton(),
                onPressed: () => launchUrl(Uri.parse('tel:${o['supplierPhone']}')),
                icon: const Icon(LucideIcons.phone, size: 18),
                label: Text(l.t('Позвонить поставщику')),
              ),
            ),
          if (can['cancel'] == true || can['requestCancel'] == true)
            Padding(
              padding: pad,
              child: CardBox(
                radius: 16,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('Отмена заказа'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
                  const SizedBox(height: 10),
                  if (can['cancel'] != true)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Text(status == 'IN_TRANSIT' ? l.t('Заказ уже в пути: отмена возможна только с согласия поставщика.') : l.t('Отмена возможна только с согласия поставщика.'), style: const TextStyle(color: Color(0xFF4B5563), fontSize: 14, height: 1.4)),
                    ),
                  Text(l.t('Причина'), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                  const SizedBox(height: 4),
                  TextField(controller: _reason, minLines: 1, maxLines: 3),
                  const SizedBox(height: 10),
                  OutlinedButton(
                    onPressed: () async {
                      final r = _reason.text.trim();
                      if (r.isEmpty) return;
                      await data.cancelOrder(widget.orderId, r, label: l.t('Отмена заказа № {0}', [o['number']]));
                      _reason.clear();
                    },
                    child: Text(can['cancel'] == true ? l.t('Отменить заказ') : l.t('Попросить отмену')),
                  ),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}

const _stepOf = {
  'PLACED': 0,
  'ACCEPTED': 1,
  'ASSEMBLING': 2,
  'READY': 2,
  'ASSIGNED': 2,
  'IN_TRANSIT': 3,
  'DELIVERY_PROBLEM': 3,
  'NEEDS_CONFIRMATION': 3,
  'DELIVERED': 4,
  'COMPLETED': 4,
  'PARTIALLY_ACCEPTED': 4,
};

/// Путь заказа из пяти шагов, как на сайте: кружки с галочками и линия между ними.
class _Tracker extends StatelessWidget {
  const _Tracker({required this.step, required this.trouble});
  final int step;
  final bool trouble;
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    const steps = ['Оформлен', 'Принят', 'Собирается', 'В пути', 'Получен'];
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      for (var i = 0; i < steps.length; i++)
        Expanded(
          child: () {
            final done = i < step || (i == step && step == steps.length - 1);
            final now = i == step && !done;
            return Column(children: [
              SizedBox(
                height: 32,
                child: Stack(alignment: Alignment.center, children: [
                  Row(children: [
                    Expanded(child: Container(height: 4, color: i == 0 ? Colors.transparent : (i <= step ? C.lime : const Color(0xFFE5E7EB)))),
                    Expanded(child: Container(height: 4, color: i == steps.length - 1 ? Colors.transparent : (i < step ? C.lime : const Color(0xFFE5E7EB)))),
                  ]),
                  Container(
                    width: now ? 32 : 24,
                    height: now ? 32 : 24,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: done ? C.lime : now ? (trouble ? const Color(0xFFDC2626) : C.lime) : const Color(0xFFE5E7EB),
                      border: now ? Border.all(color: trouble ? const Color(0xFFFEE2E2) : const Color(0xFFE9F8C6), width: 4, strokeAlign: BorderSide.strokeAlignInside) : null,
                    ),
                    child: done
                        ? const Icon(LucideIcons.check, size: 14, color: C.night)
                        : Text('${i + 1}', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: now ? (trouble ? Colors.white : C.night) : C.muted)),
                  ),
                ]),
              ),
              const SizedBox(height: 4),
              Text(l.t(steps[i]), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: now ? C.night : C.muted, fontWeight: now ? FontWeight.w700 : FontWeight.w400)),
            ]);
          }(),
        ),
    ]);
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
