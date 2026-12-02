import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/format.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'delivery_screen.dart';
import 'ui.dart';

String payText(Lang l, Object? m) => switch ('$m') { 'CARD' => l.t('Карта'), 'TRANSFER' => l.t('Перечисление'), _ => l.t('Наличные') };

/// Текст статуса с учётом того, что сделано на телефоне и ещё не отправлено.
String statusText(Lang l, DeliveryView v) => switch (v.step) {
      LocalStep.started => l.t('В пути'),
      LocalStep.problem => l.t('Проблема при доставке'),
      LocalStep.notDelivered => l.t('Не доставлен'),
      LocalStep.confirmed => l.t('Принят магазином'),
      LocalStep.none => v.d['status'] == 'ASSIGNED' ? l.t('Назначен') : '${v.d['statusText']}',
    };

void openDelivery(BuildContext context, String id) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DeliveryScreen(id: id)));

/// Доставки на день в порядке объезда. Всё читается из памяти телефона.
class DeliveriesTab extends StatelessWidget {
  const DeliveriesTab({super.key, this.embedded = false});

  /// Внутри раздела поставщика («Мои доставки»): свой заголовок и нет нижней панели доставщика.
  final bool embedded;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    final online = context.watch<ConnectionMonitor>().online;
    final todo = data.todo;
    final waiting = data.doneWaiting;
    final later = data.later.where((v) => !v.doneHere).toList();
    final repl = data.replacements;
    final supplier = data.day?['supplier'] as Map?;
    final routeUrl = data.day?['routeUrl'] as String?;

    return RefreshIndicator(
      color: K.page,
      backgroundColor: K.yellow,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: embedded ? 24 : courierNavGap(context)), children: [
        if (!embedded) KTitle(
          l.t('Мои доставки'),
          sub: supplier == null ? null : '${supplier['name']}',
          trailing: data.syncing
              ? const Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: K.yellow)))
              : IconButton(onPressed: data.sync, tooltip: l.t('Обновить'), icon: const Icon(Icons.refresh_rounded, color: K.ink)),
        ),
        if (data.notCourier)
          Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 10), child: RedNote(l.t('Этот раздел открыт только доставщику')))
        else if (data.day == null)
          _empty(
            online ? Icons.hourglass_empty_rounded : Icons.cloud_off_rounded,
            online ? l.t('Загружаем доставки…') : l.t('Нет связи'),
            online ? null : l.t('Доставки на сегодня ещё не загружены. Откройте приложение со связью — дальше они будут видны и без неё.'),
          )
        else ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            child: Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(color: K.yellow, borderRadius: BorderRadius.circular(26)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text('${todo.length}', style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 44, height: 1, color: K.page)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text(l.t('осталось доставить сегодня'), style: const TextStyle(color: K.page, fontWeight: FontWeight.w600, height: 1.2)),
                    ),
                  ),
                ]),
                const SizedBox(height: 14),
                Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(l.t('Наличные на руках'), style: const TextStyle(color: Color(0xAA1D232A), fontSize: 12, fontWeight: FontWeight.w600)),
                      Text('${money(data.onHand)} ${l.t('сум')}', style: const TextStyle(color: K.page, fontWeight: FontWeight.w800, fontSize: 18)),
                    ]),
                  ),
                  if (routeUrl != null)
                    FilledButton.icon(
                      style: FilledButton.styleFrom(backgroundColor: K.page, foregroundColor: K.yellow, minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 14)),
                      onPressed: () => launchUrl(Uri.parse(routeUrl), mode: LaunchMode.externalApplication),
                      icon: const Icon(Icons.route_rounded, size: 18),
                      label: Text(l.t('Маршрут'), style: const TextStyle(fontSize: 14)),
                    ),
                ]),
              ]),
            ),
          ),
          if (todo.isEmpty && waiting.isEmpty && later.isEmpty && repl.isEmpty)
            _empty(Icons.task_alt_rounded, l.t('На сегодня доставок нет'), l.t('Когда поставщик назначит вам заказ, он появится здесь.')),
          for (var i = 0; i < todo.length; i++)
            Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 10), child: DeliveryCard(v: todo[i], index: i + 1, current: i == 0)),
          if (repl.isNotEmpty) ...[
            _section(l.t('Замены товара')),
            for (final r in repl) Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 10), child: ReplacementCard(r: r)),
          ],
          if (waiting.isNotEmpty) ...[
            _section(l.t('Сделано, ждёт отправки')),
            for (final v in waiting) Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 10), child: DeliveryCard(v: v)),
          ],
          if (later.isNotEmpty) ...[
            _section(l.t('Предстоящие')),
            for (final v in later) Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 10), child: DeliveryCard(v: v)),
          ],
        ],
      ]),
    );
  }

  Widget _section(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 10),
        child: Text(t, style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 16, color: K.ink)),
      );

  Widget _empty(IconData icon, String title, String? text) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 40),
        child: Column(children: [
          Container(width: 72, height: 72, decoration: const BoxDecoration(color: K.surface2, shape: BoxShape.circle), child: Icon(icon, size: 34, color: K.yellow)),
          const SizedBox(height: 16),
          Text(title, textAlign: TextAlign.center, style: const TextStyle(fontFamily: display, fontSize: 17, fontWeight: FontWeight.w600, color: K.ink)),
          if (text != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(text, textAlign: TextAlign.center, style: const TextStyle(color: K.muted, height: 1.4))),
        ]),
      );
}

class DeliveryCard extends StatelessWidget {
  const DeliveryCard({super.key, required this.v, this.index, this.current = false});
  final DeliveryView v;
  final int? index;
  final bool current;

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final d = v.d;
    return KCard(
      onTap: () => openDelivery(context, v.id),
      border: current ? K.yellow : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (index != null) ...[
            Container(
              width: 34,
              height: 34,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: current ? K.yellow : K.surface2, shape: BoxShape.circle),
              child: Text('$index', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: current ? K.page : K.ink)),
            ),
            const SizedBox(width: 12),
          ],
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${v.shop['name']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: K.ink, height: 1.25)),
              const SizedBox(height: 3),
              Text('${d['deliveryAddress'] ?? v.shop['address'] ?? ''}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.muted, fontSize: 13, height: 1.3)),
            ]),
          ),
          const SizedBox(width: 8),
          KStatus(v.status, statusText(l, v)),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Text('№ ${d['number']}', style: const TextStyle(color: K.muted, fontSize: 13)),
          const Text('  ·  ', style: TextStyle(color: K.muted)),
          Text(l.t('Позиций: {0}', [v.items.length]), style: const TextStyle(color: K.muted, fontSize: 13)),
          const Spacer(),
          Text('${money(v.total)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: K.ink)),
        ]),
        if (v.waiting) Padding(padding: const EdgeInsets.only(top: 10), child: WaitingNote(l.t('Ждёт отправки. Отправим, когда появится связь'))),
        if (v.error != null) Padding(padding: const EdgeInsets.only(top: 10), child: RedNote(v.error!)),
      ]),
    );
  }
}

class ReplacementCard extends StatelessWidget {
  const ReplacementCard({super.key, required this.r});
  final J r;

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final shop = (r['shop'] as Map).cast<String, dynamic>();
    final waiting = r['waiting'] == true;
    return KCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Icon(Icons.swap_horiz_rounded, color: K.yellow),
          const SizedBox(width: 8),
          Expanded(child: Text('${shop['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: K.ink))),
          Text('№ ${r['number']}', style: const TextStyle(color: K.muted, fontSize: 13)),
        ]),
        const SizedBox(height: 6),
        Text('${r['productName']} · ${qty(r['qty'] as num)} ${r['unitLabel']}', style: const TextStyle(color: K.ink, fontSize: 14)),
        Text(l.t('Привезти новый товар и забрать старый'), style: const TextStyle(color: K.muted, fontSize: 13)),
        if (r['withOrderNumber'] != null) Text(l.t('Везти вместе с заказом № {0}', [r['withOrderNumber']]), style: const TextStyle(color: K.muted, fontSize: 13)),
        const SizedBox(height: 12),
        if (waiting)
          WaitingNote(l.t('Ждёт отправки. Отправим, когда появится связь'))
        else
          Row(children: [
            RoundAction(Icons.call_rounded, l.t('Позвонить'), shop['phone'] == null ? null : () => callPhone('${shop['phone']}')),
            const SizedBox(width: 8),
            RoundAction(Icons.navigation_rounded, l.t('На карте'), () => openMap(lat: shop['lat'] as num?, lng: shop['lng'] as num?, address: shop['address'] as String?)),
            const SizedBox(width: 8),
            Expanded(
              flex: 2,
              child: FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(60)),
                onPressed: () => context.read<CourierData>().completeReplacement(r['id'] as String, label: l.t('Замена № {0} выполнена', [r['number']])),
                child: Text(l.t('Заменил'), style: const TextStyle(fontSize: 15)),
              ),
            ),
          ]),
      ]),
    );
  }
}
