import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../theme.dart';
import '../ui/format.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'ui.dart';

/// Касса доставщика: наличные на руках, от кого получены и что уже сдано поставщику.
class CashTab extends StatelessWidget {
  const CashTab({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    final c = data.cash;
    final orders = ((c?['orders'] as List?) ?? []).cast<Map>();
    final handovers = ((c?['handovers'] as List?) ?? []).cast<Map>();
    final waiting = data.doneWaiting.where((v) => v.confirmBody != null).toList();
    final handsOver = c?['handsOver'] != false;
    return RefreshIndicator(
      color: K.page,
      backgroundColor: K.yellow,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: courierNavGap(context)), children: [
        KTitle(l.t('Касса')),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
          child: KCard(
            padding: const EdgeInsets.all(20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(l.t('Наличные на руках'), style: const TextStyle(color: K.muted, fontSize: 13)),
              const SizedBox(height: 4),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(money(data.onHand), style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 34, color: K.yellow, height: 1.1)),
                  Padding(padding: const EdgeInsets.only(left: 8, bottom: 4), child: Text(l.t('сум'), style: const TextStyle(color: K.yellow, fontWeight: FontWeight.w600, fontSize: 16))),
                ]),
              ),
              const SizedBox(height: 14),
              Row(children: [
                _stat(l.t('Сегодня получено'), '${money((c?['today'] as num?) ?? 0)} ${l.t('сум')}'),
                const SizedBox(width: 10),
                _stat(l.t('Заказов за наличные'), '${c?['todayOrders'] ?? 0}'),
              ]),
              const SizedBox(height: 12),
              Text(handsOver ? l.t('Деньги сдаются поставщику. Он отмечает сдачу у себя, и сумма здесь уменьшается.') : l.t('Вы развозите сами: наличные сразу ваши, сдавать их не нужно.'),
                  style: const TextStyle(color: K.muted, fontSize: 13, height: 1.35)),
            ]),
          ),
        ),
        if (waiting.isNotEmpty) ...[
          _section(l.t('Ждут отправки')),
          for (final v in waiting) _row('№ ${v.d['number']} · ${v.shop['name']}', l.t('Приёмка сохранена на телефоне'), (v.confirmBody!['received'] as num?) ?? 0, l, color: K.yellow),
        ],
        if (orders.isNotEmpty) ...[
          _section(handsOver ? l.t('Получено после последней сдачи') : l.t('Получено наличными')),
          for (final o in orders) _row('№ ${o['number']} · ${o['shopName']}', dateTime(o['completedAt'] as String?), (o['amount'] as num?) ?? 0, l),
        ],
        if (handovers.isNotEmpty) ...[
          _section(l.t('Сдано поставщику')),
          for (final h in handovers)
            _row(dateTime(h['at'] as String?), ((h['diff'] as num?) ?? 0) == 0 ? '${h['comment'] ?? ''}' : l.t('Расхождение: {0} сум', [money(h['diff'] as num)]), (h['amount'] as num?) ?? 0, l, color: K.green),
        ],
        if (c == null) Padding(padding: const EdgeInsets.all(28), child: Text(l.t('Нет связи. Показаны сохранённые данные'), textAlign: TextAlign.center, style: const TextStyle(color: K.muted))),
      ]),
    );
  }

  Widget _stat(String k, String v) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: K.surface2, borderRadius: BorderRadius.circular(14)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(k, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.muted, fontSize: 12)),
            const SizedBox(height: 2),
            FittedBox(fit: BoxFit.scaleDown, child: Text(v, style: const TextStyle(color: K.ink, fontWeight: FontWeight.w800, fontSize: 16))),
          ]),
        ),
      );

  Widget _section(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 8),
        child: Text(t, style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 16, color: K.ink)),
      );

  Widget _row(String title, String sub, num amount, Lang l, {Color color = K.ink}) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        child: KCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.ink, fontWeight: FontWeight.w600, fontSize: 14)),
                if (sub.isNotEmpty) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.muted, fontSize: 12)),
              ]),
            ),
            const SizedBox(width: 8),
            Text('${money(amount)} ${l.t('сум')}', style: TextStyle(color: color, fontWeight: FontWeight.w800, fontSize: 15)),
          ]),
        ),
      );
}
