import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../ui/format.dart';
import 'accept_screen.dart';
import 'package:url_launcher/url_launcher.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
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
          Text(l.t('Доставка завершена'), style: const TextStyle(fontFamily: kFont, fontSize: 18, fontWeight: FontWeight.w600, color: K.ink)),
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

    Widget link(String t, String url) => GestureDetector(
          onTap: () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
          child: Padding(padding: const EdgeInsets.only(right: 16), child: Text(t, style: const TextStyle(color: K.yellow, fontSize: 14))),
        );
    return CourierPage(
      child: Column(children: [
        const CourierHeader(),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 32), children: [
            Align(
              alignment: Alignment.centerLeft,
              child: GestureDetector(
                onTap: () => Navigator.of(context).pop(),
                child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text('← ${l.t('Все доставки')}', style: const TextStyle(color: K.muted, fontSize: 14))),
              ),
            ),
            const SizedBox(height: 6),
            Row(children: [
              Expanded(child: Text(l.t('Доставка №{0}', [d['number']]), style: const TextStyle(color: K.muted, fontSize: 14, fontWeight: FontWeight.w600))),
              KStatus(v.status, statusText(l, v)),
            ]),
            const SizedBox(height: 4),
            Text('${v.shop['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 24, color: K.ink, height: 1.25)),
            const SizedBox(height: 4),
            Text(address, style: const TextStyle(color: K.ink, fontSize: 18, height: 1.35)),
            if ('${d['contactName'] ?? ''}'.isNotEmpty || phone.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(['${d['contactName'] ?? ''}', if (phone.isNotEmpty) formatPhone(phone)].where((s) => s.isNotEmpty).join(', '), style: const TextStyle(color: K.muted, fontSize: 14)),
              ),
            const SizedBox(height: 12),
            if (v.step == LocalStep.confirmed)
              _gap(WaitingNote(l.t('Приёмка сохранена на телефоне. Отправим, когда появится связь')))
            else if (v.waiting)
              _gap(WaitingNote(l.t('Ждёт отправки. Отправим, когда появится связь'))),
            if (v.error != null) _gap(RedNote(v.error!)),
            if (d['cancelRequestReason'] != null) _gap(RedNote(l.t('Магазин просит отменить заказ: {0}. Дождитесь решения поставщика.', [d['cancelRequestReason']]))),
            if (v.step == LocalStep.none && d['status'] == 'DELIVERY_PROBLEM') _gap(RedNote(l.t('Вы сообщили о проблеме. Ждём решения поставщика.'))),
            if ('${d['comment'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 14), child: ShopComment('${d['comment']}')),
            Row(children: [
              RoundAction(LucideIcons.phone, l.t('Позвонить'), phone.isEmpty ? null : () => callPhone(phone)),
              const SizedBox(width: 8),
              RoundAction(LucideIcons.navigation, l.t('Маршрут'), () => openMap(lat: lat, lng: lng, address: address)),
            ]),
            if (lat != null && lng != null) ...[
              const SizedBox(height: 12),
              Row(children: [
                link('Google Maps', 'https://www.google.com/maps/dir/?api=1&destination=$lat,$lng'),
                link(l.t('Навигатор'), 'yandexnavi://build_route_on_map?lat_to=$lat&lon_to=$lng'),
                if (supplier?['phone'] != null)
                  GestureDetector(onTap: () => callPhone('${supplier!['phone']}'), child: Text(l.t('Позвонить поставщику'), style: const TextStyle(color: K.yellow, fontSize: 14))),
              ]),
              const SizedBox(height: 4),
              Text('${l.t('Координаты')}: ${lat.toStringAsFixed(6)}, ${lng.toStringAsFixed(6)}', style: const TextStyle(color: K.muted, fontSize: 14)),
            ],
            const SizedBox(height: 16),
            if (v.canStart)
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: FilledButton(
                  style: FilledButton.styleFrom(textStyle: const TextStyle(fontFamily: kFont, fontSize: 15, fontWeight: FontWeight.w600)),
                  onPressed: () async {
                    final online = context.read<ConnectionMonitor>().online;
                    final messenger = ScaffoldMessenger.of(context);
                    await data.start(v.id, label: l.t('Выехал: заказ № {0}', [d['number']]));
                    if (!online) messenger.showSnackBar(SnackBar(content: Text(l.t('Нет связи. Отметка сохранена и уйдёт, когда появится связь'))));
                  },
                  child: Text('🚚 ${l.t('Выехал к магазину')}'),
                ),
              ),
            if (v.canConfirm)
              AcceptForm(key: ValueKey('accept-${v.id}'), id: v.id)
            else
              KCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(l.t('Что везти'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: K.ink))),
                    Text('${money(v.total)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18, color: K.ink)),
                  ]),
                  const SizedBox(height: 4),
                  for (final (n, i) in v.items.indexed)
                    Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(border: n == 0 ? null : const Border(top: BorderSide(color: Color(0x66414C59)))),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${i['name']}', style: const TextStyle(color: K.ink, fontSize: 16, height: 1.25)),
                            if (i['kind'] == 'BONUS') Text(l.t('Подарок, бесплатно'), style: const TextStyle(color: K.green, fontSize: 12)),
                            if (i['kind'] == 'FORCED') Text(l.t('добавил поставщик'), style: const TextStyle(color: K.muted, fontSize: 12)),
                          ]),
                        ),
                        const SizedBox(width: 10),
                        Text.rich(TextSpan(children: [
                          TextSpan(text: qty(i['qty'] as num), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18, color: K.ink)),
                          TextSpan(text: ' ${i['unitLabel']}', style: const TextStyle(fontSize: 14, color: K.muted)),
                        ])),
                      ]),
                    ),
                ]),
              ),
            if (acc != null && !v.canConfirm && balance > 0)
              Padding(padding: const EdgeInsets.only(top: 12), child: Text('${l.t('Прежний долг магазина')}: ${money(balance)} ${l.t('сум')}', style: const TextStyle(color: K.muted, fontSize: 14))),
            if (v.canProblem || v.canNotDelivered)
              Padding(
                padding: const EdgeInsets.only(top: 14),
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(foregroundColor: K.red, side: const BorderSide(color: Color(0x80F0575D))),
                  onPressed: () => showProblemSheet(context, v),
                  child: Text(l.t('Проблема с доставкой')),
                ),
              ),
          ]),
        ),
      ]),
    );
  }

  Widget _gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 10), child: w);
}
