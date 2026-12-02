import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../core/local_store.dart';
import '../core/outbox.dart';

typedef J = Map<String, dynamic>;
J _m(Object? o) => (o as Map).cast<String, dynamic>();
List<J> _l(Object? o) => ((o as List?) ?? const []).map(_m).toList();
num _n(Object? o) => (o as num?) ?? 0;

/// Каталог одного поставщика на телефоне. Первый раз — страницами целиком, дальше — только
/// изменения с прошлого serverTime плюс visibleIds (чего в нём нет — снято с продажи).
class Catalog {
  Catalog({required this.supplier, required this.products, required this.categories, required this.promotions, required this.favoriteIds, this.serverTime});

  J supplier;
  final Map<String, J> products;
  List<J> categories;
  List<J> promotions;
  Set<String> favoriteIds;
  String? serverTime;

  J toJson() => {
        'supplier': supplier,
        'products': products.values.toList(),
        'categories': categories,
        'promotions': promotions,
        'favoriteIds': favoriteIds.toList(),
        'serverTime': serverTime,
      };

  factory Catalog.fromJson(J j) => Catalog(
        supplier: _m(j['supplier']),
        products: {for (final p in _l(j['products'])) p['id'] as String: p},
        categories: _l(j['categories']),
        promotions: _l(j['promotions']),
        favoriteIds: ((j['favoriteIds'] as List?) ?? []).cast<String>().toSet(),
        serverTime: j['serverTime'] as String?,
      );

  /// Применить ответ сервера (первая страница несёт справочные данные).
  void apply(J page, {required bool first, required bool delta}) {
    for (final p in _l(page['products'])) {
      products[p['id'] as String] = p;
    }
    if (first) {
      if (page['supplier'] != null) supplier = _m(page['supplier']);
      categories = _l(page['categories']);
      promotions = _l(page['promotions']);
      favoriteIds = ((page['favoriteIds'] as List?) ?? []).cast<String>().toSet();
      final visible = (page['visibleIds'] as List?)?.cast<String>().toSet();
      if (delta && visible != null) products.removeWhere((id, _) => !visible.contains(id));
    }
  }

  J? unit(String unitId) {
    for (final p in products.values) {
      for (final u in _l(p['units'])) {
        if (u['id'] == unitId) return {...u, 'product': p};
      }
    }
    return null;
  }

  List<J> sorted() => products.values.toList()..sort((a, b) => '${a['name']}'.toLowerCase().compareTo('${b['name']}'.toLowerCase()));
}

/// Строка корзины для экрана: из ответа сервера или из каталога, если человек положил товар без связи.
class CartLine {
  CartLine({required this.supplierId, required this.unitId, required this.name, required this.unitLabel, required this.price, required this.qty, this.photo, this.available, this.minOrderQty = 0, this.fraction = false, this.pending = false, this.note, this.serverItemId});
  final String supplierId, unitId, name, unitLabel;
  final String? photo, note, serverItemId;
  final num price, qty, minOrderQty;
  final num? available;
  final bool fraction;

  /// Количество изменено на телефоне и ещё не подтверждено сервером.
  final bool pending;
  num get total => (price * qty * 100).round() / 100;
}

class CartGroup {
  CartGroup(this.supplierId, this.supplierName, this.lines, this.server);
  final String supplierId, supplierName;
  final List<CartLine> lines;

  /// Корзина с сервера (blockers, payment, bonuses), если она есть.
  final J? server;
  num get total => lines.fold<num>(0, (s, l) => s + l.total);
  bool get hasPending => lines.any((l) => l.pending);
  List<String> get blockers => ((server?['blockers'] as List?) ?? []).cast<String>();
}

/// Данные магазина на телефоне и сверка с сервером. Всё, что показывает экран, читается отсюда,
/// поэтому без связи экраны работают с сохранённым; действия идут через очередь (Outbox).
class ShopData extends ChangeNotifier {
  ShopData(this._api, this._store, this.outbox) {
    outbox.addListener(notifyListeners);
    outbox.onResult(_onResult);
    outbox.onRejected(_onRejected);
  }

  final ApiClient _api;
  final LocalStore _store;
  final Outbox outbox;

  List<J> suppliers = [];
  final Map<String, Catalog> catalogs = {};
  List<J> serverCarts = [];
  J checkoutDefaults = {};
  List<J> orders = [];
  String? ordersServerTime;
  int activeCount = 0;
  final Map<String, J> orderDetails = {};
  J? debts;
  bool debtsForbidden = false;
  bool loaded = false;
  final Set<String> syncing = {};

  /// Количество, которое человек задал на телефоне, пока сервер его не подтвердил: unitId → qty.
  final Map<String, num> localQty = {};

  Future<void> load() async {
    if (loaded) return;
    final s = await _store.read('shop.suppliers');
    suppliers = _l(s?['suppliers']);
    for (final sp in suppliers) {
      final c = await _store.read('shop.catalog.${sp['id']}');
      if (c != null) catalogs[sp['id'] as String] = Catalog.fromJson(c);
    }
    final cart = await _store.read('shop.cart');
    serverCarts = _l(cart?['carts']);
    checkoutDefaults = cart?['checkoutDefaults'] == null ? {} : _m(cart!['checkoutDefaults']);
    final lq = await _store.read('shop.localQty');
    lq?.forEach((k, v) => localQty[k] = v as num);
    final o = await _store.read('shop.orders');
    orders = _l(o?['orders']);
    ordersServerTime = o?['serverTime'] as String?;
    activeCount = (o?['activeCount'] as num?)?.toInt() ?? 0;
    debts = await _store.read('shop.debts');
    loaded = true;
    notifyListeners();
  }

  Future<T?> _guard<T>(String key, Future<T> Function() f) async {
    syncing.add(key);
    notifyListeners();
    try {
      return await f();
    } on NetworkException {
      return null; // без связи — остаёмся на сохранённом
    } finally {
      syncing.remove(key);
      notifyListeners();
    }
  }

  /// Сверить всё главное: поставщики, корзина, заказы, долги, открытые каталоги.
  Future<void> syncAll() async {
    await load();
    await outbox.flush();
    await Future.wait([syncSuppliers(), syncCart(), syncOrders(), syncDebts()]);
    // Каталоги всех поставщиков: без связи можно будет и смотреть, и искать, и собирать корзину
    for (final s in suppliers) {
      await syncCatalog(s['id'] as String);
    }
  }

  Future<void> syncSuppliers() => _guard('suppliers', () async {
        final r = await _api.get('/shop/suppliers');
        suppliers = _l(r['suppliers']);
        await _store.write('shop.suppliers', {'suppliers': suppliers});
      });

  Future<void> syncCatalog(String supplierId) => _guard('catalog.$supplierId', () async {
        final old = catalogs[supplierId];
        final since = old?.serverTime;
        final cat = old ?? Catalog(supplier: suppliers.firstWhere((s) => s['id'] == supplierId, orElse: () => {'id': supplierId, 'name': ''}), products: {}, categories: [], promotions: [], favoriteIds: {});
        String? cursor;
        String? serverTime;
        var first = true;
        do {
          final r = await _api.get('/shop/suppliers/$supplierId/catalog', query: {'limit': '200', 'since': since, 'cursor': cursor});
          serverTime ??= r['serverTime'] as String?;
          cat.apply(r, first: first, delta: since != null);
          cursor = r['nextCursor'] as String?;
          first = false;
        } while (cursor != null);
        cat.serverTime = serverTime;
        catalogs[supplierId] = cat;
        await _store.write('shop.catalog.$supplierId', cat.toJson());
      });

  Future<void> syncCart() => _guard('cart', () async {
        // Пока на телефоне есть неотправленные количества, сервер не знает итога — ждём очередь
        if (outbox.pendingFor('/shop/cart').any((i) => !i.failed)) return;
        _acceptCarts(await _api.get('/shop/cart'));
      });

  void _acceptCarts(J r) {
    serverCarts = _l(r['carts']);
    if (r['checkoutDefaults'] != null) checkoutDefaults = _m(r['checkoutDefaults']);
    unawaited(_store.write('shop.cart', {'carts': serverCarts, 'checkoutDefaults': checkoutDefaults}));
  }

  Future<void> syncOrders() => _guard('orders', () async {
        final r = await _api.get('/shop/orders', query: {'since': ordersServerTime, 'limit': '100'});
        final changed = _l(r['orders']);
        if (ordersServerTime == null) {
          orders = changed;
        } else {
          final byId = {for (final o in orders) o['id'] as String: o};
          for (final o in changed) {
            byId[o['id'] as String] = o;
            orderDetails.remove(o['id']); // подробности устарели
          }
          orders = byId.values.toList()..sort((a, b) => '${b['placedAt']}'.compareTo('${a['placedAt']}'));
        }
        ordersServerTime = r['serverTime'] as String?;
        activeCount = (r['activeCount'] as num?)?.toInt() ?? activeCount;
        await _store.write('shop.orders', {'orders': orders, 'serverTime': ordersServerTime, 'activeCount': activeCount});
      });

  Future<J?> order(String id, {bool refresh = true}) async {
    if (!orderDetails.containsKey(id)) {
      final saved = await _store.read('shop.order.$id');
      if (saved != null) orderDetails[id] = saved;
    }
    if (refresh) {
      await _guard('order.$id', () async {
        final r = await _api.get('/shop/orders/$id');
        _acceptOrder(_m(r['order']));
      });
    }
    return orderDetails[id];
  }

  void _acceptOrder(J o) {
    final id = o['id'] as String;
    orderDetails[id] = o;
    unawaited(_store.write('shop.order.$id', o));
    final i = orders.indexWhere((x) => x['id'] == id);
    final summary = {for (final k in ['id', 'number', 'status', 'statusText', 'closed', 'supplierId', 'supplierName', 'total', 'itemsCount', 'paymentMethod', 'deliveryDate', 'placedAt', 'updatedAt', 'mark']) k: o[k]};
    if (i >= 0) {
      orders[i] = summary;
    } else {
      orders.insert(0, summary);
    }
    unawaited(_store.write('shop.orders', {'orders': orders, 'serverTime': ordersServerTime, 'activeCount': activeCount}));
  }

  Future<void> syncDebts() => _guard('debts', () async {
        try {
          debts = await _api.get('/shop/debts', query: {'entries': '30'});
          debtsForbidden = false;
          await _store.write('shop.debts', debts!);
        } on ApiException catch (e) {
          if (e.code == 'owner_only') debtsForbidden = true;
        }
      });

  // ───────── Корзина ─────────

  /// Количество единицы в корзине, как его видит человек (с учётом неотправленного).
  num cartQty(String unitId) {
    if (localQty.containsKey(unitId)) return localQty[unitId]!;
    for (final c in serverCarts) {
      for (final i in _l(c['items'])) {
        if (i['unitId'] == unitId) return _n(i['qty']);
      }
    }
    return 0;
  }

  Future<void> setQty(String supplierId, String unitId, num qty, {required String label}) async {
    localQty[unitId] = qty;
    await _store.write('shop.localQty', localQty);
    notifyListeners();
    await outbox.add(
      method: 'PUT',
      path: '/shop/cart',
      label: label,
      body: {'items': [{'supplierId': supplierId, 'unitId': unitId, 'qty': qty}]},
      coalesceKey: 'cart:$unitId',
    );
  }

  /// Корзины по поставщикам: серверные строки + то, что положено без связи (по каталогу).
  List<CartGroup> carts() {
    final groups = <String, CartGroup>{};
    final seen = <String>{};
    for (final c in serverCarts) {
      final sid = c['supplierId'] as String;
      final lines = <CartLine>[];
      for (final i in _l(c['items'])) {
        final uid = i['unitId'] as String;
        seen.add(uid);
        final q = localQty[uid] ?? _n(i['qty']);
        if (q <= 0) continue;
        lines.add(CartLine(
          supplierId: sid,
          unitId: uid,
          name: '${i['name']}',
          unitLabel: '${i['unitLabel']}',
          price: _n(i['price']),
          qty: q,
          photo: i['photo'] as String?,
          available: i['available'] as num?,
          minOrderQty: _n(i['minOrderQty']),
          fraction: i['fraction'] == true,
          pending: localQty.containsKey(uid),
          serverItemId: i['id'] as String?,
          note: i['unavailable'] == true ? 'unavailable' : (i['priceChanged'] == true ? 'priceChanged' : null),
        ));
      }
      groups[sid] = CartGroup(sid, '${c['supplierName']}', lines, c);
    }
    localQty.forEach((uid, q) {
      if (seen.contains(uid) || q <= 0) return;
      for (final e in catalogs.entries) {
        final u = e.value.unit(uid);
        if (u == null) continue;
        final p = _m(u['product']);
        final g = groups.putIfAbsent(e.key, () => CartGroup(e.key, '${e.value.supplier['name']}', [], null));
        g.lines.add(CartLine(
          supplierId: e.key,
          unitId: uid,
          name: '${p['name']}',
          unitLabel: '${u['label']}',
          price: _n(u['price']),
          qty: q,
          photo: (p['photos'] as List?)?.firstOrNull as String?,
          available: u['available'] as num?,
          minOrderQty: _n(u['minOrderQty']),
          fraction: u['fraction'] == true,
          pending: true,
        ));
        break;
      }
    });
    return groups.values.where((g) => g.lines.isNotEmpty).toList();
  }

  int get cartCount => carts().fold(0, (s, g) => s + g.lines.length);

  /// Оформить заказ. Ключ повтора создаётся сейчас: даже если ответ потеряется, второго заказа не будет.
  Future<void> checkout(String supplierId, String supplierName, J form, {required String label}) async {
    await outbox.add(method: 'POST', path: '/shop/orders', label: label, body: {'supplierId': supplierId, ...form}, idempotent: true);
  }

  /// Заказы, которые ждут отправки (для списка заказов).
  List<OutboxItem> get pendingOrders => outbox.pendingFor('/shop/orders').where((i) => i.method == 'POST' && i.path == '/shop/orders').toList();

  Future<void> cancelOrder(String id, String reason, {required String label}) =>
      outbox.add(method: 'POST', path: '/shop/orders/$id/cancel', label: label, body: {'reason': reason}, idempotent: true);

  Future<void> repeatOrder(String id, {required String label}) =>
      outbox.add(method: 'POST', path: '/shop/orders/$id/repeat', label: label, idempotent: true);

  Future<void> toggleFavorite(String supplierId, String productId) async {
    final c = catalogs[supplierId];
    if (c == null) return;
    final on = !c.favoriteIds.contains(productId);
    on ? c.favoriteIds.add(productId) : c.favoriteIds.remove(productId);
    unawaited(_store.write('shop.catalog.$supplierId', c.toJson()));
    notifyListeners();
    await outbox.add(method: on ? 'PUT' : 'DELETE', path: '/shop/favorites/$productId', label: 'fav', coalesceKey: 'fav:$productId');
  }

  // ───────── Ответы очереди ─────────

  void _onResult(OutboxItem item, J res) {
    if (item.path == '/shop/cart') {
      final body = _m(item.body);
      for (final i in _l(body['items'])) {
        final uid = i['unitId'] as String;
        // Пока есть ещё неотправленное количество этой единицы — оставляем местное
        if (!outbox.items.any((x) => x.coalesceKey == 'cart:$uid')) localQty.remove(uid);
      }
      unawaited(_store.write('shop.localQty', localQty));
      _acceptCarts(res);
    } else if (item.path == '/shop/orders' && res['order'] != null) {
      final o = _m(res['order']);
      for (final i in _l(o['items'])) {
        localQty.remove(i['unitId']);
      }
      _acceptOrder(o);
      // Корзина этого поставщика ушла в заказ; точное состояние придёт следующей сверкой
      serverCarts = serverCarts.where((c) => c['supplierId'] != o['supplierId'] && c['supplierId'] != _m(item.body)['supplierId']).toList();
      unawaited(_store.write('shop.cart', {'carts': serverCarts, 'checkoutDefaults': checkoutDefaults}));
      unawaited(syncCart());
    } else if (item.path.endsWith('/cancel') && res['order'] != null) {
      _acceptOrder(_m(res['order']));
    } else if (item.path.endsWith('/repeat') && res['carts'] != null) {
      _acceptCarts(res);
    }
    notifyListeners();
  }

  void _onRejected(OutboxItem item, ApiException e) {
    if (e.code == 'cart_changed' && e.data['carts'] is List) {
      final fresh = _l(e.data['carts']);
      final ids = fresh.map((c) => c['supplierId']).toSet();
      serverCarts = [...serverCarts.where((c) => !ids.contains(c['supplierId'])), ...fresh];
      unawaited(_store.write('shop.cart', {'carts': serverCarts, 'checkoutDefaults': checkoutDefaults}));
    }
    if (item.path == '/shop/cart') {
      // Сервер не принял количество — показываем то, что у него
      final body = _m(item.body);
      for (final i in _l(body['items'])) {
        localQty.remove(i['unitId']);
      }
      unawaited(outbox.remove(item.id));
      unawaited(syncCart());
    }
    notifyListeners();
  }

  Future<void> clear() async {
    suppliers = [];
    catalogs.clear();
    serverCarts = [];
    orders = [];
    orderDetails.clear();
    debts = null;
    localQty.clear();
    ordersServerTime = null;
    loaded = false;
    notifyListeners();
  }

  static String newKey() => const Uuid().v4();
}
