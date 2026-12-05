import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'deliveries_screen.dart';
import 'ui.dart';

/// Замены: привезти новый товар и забрать старый.
class ReplacementsTab extends StatelessWidget {
  const ReplacementsTab({super.key});
  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    final repl = data.replacements;
    return RefreshIndicator(
      color: K.page,
      backgroundColor: K.yellow,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.fromLTRB(16, 16, 16, courierNavGap(context)), children: [
        Text(l.t('Замены'), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: K.ink)),
        const SizedBox(height: 4),
        Text(l.t('Привезите новый товар и заберите старый'), style: const TextStyle(color: K.muted, fontSize: 14)),
        const SizedBox(height: 16),
        if (repl.isEmpty) KEmpty(l.t('Заданий на замену нет')),
        for (final r in repl) Padding(padding: const EdgeInsets.only(bottom: 10), child: ReplacementCard(r: r)),
      ]),
    );
  }
}
