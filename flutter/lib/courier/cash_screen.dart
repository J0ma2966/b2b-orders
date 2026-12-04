import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../ui/format.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'ui.dart';

/// Касса доставщика, как на сайте: наличные на руках, полученное после последней сдачи и сдачи поставщику.
class CashScreen extends StatelessWidget {
  const CashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    final c = data.cash;
    final orders = ((c?['orders'] as List?) ?? []).cast<Map>();
    final handovers = ((c?['handovers'] as List?) ?? []).cast<Map>();
    final waiting = data.doneWaiting.where((v) => v.confirmBody != null).toList();
    final handsOver = c?['handsOver'] != false;
    Widget section(String t) => Padding(padding: const EdgeInsets.fromLTRB(0, 22, 0, 8), child: Text(t, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14, color: K.muted)));
    Widget row(String title, String sub, num amount, {String? note, Color noteColor = K.muted}) => Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: KCard(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.ink, fontSize: 14)),
                  if (sub.isNotEmpty) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.muted, fontSize: 12)),
                ]),
              ),
              const SizedBox(width: 8),
              Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Text('${money(amount)} ${l.t('сум')}', style: const TextStyle(color: K.ink, fontWeight: FontWeight.w700, fontSize: 14)),
                if (note != null) Text(note, style: TextStyle(color: noteColor, fontSize: 12)),
              ]),
            ]),
          ),
        );
    return CourierPage(
      child: Column(children: [
        const CourierHeader(),
        Expanded(
          child: RefreshIndicator(
            color: K.page,
            backgroundColor: K.yellow,
            onRefresh: data.sync,
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 32), children: [
              Align(
                alignment: Alignment.centerLeft,
                child: GestureDetector(
                  onTap: () => Navigator.of(context).pop(),
                  child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text('← ${l.t('Все доставки')}', style: const TextStyle(color: K.muted, fontSize: 14))),
                ),
              ),
              const SizedBox(height: 4),
              Text(l.t('Касса'), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: K.ink)),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(color: K.yellow, borderRadius: BorderRadius.circular(16)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(handsOver ? l.t('Наличные на руках') : l.t('Наличными сегодня'), style: const TextStyle(color: Color(0xCC1D232A), fontSize: 14)),
                  const SizedBox(height: 4),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text('${money(handsOver ? data.onHand : (c?['today'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 36, color: K.page, height: 1.2)),
                  ),
                  const SizedBox(height: 4),
                  Text(l.t('Сегодня получено {0} сум по {1} заказам', [money((c?['today'] as num?) ?? 0), c?['todayOrders'] ?? 0]), style: const TextStyle(color: Color(0xCC1D232A), fontSize: 14)),
                ]),
              ),
              const SizedBox(height: 14),
              Text(handsOver ? l.t('Сдайте наличные поставщику: он отметит принятую сумму, и она уйдёт из кассы.') : l.t('Вы развозите сами: наличные сразу ваши, сдавать их не нужно.'), style: const TextStyle(color: K.muted, fontSize: 14, height: 1.4)),
              if (waiting.isNotEmpty) ...[
                section(l.t('Ждут отправки')),
                for (final v in waiting) row('№${v.d['number']} · ${v.shop['name']}', l.t('Приёмка сохранена на телефоне'), (v.confirmBody!['received'] as num?) ?? 0),
              ],
              section(handsOver ? l.t('После последней сдачи') : l.t('Получено наличными')),
              if (orders.isEmpty) KEmpty(l.t('Наличных оплат пока нет')),
              for (final o in orders) row('№${o['number']} · ${o['shopName']}', dateTime(o['completedAt'] as String?), (o['amount'] as num?) ?? 0),
              if (handovers.isNotEmpty) ...[
                section(l.t('Сдано поставщику')),
                for (final h in handovers)
                  row(dateTime(h['at'] as String?), '${h['comment'] ?? ''}', (h['amount'] as num?) ?? 0,
                      note: ((h['diff'] as num?) ?? 0) == 0 ? null : ((h['diff'] as num) > 0 ? l.t('не хватало {0} сум', [money(h['diff'] as num)]) : l.t('лишние {0} сум', [money(-(h['diff'] as num))])),
                      noteColor: K.red),
              ],
              if (c == null) Padding(padding: const EdgeInsets.all(28), child: Text(l.t('Нет связи. Показаны сохранённые данные'), textAlign: TextAlign.center, style: const TextStyle(color: K.muted))),
            ]),
          ),
        ),
      ]),
    );
  }
}
