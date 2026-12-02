import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../ui/common.dart';
import 'home_tab.dart';
import 'more_tab.dart';
import 'orders_tab.dart';
import 'shops_tab.dart';
import 'stock_tab.dart';
import 'supplier_data.dart';
import 'ui.dart';

/// Приложение поставщика: главная, заказы, магазины с долгами, склад и «Ещё».
class SupplierShell extends StatefulWidget {
  const SupplierShell({super.key});
  static SupplierShellState of(BuildContext context) => SupplierShellState._current!;
  @override
  State<SupplierShell> createState() => SupplierShellState();
}

class SupplierShellState extends State<SupplierShell> with WidgetsBindingObserver {
  static SupplierShellState? _current;
  int tab = 0;

  /// Какой раздел списка заказов открыть (0 — новые).
  final ordersSegment = ValueNotifier<int>(0);
  late final ConnectionMonitor _conn = context.read<ConnectionMonitor>();
  void _restored() => unawaited(context.read<SupplierData>().sync());

  void go(int i, {int? segment}) {
    Navigator.of(context).popUntil((r) => r.isFirst);
    if (segment != null) ordersSegment.value = segment;
    setState(() => tab = i);
  }

  @override
  void initState() {
    super.initState();
    _current = this;
    WidgetsBinding.instance.addObserver(this);
    unawaited(context.read<SupplierData>().sync());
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
    if (state == AppLifecycleState.resumed) unawaited(context.read<SupplierData>().sync());
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final overdue = ((data.shopsSummary['overdue'] as Map?)?['shops'] as num?)?.toInt() ?? 0;
    final items = [
      (Icons.home_outlined, Icons.home_rounded, context.t('Главная'), 0),
      (Icons.receipt_long_outlined, Icons.receipt_long_rounded, context.t('Заказы'), data.newCount + data.attentionCount),
      (Icons.storefront_outlined, Icons.storefront_rounded, context.t('Магазины'), overdue),
      (Icons.warehouse_outlined, Icons.warehouse_rounded, context.t('Склад'), data.lowStock.length),
      (Icons.menu_rounded, Icons.menu_rounded, context.t('Ещё'), 0),
    ];
    return SupplierPage(
      child: Stack(children: [
        Positioned.fill(child: IndexedStack(index: tab, children: const [HomeTab(), OrdersTab(), ShopsTab(), StockTab(), MoreTab()])),
        Positioned(
          left: 12,
          right: 12,
          bottom: 10 + MediaQuery.paddingOf(context).bottom,
          child: Container(
            height: 66,
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              boxShadow: const [BoxShadow(color: Color(0x1F1C1830), blurRadius: 20, offset: Offset(0, 6))],
            ),
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var i = 0; i < items.length; i++)
                Expanded(
                  child: Semantics(
                    button: true,
                    selected: i == tab,
                    label: items[i].$3,
                    excludeSemantics: true,
                    child: GestureDetector(
                      onTap: () => go(i),
                      behavior: HitTestBehavior.opaque,
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 200),
                        decoration: BoxDecoration(color: i == tab ? V.violetBg : Colors.transparent, borderRadius: BorderRadius.circular(16)),
                        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Badge(
                            isLabelVisible: items[i].$4 > 0,
                            backgroundColor: V.red,
                            label: Text('${items[i].$4}'),
                            child: Icon(i == tab ? items[i].$2 : items[i].$1, size: 23, color: i == tab ? V.violet : V.muted),
                          ),
                          const SizedBox(height: 3),
                          Text(items[i].$3, maxLines: 1, overflow: TextOverflow.fade, softWrap: false, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: i == tab ? V.violet : V.muted)),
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

double supplierNavGap(BuildContext context) => 96 + MediaQuery.paddingOf(context).bottom;
