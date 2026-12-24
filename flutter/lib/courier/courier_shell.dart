import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../core/session.dart';
import '../i18n.dart';
import '../shop/notifications_screen.dart';
import '../ui/common.dart';
import 'courier_data.dart';
import 'deliveries_screen.dart';
import 'history_screen.dart';
import 'map_screen.dart';
import 'profile_screen.dart';
import 'replacements_screen.dart';
import 'ui.dart';

/// Приложение доставщика как на сайте: шапка, пять разделов внизу (доставки, замены, карта, история, профиль).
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
    final l = context.watch<Lang>();
    final items = [
      (LucideIcons.truck, l.t('Доставки'), data.todo.length),
      (LucideIcons.repeat2, l.t('Замены'), data.replacements.length),
      (LucideIcons.map, l.t('Карта'), 0),
      (LucideIcons.clockArrowUp, l.t('История'), 0),
      (LucideIcons.userRound, l.t('Профиль'), 0),
    ];
    return CourierPage(
      child: Column(children: [
        const CourierHeader(),
        Expanded(
          child: Stack(children: [
            Positioned.fill(child: IndexedStack(index: tab, children: const [DeliveriesTab(), ReplacementsTab(), CourierMapTab(), HistoryTab(), CourierProfileTab()])),
            Positioned(
              left: 12,
              right: 12,
              bottom: 10 + MediaQuery.paddingOf(context).bottom,
              child: Container(
                height: 66,
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: K.surface,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: K.line),
                  boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 18, offset: Offset(0, 6))],
                ),
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  for (var i = 0; i < items.length; i++)
                    Expanded(
                      child: Semantics(
                        button: true,
                        selected: i == tab,
                        label: items[i].$2,
                        excludeSemantics: true,
                        child: GestureDetector(
                          onTap: () => go(i),
                          behavior: HitTestBehavior.opaque,
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 200),
                            decoration: BoxDecoration(color: i == tab ? K.yellow : Colors.transparent, borderRadius: BorderRadius.circular(18)),
                            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                              Badge(
                                isLabelVisible: items[i].$3 > 0 && i != tab,
                                backgroundColor: K.red,
                                label: Text('${items[i].$3}'),
                                child: Icon(items[i].$1, size: 22, color: i == tab ? K.page : K.muted),
                              ),
                              const SizedBox(height: 3),
                              Text(items[i].$2, maxLines: 1, overflow: TextOverflow.fade, softWrap: false, style: TextStyle(color: i == tab ? K.page : K.muted, fontWeight: i == tab ? FontWeight.w700 : FontWeight.w500, fontSize: 11)),
                            ]),
                          ),
                        ),
                      ),
                    ),
                ]),
              ),
            ),
          ]),
        ),
      ]),
    );
  }
}

/// Шапка доставщика: значок, «Доставщик» и поставщик, язык, уведомления, выход.
class CourierHeader extends StatelessWidget {
  const CourierHeader({super.key});
  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    final supplier = data.day?['supplier'] as Map?;
    Widget btn(IconData i, String tip, VoidCallback f, {Color color = K.ink}) =>
        IconButton(onPressed: f, tooltip: tip, icon: Icon(i, size: 20, color: color), constraints: const BoxConstraints.tightFor(width: 40, height: 40), padding: EdgeInsets.zero);
    return Container(
      height: 56,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: const BoxDecoration(color: K.page, border: Border(bottom: BorderSide(color: Color(0x99414C59)))),
      child: Row(children: [
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: K.yellow, borderRadius: BorderRadius.circular(16)),
          child: const Icon(LucideIcons.truck, size: 20, color: K.page),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(l.t('Доставщик'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: K.ink, height: 1.2)),
            if (supplier != null) Text('${supplier['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: K.muted, height: 1.2)),
          ]),
        ),
        const SizedBox(width: 6),
        const LangSwitch(dark: true, accent: K.yellow, words: true),
        btn(LucideIcons.bell, l.t('Уведомления'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen()))),
        btn(LucideIcons.logOut, l.t('Выйти'), () => context.read<Session>().signOut(), color: K.muted),
      ]),
    );
  }
}

double courierNavGap(BuildContext context) => 100 + MediaQuery.paddingOf(context).bottom;
