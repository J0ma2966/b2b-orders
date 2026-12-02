import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/format.dart';
import 'accept_screen.dart';
import 'courier_data.dart';
import 'deliveries_screen.dart';
import 'problem_sheet.dart';
import 'ui.dart';

/// Одна доставка: куда ехать, кому звонить, что везти, сколько получить. Работает без связи.
class DeliveryScreen extends StatelessWidget {
  const DeliveryScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    final v = data.find(id);
    if (v == null) {
      return CourierPage(
        child: Column(children: [
          KHeader(l.t('Доставка')),
          const Spacer(),
          const Icon(Icons.task_alt_rounded, size: 56, color: K.green),
          const SizedBox(height: 12),
          Text(l.t('Доставка завершена'), style: const TextStyle(fontFamily: display, fontSize: 18, fontWeight: FontWeight.w600, color: K.ink)),
          const SizedBox(height: 6),
          Text(l.t('Она теперь в разделе «История»'), style: const TextStyle(color: K.muted)),
          const Spacer(flex: 2),
        ]),
      );
    }
    final d = v.d;
    final acc = v.account;
    final balance = (acc?['balance'] as num?) ?? 0;
    final phone = '${d['contactPhone'] ?? v.shop['phone'] ?? ''}';
    final supplier = data.day?['supplier'] as Map?;
    final lat = (d['deliveryLat'] ?? v.shop['lat']) as num?;
    final lng = (d['deliveryLng'] ?? v.shop['lng']) as num?;
    final address = '${d['deliveryAddress'] ?? v.shop['address'] ?? ''}';

    return CourierPage(
      bottom: _Actions(v: v),
      child: Column(children: [
        KHeader(l.t('Доставка № {0}', [d['number']]), trailing: KStatus(v.status, statusText(l, v))),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(12, 4, 12, 16), children: [
            if (v.step == LocalStep.confirmed)
              _gap(WaitingNote(l.t('Приёмка сохранена на телефоне. Отправим, когда появится связь')))
            else if (v.waiting)
              _gap(WaitingNote(l.t('Ждёт отправки. Отправим, когда появится связь'))),
            if (v.error != null) _gap(RedNote(v.error!)),
            if (d['cancelRequestReason'] != null) _gap(RedNote(l.t('Магазин просит отменить заказ: {0}. Дождитесь решения поставщика.', [d['cancelRequestReason']]))),
            if (v.step == LocalStep.none && d['status'] == 'DELIVERY_PROBLEM') _gap(RedNote(l.t('Вы сообщили о проблеме. Ждём решения поставщика.'))),
            KCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${v.shop['name']}', style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 19, color: K.ink, height: 1.25)),
                const SizedBox(height: 8),
                _line(Icons.place_rounded, address),
                if ('${d['contactName'] ?? ''}'.isNotEmpty || phone.isNotEmpty) _line(Icons.person_rounded, ['${d['contactName'] ?? ''}', if (phone.isNotEmpty) formatPhone(phone)].where((s) => s.isNotEmpty).join(' · ')),
                if (d['deliveryDate'] != null) _line(Icons.event_rounded, '${l.t('Доставка')}: ${dayMonth('${d['deliveryDate']}', l.code)}'),
                if ('${d['comment'] ?? ''}'.isNotEmpty) _line(Icons.chat_bubble_outline_rounded, '${d['comment']}'),
                const SizedBox(height: 12),
                Row(children: [
                  RoundAction(Icons.call_rounded, l.t('Позвонить'), phone.isEmpty ? null : () => callPhone(phone)),
                  const SizedBox(width: 8),
                  RoundAction(Icons.navigation_rounded, l.t('На карте'), () => openMap(lat: lat, lng: lng, address: address)),
                  const SizedBox(width: 8),
                  RoundAction(Icons.support_agent_rounded, l.t('Поставщик'), supplier?['phone'] == null ? null : () => callPhone('${supplier!['phone']}')),
                ]),
              ]),
            ),
            const SizedBox(height: 10),
            KCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.t('К оплате'), style: const TextStyle(color: K.muted, fontSize: 13)),
                const SizedBox(height: 2),
                Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(money(v.total), style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 28, color: K.yellow, height: 1.1)),
                  Padding(padding: const EdgeInsets.only(left: 6, bottom: 3), child: Text(l.t('сум'), style: const TextStyle(color: K.yellow, fontWeight: FontWeight.w600))),
                  const Spacer(),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(color: K.surface2, borderRadius: BorderRadius.circular(99)),
                    child: Text(payText(l, d['paymentMethod']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: K.ink)),
                  ),
                ]),
                if (acc != null) ...[
                  const Divider(height: 24, color: K.line),
                  _kv(balance > 0 ? l.t('Прежний долг магазина') : (balance < 0 ? l.t('Переплата магазина') : l.t('Долгов нет')), balance == 0 ? '' : '${money(balance.abs())} ${l.t('сум')}',
                      color: balance > 0 ? K.redInk : K.green),
                  const SizedBox(height: 6),
                  _kv(
                    l.t('Оставить в долг'),
                    acc['creditAllowed'] != true || acc['overdue'] == true
                        ? l.t('нельзя')
                        : (acc['creditLimit'] == null ? l.t('можно') : l.t('можно, лимит {0}', [money(acc['creditLimit'] as num)])),
                    color: acc['creditAllowed'] != true || acc['overdue'] == true ? K.redInk : K.ink,
                  ),
                ],
              ]),
            ),
            const SizedBox(height: 10),
            KCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.t('Что везти'), style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 16, color: K.ink)),
                const SizedBox(height: 6),
                for (final i in v.items)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 7),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${i['name']}', style: const TextStyle(color: K.ink, fontSize: 15, height: 1.25)),
                          if (i['kind'] == 'BONUS') Text(l.t('Подарок, бесплатно'), style: const TextStyle(color: K.green, fontSize: 12)),
                          if (i['kind'] == 'FORCED') Text(l.t('добавил поставщик'), style: const TextStyle(color: K.muted, fontSize: 12)),
                        ]),
                      ),
                      const SizedBox(width: 10),
                      Text('${qty(i['qty'] as num)} ${i['unitLabel']}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: K.ink)),
                    ]),
                  ),
              ]),
            ),
          ]),
        ),
      ]),
    );
  }

  Widget _gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 10), child: w);

  Widget _line(IconData i, String t) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 1), child: Icon(i, size: 18, color: K.muted)),
          const SizedBox(width: 8),
          Expanded(child: Text(t, style: const TextStyle(color: K.ink, fontSize: 15, height: 1.3))),
        ]),
      );

  Widget _kv(String k, String v, {Color color = K.ink}) => Row(children: [
        Expanded(child: Text(k, style: const TextStyle(color: K.muted, fontSize: 14))),
        Text(v, style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 14)),
      ]);
}

class _Actions extends StatelessWidget {
  const _Actions({required this.v});
  final DeliveryView v;

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final data = context.read<CourierData>();
    final number = v.d['number'];
    final buttons = <Widget>[
      if (v.canStart)
        FilledButton.icon(
          onPressed: () async {
            final online = context.read<ConnectionMonitor>().online;
            final messenger = ScaffoldMessenger.of(context);
            await data.start(v.id, label: l.t('Выехал: заказ № {0}', [number]));
            if (!online) messenger.showSnackBar(SnackBar(content: Text(l.t('Нет связи. Отметка сохранена и уйдёт, когда появится связь'))));
          },
          icon: const Icon(Icons.local_shipping_rounded),
          label: Text(l.t('Выехал')),
        ),
      if (v.canConfirm)
        FilledButton.icon(
          onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AcceptScreen(id: v.id))),
          icon: const Icon(Icons.qr_code_scanner_rounded),
          label: Text(l.t('Приёмка')),
        ),
      if (v.canProblem || v.canNotDelivered)
        OutlinedButton.icon(
          onPressed: () => showProblemSheet(context, v),
          icon: const Icon(Icons.report_problem_outlined, size: 20),
          label: Text(v.canProblem ? l.t('Проблема или не доставлен') : l.t('Не доставлен')),
        ),
    ];
    if (buttons.isEmpty) return const SizedBox.shrink();
    return Theme(
      data: courierTheme(),
      child: Container(
        color: K.surface,
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              for (var i = 0; i < buttons.length; i++) ...[if (i > 0) const SizedBox(height: 8), buttons[i]],
            ]),
          ),
        ),
      ),
    );
  }
}
