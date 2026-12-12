import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../ui/format.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'deliveries_screen.dart';
import 'ui.dart';

/// Завершённые доставки, новые сверху. Первая страница хранится на телефоне.
class HistoryTab extends StatefulWidget {
  const HistoryTab({super.key});
  @override
  State<HistoryTab> createState() => _HistoryTabState();
}

class _HistoryTabState extends State<HistoryTab> {
  bool _more = false;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    final h = data.history;
    return RefreshIndicator(
      color: K.page,
      backgroundColor: K.yellow,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: courierNavGap(context)), children: [
        Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 16), child: Text(l.t('История доставок'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: K.ink))),
        if (h.isEmpty) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: KEmpty(l.t('Завершённых доставок пока нет'))),
        for (final o in h)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: KCard(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                DeliveryLine(
                  number: '${o['number']}',
                  shop: '${o['shopName']}',
                  address: '${o['deliveryAddress'] ?? ''}',
                  date: (o['completedAt'] ?? o['updatedAt']) as String?,
                  total: (o['total'] as num?) ?? 0,
                  status: '${o['status']}',
                  statusLabel: l.srv(o['statusText']),
                ),
                if (o['receivedAmount'] != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('${l.t('Получено')}: ${money(o['receivedAmount'] as num)} ${l.t('сум')} · ${payText(l, o['receivedMethod'])}', style: const TextStyle(color: K.green, fontSize: 12, fontWeight: FontWeight.w500)),
                  ),
              ]),
            ),
          ),
        if (data.historyCursor != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
            child: OutlinedButton(
              onPressed: _more
                  ? null
                  : () async {
                      setState(() => _more = true);
                      final messenger = ScaffoldMessenger.of(context);
                      final ok = await data.moreHistory();
                      if (!ok) messenger.showSnackBar(SnackBar(content: Text(l.t('Нет связи. Более ранние доставки загрузятся, когда она появится'))));
                      if (mounted) setState(() => _more = false);
                    },
              child: Text(l.t('Показать ещё')),
            ),
          ),
      ]),
    );
  }
}
