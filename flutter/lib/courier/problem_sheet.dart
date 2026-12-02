import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import '../theme.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'ui.dart';

const _reasons = {
  'CLOSED': 'Магазин закрыт / нет на месте',
  'NO_MONEY': 'Нет денег',
  'REFUSED': 'Отказ от заказа',
  'ADDRESS': 'Не нашёл адрес',
  'OTHER': 'Другое',
};

/// Проблема при доставке: причина, пояснение и что делать — ждать решения поставщика или
/// вернуть заказ на склад. Без связи сообщение встаёт в очередь.
void showProblemSheet(BuildContext context, DeliveryView v) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: K.surface,
    builder: (_) => Theme(data: courierTheme(), child: _ProblemSheet(v: v)),
  );
}

class _ProblemSheet extends StatefulWidget {
  const _ProblemSheet({required this.v});
  final DeliveryView v;
  @override
  State<_ProblemSheet> createState() => _ProblemSheetState();
}

class _ProblemSheetState extends State<_ProblemSheet> {
  String? _reason;
  final _note = TextEditingController();
  String? _err;

  Future<void> _send(bool notDelivered) async {
    final l = context.read<Lang>();
    if (_reason == null) return setState(() => _err = l.t('Выберите причину'));
    if (_reason == 'OTHER' && _note.text.trim().isEmpty) return setState(() => _err = l.t('Опишите, что случилось'));
    final data = context.read<CourierData>();
    final nav = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final n = widget.v.d['number'];
    await data.problem(
      widget.v.id,
      notDelivered: notDelivered,
      reason: _reason!,
      note: _note.text.trim(),
      label: notDelivered ? l.t('Не доставлен: заказ № {0}', [n]) : l.t('Проблема: заказ № {0}', [n]),
    );
    if (!mounted) return;
    CourierShell.home(nav.context);
    messenger.showSnackBar(SnackBar(content: Text(notDelivered ? l.t('Заказ отмечен как не доставленный') : l.t('Поставщик получит сообщение о проблеме'))));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final v = widget.v;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Text(l.t('Что случилось?'), style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 20, color: K.ink)),
          const SizedBox(height: 12),
          for (final e in _reasons.entries)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Material(
                color: _reason == e.key ? K.yellowSoft : K.surface2,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: _reason == e.key ? K.yellow : Colors.transparent, width: 1.5)),
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () => setState(() {
                    _reason = e.key;
                    _err = null;
                  }),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                    child: Row(children: [
                      Expanded(child: Text(l.t(e.value), style: const TextStyle(color: K.ink, fontSize: 15, fontWeight: FontWeight.w600))),
                      if (_reason == e.key) const Icon(Icons.check_circle_rounded, color: K.yellow, size: 20),
                    ]),
                  ),
                ),
              ),
            ),
          const SizedBox(height: 4),
          TextField(
            controller: _note,
            maxLines: 2,
            style: const TextStyle(color: K.ink),
            decoration: InputDecoration(hintText: l.t('Пояснение для поставщика')),
          ),
          if (_err != null) Padding(padding: const EdgeInsets.only(top: 10), child: RedNote(_err!)),
          const SizedBox(height: 14),
          if (v.canProblem) ...[
            FilledButton(onPressed: () => _send(false), child: Text(l.t('Сообщить поставщику и ждать'))),
            const SizedBox(height: 8),
          ],
          if (v.canNotDelivered)
            OutlinedButton(
              style: OutlinedButton.styleFrom(foregroundColor: K.redInk, side: const BorderSide(color: K.red)),
              onPressed: () => _send(true),
              child: Text(l.t('Не доставлен, везу на склад')),
            ),
        ]),
      ),
    );
  }
}
