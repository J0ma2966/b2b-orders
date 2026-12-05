import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/connection.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../ui/format.dart';
import 'cash_screen.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'delivery_screen.dart';
import 'ui.dart';

String payText(Lang l, Object? m) => switch ('$m') { 'CARD' => l.tc('Карта', 'pay'), 'TRANSFER' => l.t('Перечисление'), _ => l.t('Наличные') };

/// Текст статуса с учётом того, что сделано на телефоне и ещё не отправлено.
String statusText(Lang l, DeliveryView v) => switch (v.step) {
      LocalStep.started => l.t('В пути'),
      LocalStep.problem => l.t('Проблема при доставке'),
      LocalStep.notDelivered => l.t('Не доставлен'),
      LocalStep.confirmed => l.t('Принят магазином'),
      LocalStep.none => l.srv(v.d['statusText']),
    };

void openDelivery(BuildContext context, String id) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DeliveryScreen(id: id)));

/// Доставки на день в порядке объезда, как на сайте: касса, ближайшая доставка крупно, маршрут дня.
/// Всё читается из памяти телефона.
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
    final routeUrl = data.day?['routeUrl'] as String?;
    final cash = data.day?['cash'] as Map?;
    final handsOver = cash?['handsOver'] != false;
    final manual = data.day?['manualOrder'] == true;
    final current = todo.firstOrNull;
    final queue = todo.skip(1).toList();
    const pad = EdgeInsets.symmetric(horizontal: 16);

    Future<void> move(int i, int dir) async {
      final ids = [for (final v in todo) if (v.status == 'ASSIGNED') v.id];
      final id = queue[i].id;
      final from = ids.indexOf(id), to = from + dir;
      if (from < 0 || to < 0 || to >= ids.length) return;
      ids
        ..removeAt(from)
        ..insert(to, id);
      final messenger = ScaffoldMessenger.of(context);
      if (!await data.setRoute(ids)) messenger.showSnackBar(SnackBar(content: Text(l.t('Нет связи. Порядок можно поменять, когда она появится'))));
    }

    Widget arrow(IconData i, VoidCallback? f) => Material(
          color: K.surface2,
          borderRadius: BorderRadius.circular(10),
          child: InkWell(borderRadius: BorderRadius.circular(10), onTap: f, child: SizedBox(width: 36, height: 36, child: Icon(i, size: 16, color: f == null ? const Color(0xFF5A6572) : K.ink))),
        );

    return RefreshIndicator(
      color: K.page,
      backgroundColor: K.yellow,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: embedded ? 24 : courierNavGap(context)), children: [
        if (!embedded)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(l.t('Мои доставки'), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: K.ink)),
              const SizedBox(height: 4),
              Text(['${l.t('Сегодня')} · ${todo.length}', if (later.isNotEmpty) '${l.t('Предстоящие')} · ${later.length}'].join(' · '), style: const TextStyle(color: K.muted, fontSize: 14)),
            ]),
          ),
        if (data.notCourier)
          Padding(padding: pad, child: RedNote(l.t('Этот раздел открыт только доставщику')))
        else if (data.day == null)
          Padding(
            padding: pad,
            child: KEmpty(online ? l.t('Загружаем доставки…') : l.t('Доставки на сегодня ещё не загружены. Откройте приложение со связью — дальше они будут видны и без неё.')),
          )
        else ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Material(
              color: K.surface,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: K.line)),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CashScreen())),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  child: Row(children: [
                    Container(width: 32, height: 32, decoration: BoxDecoration(color: K.greenSoft, borderRadius: BorderRadius.circular(12)), child: const Icon(LucideIcons.banknote, size: 18, color: K.green)),
                    const SizedBox(width: 10),
                    Expanded(child: Text(handsOver ? l.t('Наличные на руках') : l.t('Наличными сегодня'), style: const TextStyle(color: K.muted, fontSize: 14))),
                    Text('${money(handsOver ? data.onHand : (cash?['today'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(color: K.ink, fontWeight: FontWeight.w700, fontSize: 16)),
                  ]),
                ),
              ),
            ),
          ),
          if (todo.isEmpty && waiting.isEmpty && later.isEmpty) Padding(padding: pad, child: KEmpty(l.t('Назначенных доставок пока нет'))),
          if (current != null) Padding(padding: pad, child: DeliveryHero(v: current)),
          if (queue.isNotEmpty) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 8),
              child: Row(children: [
                Expanded(child: Text(l.t('Маршрут дня'), style: const TextStyle(color: K.muted, fontSize: 14, fontWeight: FontWeight.w600))),
                if (manual)
                  GestureDetector(
                    onTap: () async {
                      final messenger = ScaffoldMessenger.of(context);
                      if (!await data.resetRoute()) messenger.showSnackBar(SnackBar(content: Text(l.t('Нет связи. Порядок можно поменять, когда она появится'))));
                    },
                    child: Text(l.t('Порядок по расстоянию'), style: const TextStyle(color: K.muted, fontSize: 12, decoration: TextDecoration.underline, decorationColor: K.muted)),
                  ),
              ]),
            ),
            if (routeUrl != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: Material(
                  color: K.surface2,
                  borderRadius: BorderRadius.circular(16),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () => launchUrl(Uri.parse(routeUrl), mode: LaunchMode.externalApplication),
                    child: SizedBox(
                      height: 48,
                      child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                        const Icon(LucideIcons.map, size: 18, color: K.ink),
                        const SizedBox(width: 8),
                        Flexible(child: Text(l.t('Открыть весь маршрут в Яндекс Картах'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.ink, fontSize: 14, fontWeight: FontWeight.w600))),
                      ]),
                    ),
                  ),
                ),
              ),
            for (final (i, v) in queue.indexed)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: Row(children: [
                  SizedBox(width: 20, child: Text('${i + 2}', textAlign: TextAlign.center, style: const TextStyle(color: K.muted, fontSize: 14, fontWeight: FontWeight.w700))),
                  const SizedBox(width: 8),
                  Expanded(child: DeliveryCard(v: v)),
                  const SizedBox(width: 8),
                  Column(children: [
                    arrow(LucideIcons.arrowUp, v.status != 'ASSIGNED' || (i == 0 ? current!.status != 'ASSIGNED' : queue[i - 1].status != 'ASSIGNED') ? null : () => move(i, -1)),
                    const SizedBox(height: 4),
                    arrow(LucideIcons.arrowDown, i == queue.length - 1 || v.status != 'ASSIGNED' ? null : () => move(i, 1)),
                  ]),
                ]),
              ),
          ],
          if (waiting.isNotEmpty) ...[
            _section(l.t('Сделано, ждёт отправки')),
            for (final v in waiting) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: DeliveryCard(v: v)),
          ],
          if (later.isNotEmpty) ...[
            _section(l.t('Предстоящие')),
            for (final v in later) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: DeliveryCard(v: v)),
          ],
        ],
      ]),
    );
  }

  Widget _section(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 24, 16, 8),
        child: Text(t, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14, color: K.muted)),
      );
}

/// Ближайшая доставка крупной карточкой с жёлтой рамкой: адрес, комментарий, сумма и три кнопки.
class DeliveryHero extends StatelessWidget {
  const DeliveryHero({super.key, required this.v});
  final DeliveryView v;
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final d = v.d;
    final shop = v.shop;
    final phone = '${d['contactPhone'] ?? shop['phone'] ?? ''}';
    final comment = '${d['comment'] ?? ''}';
    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [K.surface, Color(0xFF2E3640), K.surface]),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: K.yellow, width: 2),
      ),
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text('№${d['number']}', style: const TextStyle(color: K.muted, fontSize: 14, fontWeight: FontWeight.w600))),
          KStatus(v.status, statusText(l, v)),
        ]),
        const SizedBox(height: 8),
        Text('${shop['name']}', style: const TextStyle(color: K.ink, fontSize: 24, fontWeight: FontWeight.w700, height: 1.2)),
        const SizedBox(height: 6),
        Text('${d['deliveryAddress'] ?? shop['address'] ?? ''}', style: const TextStyle(color: K.ink, fontSize: 18, height: 1.35)),
        if ('${d['contactName'] ?? ''}'.isNotEmpty || phone.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(['${d['contactName'] ?? ''}', if (phone.isNotEmpty) formatPhone(phone)].where((x) => x.isNotEmpty).join(', '), style: const TextStyle(color: K.muted, fontSize: 14)),
          ),
        if (comment.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 14), child: ShopComment(comment)),
        const SizedBox(height: 16),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(child: Text(l.t('Позиций: {0}', [v.items.length]), style: const TextStyle(color: K.muted, fontSize: 14))),
          Text('${money(v.total)} ${l.t('сум')}', style: const TextStyle(color: K.ink, fontSize: 20, fontWeight: FontWeight.w700)),
        ]),
        if (v.waiting) Padding(padding: const EdgeInsets.only(top: 12), child: WaitingNote(l.t('Ждёт отправки. Отправим, когда появится связь'))),
        if (v.error != null) Padding(padding: const EdgeInsets.only(top: 12), child: RedNote(v.error!)),
        const SizedBox(height: 14),
        Row(children: [
          RoundAction(LucideIcons.phone, l.t('Позвонить'), phone.isEmpty ? null : () => callPhone(phone)),
          const SizedBox(width: 8),
          RoundAction(LucideIcons.navigation, l.t('Маршрут'), () => openMap(lat: (d['deliveryLat'] ?? shop['lat']) as num?, lng: (d['deliveryLng'] ?? shop['lng']) as num?, address: '${d['deliveryAddress'] ?? shop['address'] ?? ''}')),
          const SizedBox(width: 8),
          RoundAction(LucideIcons.packageOpen, l.t('Открыть'), () => openDelivery(context, v.id), primary: true),
        ]),
      ]),
    );
  }
}

/// Строка доставки в маршруте и в истории: номер, магазин, адрес, дата, сумма и статус.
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
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        DeliveryLine(
          number: '${d['number']}',
          shop: '${v.shop['name']}',
          address: '${d['deliveryAddress'] ?? v.shop['address'] ?? ''}',
          date: d['deliveryDate'] as String?,
          total: v.total,
          status: v.status,
          statusLabel: statusText(l, v),
        ),
        if (v.waiting) Padding(padding: const EdgeInsets.only(top: 10), child: WaitingNote(l.t('Ждёт отправки. Отправим, когда появится связь'))),
        if (v.error != null) Padding(padding: const EdgeInsets.only(top: 10), child: RedNote(v.error!)),
      ]),
    );
  }
}

class DeliveryLine extends StatelessWidget {
  const DeliveryLine({super.key, required this.number, required this.shop, required this.address, required this.date, required this.total, required this.status, required this.statusLabel});
  final String number, shop, address, status, statusLabel;
  final String? date;
  final num total;
  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text.rich(
            TextSpan(children: [
              TextSpan(text: '№$number  ', style: const TextStyle(color: K.muted, fontSize: 12, fontWeight: FontWeight.w600)),
              TextSpan(text: shop, style: const TextStyle(color: K.ink, fontSize: 16, fontWeight: FontWeight.w600)),
            ]),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 2),
          Text(address, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.muted, fontSize: 14)),
          if (date != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text('📅 ${dateShort(date, l.code)}', style: const TextStyle(color: K.muted, fontSize: 12))),
        ]),
      ),
      const SizedBox(width: 10),
      Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Text('${money(total)} ${l.t('сум')}', style: const TextStyle(color: K.ink, fontWeight: FontWeight.w700, fontSize: 16)),
        const SizedBox(height: 6),
        KStatus(status, statusLabel),
      ]),
    ]);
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
          const Icon(LucideIcons.repeat2, color: K.yellow, size: 20),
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
            RoundAction(LucideIcons.phone, l.t('Позвонить'), shop['phone'] == null ? null : () => callPhone('${shop['phone']}')),
            const SizedBox(width: 8),
            RoundAction(LucideIcons.navigation, l.t('Маршрут'), () => openMap(lat: shop['lat'] as num?, lng: shop['lng'] as num?, address: shop['address'] as String?)),
            const SizedBox(width: 8),
            Expanded(
              flex: 2,
              child: FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(72)),
                onPressed: () => context.read<CourierData>().completeReplacement(r['id'] as String, label: l.t('Замена № {0} выполнена', [r['number']])),
                child: Text(l.t('Заменил'), style: const TextStyle(fontSize: 15)),
              ),
            ),
          ]),
      ]),
    );
  }
}
