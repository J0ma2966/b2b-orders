import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/phone.dart';
import '../i18n.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'orders_tab.dart';
import 'shop_screen.dart';
import 'supplier_data.dart';
import 'ui.dart';

/// Заказ у поставщика: этапы, магазин и его деньги, товары, доставщик, решения.
/// Открывается из памяти телефона; решения без связи встают в очередь.
class SupplierOrderScreen extends StatefulWidget {
  const SupplierOrderScreen({super.key, required this.id});
  final String id;
  @override
  State<SupplierOrderScreen> createState() => _SupplierOrderScreenState();
}

class _SupplierOrderScreenState extends State<SupplierOrderScreen> {
  @override
  void initState() {
    super.initState();
    unawaited(context.read<SupplierData>().order(widget.id));
  }

  Future<String?> _reason(String title, {bool required = true}) {
    final l = context.read<Lang>();
    final c = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (ctx) => Theme(
        data: supplierTheme(),
        child: StatefulBuilder(
          builder: (ctx, set) => AlertDialog(
            title: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
            content: TextField(
              controller: c,
              autofocus: true,
              maxLines: 3,
              onChanged: (_) => set(() {}),
              decoration: InputDecoration(hintText: required ? l.t('Причина — её увидит магазин') : l.t('Комментарий (необязательно)'), fillColor: V.page),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l.t('Назад'))),
              TextButton(onPressed: required && c.text.trim().isEmpty ? null : () => Navigator.pop(ctx, c.text.trim()), child: Text(l.t('Готово'))),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _status(OrderView v, String action, {bool needReason = false, String? title}) async {
    final l = context.read<Lang>();
    final data = context.read<SupplierData>();
    String? reason;
    if (needReason) {
      reason = await _reason(title!);
      if (reason == null) return;
    }
    final n = v.o['number'];
    final label = switch (action) {
      'accept' => l.t('Принять заказ № {0}', [n]),
      'assemble' => l.t('Сборка: заказ № {0}', [n]),
      'ready' => l.t('Готов: заказ № {0}', [n]),
      'reject' => l.t('Отклонить заказ № {0}', [n]),
      _ => l.t('Отменить заказ № {0}', [n]),
    };
    await data.setStatus(v.id, action, reason: reason, label: label);
  }

  void _pickCourier(OrderView v, {bool makeReady = false}) {
    final l = context.read<Lang>();
    final data = context.read<SupplierData>();
    final suggested = data.orderDetails[v.id]?['suggestedCourierId'];
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (ctx) => Theme(
        data: supplierTheme(),
        child: SafeArea(
          child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), children: [
            Text(l.t('Кто везёт заказ'), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            if (data.couriers.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 16), child: Text(l.t('Доставщиков нет. Добавьте их в разделе «Команда» на сайте.'), style: const TextStyle(color: V.muted))),
            for (final c in data.couriers)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: VInitials(Initials.letters('${c['name']}')),
                title: Text(c['me'] == true ? '${c['name']} · ${l.t('это вы')}' : '${c['name']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                subtitle: Text(
                  [l.t('Заказов в работе: {0}', [c['activeOrders'] ?? 0]), if (c['id'] == suggested) l.t('возит в этот район')].join(' · '),
                  style: const TextStyle(color: V.muted, fontSize: 12.5),
                ),
                trailing: c['id'] == v.courier?['id'] ? const Icon(Icons.check_circle_rounded, color: V.violet) : null,
                onTap: () {
                  Navigator.pop(ctx);
                  data.assignCourier(v.id, c['id'] as String, makeReady: makeReady, label: l.t('Доставщик {0}: заказ № {1}', [c['name'], v.o['number']]));
                },
              ),
            if (v.courier != null && !makeReady)
              TextButton(
                style: TextButton.styleFrom(foregroundColor: V.red),
                onPressed: () {
                  Navigator.pop(ctx);
                  data.assignCourier(v.id, null, label: l.t('Снять доставщика: заказ № {0}', [v.o['number']]));
                },
                child: Text(l.t('Снять доставщика')),
              ),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final v = data.findOrder(widget.id);
    if (v == null) {
      return SupplierPage(child: Column(children: [VHeader(l.t('Заказ')), const Expanded(child: Center(child: CircularProgressIndicator(color: V.violet)))]));
    }
    final o = v.o;
    final full = data.orderDetails[widget.id];
    final items = ((full?['items'] as List?) ?? []).cast<Map>();
    final events = ((full?['events'] as List?) ?? []).cast<Map>();
    final pay = full?['payment'] as Map?;
    final receipt = full?['receipt'] as Map?;
    final note = v.closed ? null : debtNote(l, {...o, if (pay != null && o['shopDebt'] == null) 'shopDebt': {'balance': pay['balance'], 'overdueDays': pay['overdueDays']}, if (pay != null) 'overLimit': pay['overLimit']});
    final phone = '${full?['contactPhone'] ?? v.shop['phone'] ?? ''}';
    final n = o['number'];

    final actions = <Widget>[
      if (v.canAccept)
        Row(children: [
          Expanded(
            flex: 4,
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 6)),
              onPressed: () => _status(v, 'reject', needReason: true, title: l.t('Отклонить заказ')),
              child: Text(l.t('Отклонить'), maxLines: 1, softWrap: false),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(flex: 7, child: FilledButton.icon(onPressed: () => _status(v, 'accept'), icon: const Icon(Icons.check_rounded), label: Text(l.t('Принять заказ')))),
        ]),
      if (v.canReady)
        Row(children: [
          if (v.canAssemble && !v.skipAssembly) ...[
            Expanded(child: OutlinedButton(onPressed: () => _status(v, 'assemble'), child: Text(l.t('Начать сборку')))),
            const SizedBox(width: 8),
          ],
          Expanded(child: FilledButton(onPressed: () => _status(v, 'ready'), child: Text(l.t('Готов')))),
        ]),
      if (v.canReady) OutlinedButton.icon(onPressed: () => _pickCourier(v, makeReady: true), icon: const Icon(Icons.local_shipping_outlined, size: 18), label: Text(l.t('Готов и назначить доставщика'))),
      if (v.canAssign && v.courier == null) FilledButton.icon(onPressed: () => _pickCourier(v), icon: const Icon(Icons.local_shipping_outlined), label: Text(l.t('Назначить доставщика'))),
    ];

    return SupplierPage(
      bottom: BottomActions(children: actions),
      child: Column(children: [
        VHeader(l.t('Заказ № {0}', [n]), trailing: VStatus(v.status, orderStatusText(l, v))),
        Expanded(
          child: RefreshIndicator(
            color: V.violet,
            onRefresh: () => data.order(widget.id),
            child: ListView(padding: const EdgeInsets.fromLTRB(12, 4, 12, 20), children: [
              if (!v.closed || const {'COMPLETED', 'PARTIALLY_ACCEPTED'}.contains(v.status)) _gap(_Steps(status: v.status)),
              if (v.waiting) _gap(Note.waiting(l.t('Ждёт отправки. Отправим, когда появится связь'))),
              if (v.error != null) _gap(Note.error(v.error!)),
              if (v.canDecideCancel)
                _gap(_Decision(
                  color: V.red,
                  title: l.t('Магазин просит отменить заказ'),
                  text: '${full?['cancelRequestReason'] ?? ''}',
                  buttons: [
                    (l.t('Не отменять'), false, () => data.decideCancel(v.id, false, label: l.t('Не отменять заказ № {0}', [n]))),
                    (l.t('Отменить заказ'), true, () => data.decideCancel(v.id, true, label: l.t('Отменить заказ № {0}', [n]))),
                  ],
                )),
              if (v.canResolveProblem)
                _gap(_Decision(
                  color: V.red,
                  title: l.t('Проблема при доставке'),
                  text: [if (full?['problemReason'] != null) l.t(_problemRu['${full!['problemReason']}'] ?? '${full['problemReason']}'), if ('${full?['problemNote'] ?? ''}'.isNotEmpty) '${full!['problemNote']}'].join(': '),
                  buttons: [
                    (l.t('Везти дальше'), true, () => data.resolveProblem(v.id, 'continue', label: l.t('Везти дальше: заказ № {0}', [n]))),
                    (l.t('Вернуть в «Готов»'), false, () => data.resolveProblem(v.id, 'back_to_ready', label: l.t('Вернуть в «Готов»: заказ № {0}', [n]))),
                    (l.t('Отменить заказ'), false, () => data.resolveProblem(v.id, 'cancel', label: l.t('Отменить заказ № {0}', [n]))),
                  ],
                )),
              VCard(
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierShopScreen(id: v.shop['id'] as String))),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    VInitials(Initials.letters('${v.shop['name']}')),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${v.shop['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                        Text('${full?['deliveryAddress'] ?? v.shop['address'] ?? ''}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: V.muted, fontSize: 13)),
                      ]),
                    ),
                    if (phone.isNotEmpty)
                      IconButton.filledTonal(
                        style: IconButton.styleFrom(backgroundColor: V.violetSoft, foregroundColor: V.violet),
                        onPressed: () => launchUrl(Uri.parse('tel:$phone')),
                        tooltip: l.t('Позвонить'),
                        icon: const Icon(Icons.call_rounded, size: 20),
                      ),
                  ]),
                  if ('${full?['contactName'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${full!['contactName']} · ${formatPhone(phone)}', style: const TextStyle(color: V.muted, fontSize: 13))),
                  if ('${full?['comment'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('«${full!['comment']}»', style: const TextStyle(fontSize: 14, fontStyle: FontStyle.italic))),
                  if (o['deliveryDate'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${l.t('Доставка')}: ${dayMonth('${o['deliveryDate']}', l.code)}', style: const TextStyle(color: V.muted, fontSize: 13))),
                ]),
              ),
              if (note != null) Padding(padding: const EdgeInsets.only(top: 8), child: note),
              if (v.courier != null || v.canAssign)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: VCard(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                    child: Row(children: [
                      const Icon(Icons.local_shipping_outlined, color: V.violet),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(l.t('Доставщик'), style: const TextStyle(color: V.muted, fontSize: 12)),
                          Text(v.courier == null ? l.t('Не назначен') : '${v.courier!['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                        ]),
                      ),
                      if (v.canAssign) TextButton(onPressed: () => _pickCourier(v), child: Text(v.courier == null ? l.t('Назначить') : l.t('Сменить'))),
                    ]),
                  ),
                ),
              SectionLabel(l.t('Товары'), trailing: Text(l.t('Позиций: {0}', [o['itemsCount'] ?? items.length]), style: const TextStyle(color: V.muted, fontSize: 13))),
              VCard(
                child: Column(children: [
                  if (full == null)
                    Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(l.t('Товары заказа загрузятся, когда появится связь'), style: const TextStyle(color: V.muted)))
                  else
                    for (final i in items)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 7),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${i['name']}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14.5, height: 1.25)),
                              Text(
                                [
                                  i['kind'] == 'BONUS' ? '${qty(i['qty'] as num)} ${i['unitLabel']}' : '${qty(i['qty'] as num)} ${i['unitLabel']} × ${money(i['price'] as num)}',
                                  if (i['kind'] == 'BONUS') l.t('подарок'),
                                  if (i['kind'] == 'FORCED') l.t('добавил поставщик'),
                                  if (i['acceptedQty'] != null && i['acceptedQty'] != i['qty']) l.t('принято {0}', [qty(i['acceptedQty'] as num)]),
                                ].join(' · '),
                                style: const TextStyle(color: V.muted, fontSize: 12.5),
                              ),
                            ]),
                          ),
                          const SizedBox(width: 8),
                          Text(money((i['lineTotal'] as num?) ?? 0), style: const TextStyle(fontWeight: FontWeight.w700)),
                        ]),
                      ),
                  const Divider(height: 20, color: V.line),
                  Row(children: [
                    Expanded(child: Text(l.t('Итого'), style: const TextStyle(color: V.muted))),
                    Text('${money(v.total)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
                  ]),
                  if (receipt != null && receipt['receivedAmount'] != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Row(children: [
                        Expanded(child: Text(l.t('Получено'), style: const TextStyle(color: V.muted))),
                        Text('${money(receipt['receivedAmount'] as num)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w700, color: V.green)),
                      ]),
                    ),
                ]),
              ),
              if (events.isNotEmpty) ...[
                SectionLabel(l.t('История')),
                VCard(
                  child: Column(children: [
                    for (final e in events.reversed.take(12))
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Container(margin: const EdgeInsets.only(top: 6), width: 7, height: 7, decoration: const BoxDecoration(color: V.violet, shape: BoxShape.circle)),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${e['text']}', style: const TextStyle(fontSize: 14, height: 1.3)),
                              if ('${e['comment'] ?? ''}'.isNotEmpty) Text('${e['comment']}', style: const TextStyle(color: V.muted, fontSize: 13)),
                              Text([dateTime(e['at'] as String?), if (e['userName'] != null) '${e['userName']}'].join(' · '), style: const TextStyle(color: V.muted, fontSize: 12)),
                            ]),
                          ),
                        ]),
                      ),
                  ]),
                ),
              ],
              if (v.canCancel)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: TextButton(
                    style: TextButton.styleFrom(foregroundColor: V.red),
                    onPressed: () => _status(v, 'cancel', needReason: true, title: l.t('Отменить заказ')),
                    child: Text(l.t('Отменить заказ')),
                  ),
                ),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 10), child: w);
}

const _problemRu = {'CLOSED': 'Магазин закрыт / нет на месте', 'NO_MONEY': 'Нет денег', 'REFUSED': 'Отказ от заказа', 'ADDRESS': 'Не нашёл адрес', 'OTHER': 'Другое'};

/// Этапы заказа точками: Новый → Принят → Сборка → В пути → Получен.
class _Steps extends StatelessWidget {
  const _Steps({required this.status});
  final String status;
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final at = switch (status) {
      'PLACED' => 0,
      'ACCEPTED' => 1,
      'ASSEMBLING' || 'READY' => 2,
      'ASSIGNED' || 'IN_TRANSIT' || 'DELIVERY_PROBLEM' || 'NEEDS_CONFIRMATION' => 3,
      _ => 4,
    };
    final names = [l.t('Новый'), l.t('Принят'), l.t('Сборка'), l.t('В пути'), l.t('Получен')];
    return VCard(
      padding: const EdgeInsets.fromLTRB(8, 14, 8, 12),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (var i = 0; i < 5; i++)
          Expanded(
            child: Column(children: [
              Row(children: [
                Expanded(child: Container(height: 2, color: i == 0 ? Colors.transparent : (i <= at ? V.violet : V.line))),
                Container(
                  width: 26,
                  height: 26,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: i <= at ? V.violet : Colors.white, shape: BoxShape.circle, border: Border.all(color: i <= at ? V.violet : V.line, width: 1.5)),
                  child: i < at ? const Icon(Icons.check_rounded, size: 15, color: Colors.white) : Text('${i + 1}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: i <= at ? Colors.white : V.muted)),
                ),
                Expanded(child: Container(height: 2, color: i == 4 ? Colors.transparent : (i < at ? V.violet : V.line))),
              ]),
              const SizedBox(height: 6),
              Text(names[i], maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, fontWeight: i == at ? FontWeight.w700 : FontWeight.w500, color: i == at ? V.ink : V.muted)),
            ]),
          ),
      ]),
    );
  }
}

/// Карточка, где поставщик должен принять решение (запрос отмены, проблема доставки).
class _Decision extends StatelessWidget {
  const _Decision({required this.color, required this.title, required this.text, required this.buttons});
  final Color color;
  final String title, text;
  final List<(String, bool, VoidCallback)> buttons;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: V.redSoft, borderRadius: BorderRadius.circular(18)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(Icons.report_problem_outlined, color: color, size: 20),
            const SizedBox(width: 8),
            Expanded(child: Text(title, style: TextStyle(color: color, fontWeight: FontWeight.w800, fontSize: 15))),
          ]),
          if (text.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(text, style: const TextStyle(fontSize: 14, height: 1.3))),
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final b in buttons)
              b.$2
                  ? FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 16)), onPressed: b.$3, child: Text(b.$1, style: const TextStyle(fontSize: 14)))
                  : OutlinedButton(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 16)), onPressed: b.$3, child: Text(b.$1, style: const TextStyle(fontSize: 14))),
          ]),
        ]),
      );
}
