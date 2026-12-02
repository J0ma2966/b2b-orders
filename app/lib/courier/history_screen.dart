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
        KTitle(l.t('История')),
        if (h.isEmpty) Padding(padding: const EdgeInsets.all(40), child: Text(l.t('Завершённых доставок пока нет'), textAlign: TextAlign.center, style: const TextStyle(color: K.muted))),
        for (final o in h)
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
            child: KCard(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text('${o['shopName']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: K.ink, fontWeight: FontWeight.w700, fontSize: 15))),
                  const SizedBox(width: 8),
                  KStatus('${o['status']}', '${o['statusText']}'),
                ]),
                const SizedBox(height: 6),
                Row(children: [
                  Expanded(child: Text('№ ${o['number']} · ${dateTime((o['completedAt'] ?? o['updatedAt']) as String?)}', style: const TextStyle(color: K.muted, fontSize: 13))),
                  Text('${money((o['total'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(color: K.ink, fontWeight: FontWeight.w800)),
                ]),
                if (o['receivedAmount'] != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('${l.t('Получено')}: ${money(o['receivedAmount'] as num)} ${l.t('сум')} · ${payText(l, o['receivedMethod'])}', style: const TextStyle(color: K.green, fontSize: 13, fontWeight: FontWeight.w600)),
                  ),
              ]),
            ),
          ),
        if (data.historyCursor != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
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
