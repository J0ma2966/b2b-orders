import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'core/session.dart';
import 'i18n.dart';
import 'theme.dart';
import 'courier/courier_shell.dart';
import 'shop/shop_shell.dart';
import 'supplier/supplier_shell.dart';
import 'ui/home_placeholder.dart';
import 'ui/login_screen.dart';
import 'ui/password_screen.dart';
import 'ui/splash.dart';

class OptoLinkApp extends StatelessWidget {
  const OptoLinkApp({super.key});

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Lang>();
    return MaterialApp(
      title: 'OptoLink',
      debugShowCheckedModeBanner: false,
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
