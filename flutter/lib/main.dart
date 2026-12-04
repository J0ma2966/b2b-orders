import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'config.dart';
import 'core/api.dart';
import 'core/connection.dart';
import 'core/local_store.dart';
import 'core/outbox.dart';
import 'core/push.dart';
import 'core/session.dart';
import 'courier/courier_data.dart';
import 'i18n.dart';
import 'shop/shop_data.dart';
import 'supplier/supplier_data.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final lang = await Lang.load();
  var apiUrl = defaultApiUrl;
  if (devSetup) {
    try {
      apiUrl = (await SharedPreferences.getInstance()).getString('apiUrl') ?? apiUrl;
    } catch (_) {}
  }
  final store = await LocalStore.open();
  late final Session session;
  final api = ApiClient(baseUrl: apiUrl, token: () => session.token, locale: () => lang.code);
  final conn = ConnectionMonitor(api);
  final outbox = Outbox(store, api);
  session = Session(api, SecureTokenStore(), store, locale: () => lang.code);
  final push = Push(api);
  // Связь вернулась — отправить очередь и обновить профиль
  conn.onRestored(() {
    unawaited(outbox.flush());
    if (session.state == SessionState.signedIn) {
      unawaited(session.refreshMe().catchError((_) {}));
      unawaited(push.register());
    }
  });
  final shop = ShopData(api, store, outbox);
  final courier = CourierData(api, store, outbox);
  final supplier = SupplierData(api, store, outbox);
  void syncRole() {
    switch (session.me?.section) {
      case 'shop':
        unawaited(shop.syncAll());
      case 'courier':
        unawaited(courier.sync());
      case 'supplier':
        unawaited(supplier.sync());
    }
  }

  // Пришёл push при открытом приложении — показать плашку и подтянуть свежие данные
  push.onMessage = (title, body, url) {
    syncRole();
    showPushBanner(title, body, url);
  };
  push.onOpen = (url) {
    syncRole();
    openPushLink(url);
  };
  var wasIn = false;
  session.addListener(() {
    final isIn = session.state == SessionState.signedIn;
    if (isIn && !wasIn) unawaited(push.register());
    if (!isIn && wasIn) push.forget();
    wasIn = isIn;
    if (session.state == SessionState.signedOut) {
      unawaited(outbox.clear());
      unawaited(shop.clear());
      unawaited(courier.clear());
      unawaited(supplier.clear());
    }
  });
  runApp(MultiProvider(
    providers: [
      ChangeNotifierProvider.value(value: lang),
      Provider.value(value: api),
      Provider.value(value: store),
      ChangeNotifierProvider.value(value: conn),
      ChangeNotifierProvider.value(value: outbox),
      ChangeNotifierProvider.value(value: session),
      ChangeNotifierProvider.value(value: shop),
      ChangeNotifierProvider.value(value: courier),
      ChangeNotifierProvider.value(value: supplier),
    ],
    child: const OptoLinkApp(),
  ));
  conn.start();
  unawaited(outbox.load());
  await session.init();
}
