import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../ui/common.dart';
import 'cash_screen.dart';
import 'courier_data.dart';
import 'deliveries_screen.dart';
import 'history_screen.dart';
import 'profile_screen.dart';
import 'ui.dart';

/// Приложение доставщика: доставки на день, касса, история, профиль.
class CourierShell extends StatefulWidget {
  const CourierShell({super.key});
  static CourierShellState of(BuildContext context) => CourierShellState._current!;

  /// Вернуться к списку доставок после действия. У владельца, который развозит сам, список
  /// открыт внутри раздела поставщика (маршрут my-deliveries), оболочки доставщика нет.
  static void home(BuildContext context) {
    Navigator.of(context).popUntil((r) => r.isFirst || r.settings.name == 'my-deliveries');
    CourierShellState._current?.setTab(0);
  }
  @override
  State<CourierShell> createState() => CourierShellState();
}

class CourierShellState extends State<CourierShell> with WidgetsBindingObserver {
  static CourierShellState? _current;
  int tab = 0;
  late final ConnectionMonitor _conn = context.read<ConnectionMonitor>();
  void _restored() => unawaited(context.read<CourierData>().sync());

  void setTab(int i) => setState(() => tab = i);

  void go(int i) {
    Navigator.of(context).popUntil((r) => r.isFirst);
    setState(() => tab = i);
  }

  @override
  void initState() {
    super.initState();
    _current = this;
    WidgetsBinding.instance.addObserver(this);
    unawaited(context.read<CourierData>().sync());
    _conn.onRestored(_restored);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _conn.offRestored(_restored);
    if (_current == this) _current = null;
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(context.read<CourierData>().sync());
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final items = [
      (Icons.local_shipping_rounded, context.t('Доставки')),
      (Icons.payments_rounded, context.t('Касса')),
      (Icons.history_rounded, context.t('История')),
      (Icons.person_rounded, context.t('Профиль')),
    ];
    return CourierPage(
      child: Stack(children: [
        Positioned.fill(child: IndexedStack(index: tab, children: const [DeliveriesTab(), CashTab(), HistoryTab(), CourierProfileTab()])),
        Positioned(
          left: 16,
          right: 16,
          bottom: 12 + MediaQuery.paddingOf(context).bottom,
          child: Container(
            height: 64,
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: K.surface2,
              borderRadius: BorderRadius.circular(99),
              border: Border.all(color: K.line),
              boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 18, offset: Offset(0, 6))],
            ),
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var i = 0; i < items.length; i++)
                Expanded(
                  flex: i == tab ? 5 : 3,
                  child: Semantics(
                    button: true,
                    selected: i == tab,
                    label: items[i].$2,
                    excludeSemantics: true,
                    child: GestureDetector(
                      onTap: () => go(i),
                      behavior: HitTestBehavior.opaque,
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 220),
                        curve: Curves.easeOutCubic,
                        decoration: BoxDecoration(color: i == tab ? K.yellow : Colors.transparent, borderRadius: BorderRadius.circular(99)),
                        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Badge(
                            isLabelVisible: i == 0 && data.todo.isNotEmpty && tab != 0,
                            backgroundColor: K.red,
                            label: Text('${data.todo.length}'),
                            child: Icon(items[i].$1, size: 22, color: i == tab ? K.page : K.muted),
                          ),
                          if (i == tab) ...[
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(items[i].$2,
                                  maxLines: 1, overflow: TextOverflow.fade, softWrap: false, style: const TextStyle(color: K.page, fontWeight: FontWeight.w700, fontSize: 13)),
                            ),
                          ],
                        ]),
                      ),
                    ),
                  ),
                ),
            ]),
          ),
        ),
      ]),
    );
  }
}

double courierNavGap(BuildContext context) => 96 + MediaQuery.paddingOf(context).bottom;
