import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/offline_bar.dart';
import 'cart_screen.dart';
import 'debts_screen.dart';
import 'home_screen.dart';
import 'orders_screen.dart';
import 'profile_screen.dart';
import 'shop_data.dart';

/// Приложение магазина: пять разделов и тёмная нижняя панель с салатовой «таблеткой» (макет).
class ShopShell extends StatefulWidget {
  const ShopShell({super.key});
  /// Экраны и шторки открываются поверх оболочки (не внутри неё), поэтому ищем её не по дереву.
  static ShopShellState of(BuildContext context) => ShopShellState._current!;
  @override
  State<ShopShell> createState() => ShopShellState();
}

class ShopShellState extends State<ShopShell> with WidgetsBindingObserver {
  static ShopShellState? _current;
  int tab = 0;
  void _restored() => unawaited(context.read<ShopData>().syncAll());
  late final ConnectionMonitor _conn = context.read<ConnectionMonitor>();

  void go(int i) {
    Navigator.of(context).popUntil((r) => r.isFirst);
    setState(() => tab = i);
  }

  @override
  void initState() {
    super.initState();
    _current = this;
    WidgetsBinding.instance.addObserver(this);
    final data = context.read<ShopData>();
    unawaited(data.syncAll());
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
    // Вернулись в приложение — сверить данные
    if (state == AppLifecycleState.resumed) unawaited(context.read<ShopData>().syncAll());
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    return AppPage(
      child: Stack(children: [
        Positioned.fill(
          child: IndexedStack(index: tab, children: const [HomeTab(), CartTab(), OrdersTab(), DebtsTab(), ProfileTab()]),
        ),
        Positioned(
          left: 16,
          right: 16,
          bottom: 12 + MediaQuery.paddingOf(context).bottom,
          child: _Nav(
            index: tab,
            onTap: go,
            cartCount: data.cartCount,
            items: [
              (LucideIcons.house, context.t('Главная')),
              (LucideIcons.shoppingCart, context.t('Корзина')),
              (LucideIcons.package, context.t('Заказы')),
              (LucideIcons.wallet, context.t('Долги')),
              (LucideIcons.userRound, context.t('Профиль')),
            ],
          ),
        ),
      ]),
    );
  }
}

/// Отступ снизу, чтобы последний элемент списка не прятался под панелью.
double navGap(BuildContext context) => 96 + MediaQuery.paddingOf(context).bottom;

class _Nav extends StatelessWidget {
  const _Nav({required this.index, required this.onTap, required this.items, required this.cartCount});
  final int index;
  final ValueChanged<int> onTap;
  final List<(IconData, String)> items;
  final int cartCount;

  @override
  Widget build(BuildContext context) => Container(
        height: 64,
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: C.night,
          borderRadius: BorderRadius.circular(99),
          boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 18, offset: Offset(0, 6))],
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (var i = 0; i < items.length; i++)
            Expanded(
              flex: i == index ? 5 : 3,
              child: Semantics(
                button: true,
                selected: i == index,
                label: items[i].$2,
                excludeSemantics: true,
                child: GestureDetector(
                onTap: () => onTap(i),
                behavior: HitTestBehavior.opaque,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  curve: Curves.easeOutCubic,
                  decoration: BoxDecoration(color: i == index ? C.lime : Colors.transparent, borderRadius: BorderRadius.circular(99)),
                  child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Badge(
                      isLabelVisible: i == 1 && cartCount > 0,
                      backgroundColor: C.coral,
                      label: Text('$cartCount'),
                      child: Icon(items[i].$1, size: 22, color: i == index ? C.night : Colors.white70),
                    ),
                    if (i == index) ...[
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(items[i].$2,
                            maxLines: 1,
                            overflow: TextOverflow.fade,
                            softWrap: false,
                            style: const TextStyle(color: C.night, fontWeight: FontWeight.w600, fontSize: 13)),
                      ),
                    ],
                  ]),
                ),
              )),
            ),
        ]),
      );
}
