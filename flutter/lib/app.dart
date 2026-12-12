import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'core/session.dart';
import 'ui/common.dart';
import 'courier/delivery_screen.dart';
import 'courier/ui.dart';
import 'shop/order_screen.dart';
import 'supplier/order_screen.dart';
import 'supplier/shop_screen.dart';
import 'supplier/ui.dart';
import 'i18n.dart';
import 'theme.dart';
import 'courier/courier_shell.dart';
import 'shop/shop_shell.dart';
import 'supplier/supplier_shell.dart';
import 'ui/home_placeholder.dart';
import 'ui/login_screen.dart';
import 'ui/password_screen.dart';
import 'ui/splash.dart';

final navigatorKey = GlobalKey<NavigatorState>();
final messengerKey = GlobalKey<ScaffoldMessengerState>();
String? _pendingLink;

/// Уведомление пришло, пока приложение открыто: плашка снизу, по нажатию — нужный экран.
void showPushBanner(String title, String body, String? url) {
  final m = messengerKey.currentState;
  if (m == null || (title.isEmpty && body.isEmpty)) return;
  final ctx = navigatorKey.currentContext;
  m.hideCurrentSnackBar();
  m.showSnackBar(SnackBar(
    behavior: SnackBarBehavior.floating,
    duration: const Duration(seconds: 6),
    content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (title.isNotEmpty) Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      if (body.isNotEmpty) Text(body, maxLines: 3, overflow: TextOverflow.ellipsis),
    ]),
    action: url == null || ctx == null ? null : SnackBarAction(label: ctx.t('Открыть'), onPressed: () => openPushLink(url)),
  ));
}

/// Открыть экран по пути из уведомления (пути те же, что на сайте). Незнакомый путь — просто главный экран роли.
void openPushLink(String? url) {
  final nav = navigatorKey.currentState;
  final ctx = navigatorKey.currentContext;
  if (url == null) return;
  if (nav == null || ctx == null) {
    _pendingLink = url;
    return;
  }
  final s = ctx.read<Session>();
  if (s.state != SessionState.signedIn) {
    _pendingLink = url;
    return;
  }
  final seg = Uri.parse(url).pathSegments;
  final id = seg.length >= 3 ? seg[2] : null;
  final section = s.me?.section;
  Widget? page;
  if (id != null && seg[0] == section) {
    if (section == 'shop' && seg[1] == 'orders') page = OrderScreen(orderId: id);
    if (section == 'courier' && seg[1] == 'deliveries') page = Theme(data: courierTheme(), child: DeliveryScreen(id: id));
    if (section == 'supplier' && seg[1] == 'orders') page = Theme(data: supplierTheme(), child: SupplierOrderScreen(id: id));
    if (section == 'supplier' && seg[1] == 'shops') page = Theme(data: supplierTheme(), child: SupplierShopScreen(id: id));
  }
  nav.popUntil((r) => r.isFirst);
  if (page != null) nav.push(MaterialPageRoute<void>(builder: (_) => page!));
}

class OptoLinkApp extends StatelessWidget {
  const OptoLinkApp({super.key});

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Lang>();
    return MaterialApp(
      title: 'OptoLink',
      debugShowCheckedModeBanner: false,
      navigatorKey: navigatorKey,
      scaffoldMessengerKey: messengerKey,
      theme: appTheme(),
      locale: Locale(lang.code == 'uz' ? 'uz' : 'ru'),
      home: const _Gate(),
    );
  }
}

/// Какой экран открыть: заставка, вход, новый пароль или раздел своей роли.
class _Gate extends StatelessWidget {
  const _Gate();
  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    // Нажали на уведомление до входа или до запуска — откроем экран, когда всё готово
    if (s.state == SessionState.signedIn && _pendingLink != null) {
      final link = _pendingLink;
      _pendingLink = null;
      WidgetsBinding.instance.addPostFrameCallback((_) => openPushLink(link));
    }
    final Widget page = switch (s.state) {
      SessionState.loading => const Splash(),
      SessionState.signedOut => const LoginScreen(),
      SessionState.signedIn when (s.me!.mustChangePassword || s.wantsNewPassword) => const PasswordScreen(),
      SessionState.signedIn when s.me!.section == 'shop' => const ShopShell(),
      SessionState.signedIn when s.me!.section == 'courier' => const CourierShell(),
      SessionState.signedIn when s.me!.section == 'supplier' => const SupplierShell(),
      SessionState.signedIn => const HomePlaceholder(),
    };
    return AnimatedSwitcher(duration: const Duration(milliseconds: 250), child: KeyedSubtree(key: ValueKey(page.runtimeType), child: page));
  }
}
