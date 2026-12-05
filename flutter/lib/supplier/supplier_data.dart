import 'dart:async';

import 'package:flutter/foundation.dart';

import '../core/api.dart';
import '../core/local_store.dart';
import '../core/outbox.dart';

typedef J = Map<String, dynamic>;
J _m(Object? o) => (o as Map).cast<String, dynamic>();
List<J> _l(Object? o) => ((o as List?) ?? const []).map(_m).toList();
num _n(Object? o) => (o as num?) ?? 0;

const _target = {'accept': 'ACCEPTED', 'assemble': 'ASSEMBLING', 'ready': 'READY', 'reject': 'REJECTED', 'cancel': 'CANCELLED_BY_SUPPLIER'};
const closedStatuses = {'COMPLETED', 'PARTIALLY_ACCEPTED', 'NOT_DELIVERED', 'REJECTED', 'CANCELLED_BY_SHOP', 'CANCELLED_BY_SUPPLIER'};

/// Заказ для экрана: ответ сервера плюс решения, которые приняты на телефоне и ещё не отправлены.
class OrderView {
  OrderView(this.o, {this.localStatus, this.localCourier, this.courierChanged = false, this.error});
  final J o;
  final String? localStatus;
  final J? localCourier;
  final bool courierChanged;
  final String? error;

  String get id => o['id'] as String;
  bool get waiting => localStatus != null || courierChanged;
  String get status => localStatus ?? '${o['status']}';
  J? get courier => courierChanged ? localCourier : (o['courier'] == null ? null : _m(o['courier']));
  bool get closed => closedStatuses.contains(status);
  J get shop => _m(o['shop']);
  num get total => _n(o['total']);
  bool get skipAssembly => (o['can'] as Map?)?['skipAssembly'] == true;

  // Кнопки: пока решение ждёт отправки, считаем их от нового статуса теми же правилами, что сервер
  bool _c(String k) => (o['can'] as Map?)?[k] == true;
  bool get canAccept => waiting ? status == 'PLACED' : _c('accept');
  bool get canReject => waiting ? status == 'PLACED' : _c('reject');
  bool get canAssemble => waiting ? status == 'ACCEPTED' : _c('assemble');
  bool get canReady => waiting ? (status == 'ACCEPTED' || status == 'ASSEMBLING') : _c('ready');
  bool get canCancel => waiting ? const {'ACCEPTED', 'ASSEMBLING', 'READY', 'ASSIGNED'}.contains(status) : _c('cancel');
  bool get canAssign => waiting ? const {'READY', 'ASSIGNED'}.contains(status) : _c('assignCourier');
  bool get canDecideCancel => !waiting && _c('decideCancelRequest');
  bool get canResolveProblem => !waiting && _c('resolveProblem');
}

/// Данные поставщика на телефоне: заказы, товары с остатками, магазины с долгами, касса.
/// Экраны читают сохранённое, решения идут через очередь и уходят, когда есть связь.
class SupplierData extends ChangeNotifier {
  SupplierData(this._api, this._store, this.outbox) {
    outbox.addListener(notifyListeners);
    outbox.onResult(_onResult);
  }

  final ApiClient _api;
  final LocalStore _store;
  final Outbox outbox;

  List<J> orders = []; // активные
  List<J> closed = []; // первая страница истории
  J counts = {};
  List<J> couriers = [];
  final Map<String, J> orderDetails = {};
  final Map<String, J> products = {};
  List<J> categories = [];
  String? productsTime;
  List<J> shops = [];
  J shopsSummary = {};
  final Map<String, J> shopDetails = {};
  J? cash;
  J? today;
  bool loaded = false;
  bool syncing = false;
  String? blocked; // раздел закрыт: текст сервера

  Future<void> load() async {
    if (loaded) return;
    final o = await _store.read('supplier.orders');
    orders = _l(o?['orders']);
    closed = _l(o?['closed']);
    counts = o?['counts'] == null ? {} : _m(o!['counts']);
    couriers = _l(o?['couriers']);
    final p = await _store.read('supplier.products');
    for (final x in _l(p?['products'])) {
      products[x['id'] as String] = x;
    }
    categories = _l(p?['categories']);
    productsTime = p?['serverTime'] as String?;
    final s = await _store.read('supplier.shops');
    shops = _l(s?['shops']);
    shopsSummary = s?['summary'] == null ? {} : _m(s!['summary']);
    cash = await _store.read('supplier.cash');
    today = await _store.read('supplier.today');
    loaded = true;
    notifyListeners();
  }

  Future<void> _saveOrders() => _store.write('supplier.orders', {'orders': orders, 'closed': closed, 'counts': counts, 'couriers': couriers});
  Future<void> _saveProducts() => _store.write('supplier.products', {'products': products.values.toList(), 'categories': categories, 'serverTime': productsTime});
  Future<void> _saveShops() => _store.write('supplier.shops', {'shops': shops, 'summary': shopsSummary});

  /// Отправить очередь и забрать свежее. Без связи остаётся сохранённое.
  Future<void> sync() async {
    await load();
    if (syncing) return;
    syncing = true;
    notifyListeners();
    try {
      await outbox.flush();
      await syncOrders();
      await Future.wait([syncShops(), syncCash(), syncToday()]);
      await syncProducts();
      blocked = null;
      await _prefetch();
    } on NetworkException {
      // нет связи — работаем с сохранённым
    } on ApiException catch (e) {
      if (e.status == 403) blocked = e.message;
    } finally {
      syncing = false;
      notifyListeners();
    }
  }

  /// Заранее сохраняем состав активных заказов и расчёты магазинов с долгом,
  /// чтобы без связи открывалось всё, а не только то, что уже смотрели.
  Future<void> _prefetch() async {
    var left = 40;
    for (final o in List<J>.of(orders)) {
      if (left == 0) break;
      final id = o['id'] as String;
      final have = orderDetails[id] ?? await _store.read('supplier.order.$id');
      if (have != null && have['updatedAt'] == o['updatedAt']) {
        orderDetails[id] = have;
        continue;
      }
      left--;
      await order(id);
    }
    left = 30;
    for (final sh in List<J>.of(shops)) {
      if (left == 0) break;
      final id = sh['id'] as String;
      if (_n(sh['balance']) == 0) continue;
      final have = shopDetails[id] ?? await _store.read('supplier.shop.$id');
      if (have != null && _n((have['account'] as Map?)?['balance']) == _n(sh['balance'])) {
        shopDetails[id] = have;
        continue;
      }
      left--;
      await shop(id);
    }
  }

  Future<void> syncOrders() async {
    final all = <J>[];
    String? cursor;
    do {
      final r = await _api.get('/supplier/orders', query: {'filter': 'active', 'limit': '100', 'cursor': cursor});
      all.addAll(_l(r['orders']));
      if (cursor == null) {
        counts = r['counts'] == null ? counts : _m(r['counts']);
        if (r['couriers'] != null) couriers = _l(r['couriers']);
      }
      cursor = r['nextCursor'] as String?;
    } while (cursor != null);
    orders = all;
    final c = await _api.get('/supplier/orders', query: {'filter': 'closed', 'limit': '40'});
    closed = _l(c['orders']);
    await _saveOrders();
    notifyListeners();
  }

  Future<void> syncProducts() async {
    final since = productsTime;
    String? cursor;
    String? time;
    do {
      final r = await _api.get('/supplier/products', query: {'limit': '300', 'since': since, 'cursor': cursor});
      time ??= r['serverTime'] as String?;
      for (final p in _l(r['products'])) {
        p['archived'] == true ? products.remove(p['id']) : products[p['id'] as String] = p;
      }
      if (r['categories'] != null) categories = _l(r['categories']);
      cursor = r['nextCursor'] as String?;
    } while (cursor != null);
    productsTime = time;
    await _saveProducts();
    notifyListeners();
  }

  /// Товар, который вернул сервер после создания или изменения.
  Future<void> acceptProduct(J p) async {
    p['archived'] == true ? products.remove(p['id']) : products[p['id'] as String] = p;
    await _saveProducts();
    notifyListeners();
  }

  Future<void> syncShops() async {
    final r = await _api.get('/supplier/shops');
    shops = _l(r['shops']);
    shopsSummary = r['summary'] == null ? {} : _m(r['summary']);
    await _saveShops();
    notifyListeners();
  }

  Future<void> syncCash() async {
    cash = await _api.get('/supplier/cash');
    await _store.write('supplier.cash', cash!);
    notifyListeners();
  }

  Future<void> syncToday() async {
    final r = await _api.get('/supplier/reports', query: {'period': 'day'});
    today = {'turnover': _m(r['sales'])['turnover'], 'orders': _m(r['sales'])['orders'], 'placed': _m(r['sales'])['placed']};
    await _store.write('supplier.today', today!);
    notifyListeners();
  }

  /// Заказ целиком. Сначала сохранённый, потом свежий, если есть связь.
  Future<J?> order(String id, {bool refresh = true}) async {
    if (!orderDetails.containsKey(id)) {
      final saved = await _store.read('supplier.order.$id');
      if (saved != null) orderDetails[id] = saved;
    }
    if (refresh) {
      try {
        _acceptOrder(_m((await _api.get('/supplier/orders/$id'))['order']));
      } on NetworkException {
        // остаёмся на сохранённом
      } on ApiException {
        // заказ недоступен — показываем, что есть
      }
    }
    notifyListeners();
    return orderDetails[id];
  }

  Future<J?> shop(String id, {bool refresh = true}) async {
    if (!shopDetails.containsKey(id)) {
      final saved = await _store.read('supplier.shop.$id');
      if (saved != null) shopDetails[id] = saved;
    }
    if (refresh) {
      try {
        _acceptShop(_m((await _api.get('/supplier/shops/$id'))['shop']));
      } on NetworkException {
        // остаёмся на сохранённом
      } on ApiException {
        // нет доступа
      }
    }
    notifyListeners();
    return shopDetails[id];
  }

  void _acceptOrder(J o) {
    final id = o['id'] as String;
    orderDetails[id] = o;
    unawaited(_store.write('supplier.order.$id', o));
    final summary = {...o}..removeWhere((k, _) => const {'items', 'events', 'payment', 'receipt'}.contains(k));
    final old = [...orders, ...closed].where((x) => x['id'] == id).firstOrNull;
    if (old != null) {
      summary['shopDebt'] = old['shopDebt'];
      summary['overLimit'] = old['overLimit'];
    }
    orders.removeWhere((x) => x['id'] == id);
    closed.removeWhere((x) => x['id'] == id);
    (o['closed'] == true ? closed : orders).insert(0, summary);
    orders.sort((a, b) => '${b['placedAt']}'.compareTo('${a['placedAt']}'));
    counts = {'placed': orders.where((x) => x['status'] == 'PLACED').length, 'active': orders.length};
    unawaited(_saveOrders());
  }

  void _acceptShop(J s) {
    final id = s['id'] as String;
    shopDetails[id] = s;
    unawaited(_store.write('supplier.shop.$id', s));
  }

  // ───────── Заказы: чтение ─────────

  OrderView view(J o) {
    final id = o['id'] as String;
    String? status;
    J? courier;
    var courierChanged = false;
    String? error;
    for (final i in outbox.pendingFor('/supplier/orders/$id/')) {
      if (i.failed) {
        error = i.error;
        continue;
      }
      final body = i.body == null ? <String, dynamic>{} : _m(i.body);
      if (i.path.endsWith('/status')) {
        status = _target[body['action']];
      } else if (i.path.endsWith('/courier')) {
        courierChanged = true;
        final cid = body['courierId'];
        courier = cid == null ? null : couriers.where((c) => c['id'] == cid).firstOrNull;
        final cur = status ?? '${o['status']}';
        if (cid != null && (body['makeReady'] == true || cur == 'READY')) status = 'ASSIGNED';
        if (cid == null && cur == 'ASSIGNED') status = 'READY';
      } else if (i.path.endsWith('/cancel-request') || i.path.endsWith('/problem')) {
        status ??= '${o['status']}';
      }
    }
    return OrderView(o, localStatus: status, localCourier: courier, courierChanged: courierChanged, error: error);
  }

  List<OrderView> get active => orders.map(view).where((v) => !v.closed).toList();
  List<OrderView> byStatus(Set<String> s) => active.where((v) => s.contains(v.status)).toList();
  int get newCount => byStatus(const {'PLACED'}).length;
  int get attentionCount => active.where((v) => v.status == 'NEEDS_CONFIRMATION' || v.status == 'DELIVERY_PROBLEM').length;

  OrderView? findOrder(String id) {
    final d = orderDetails[id];
    final s = [...orders, ...closed].where((x) => x['id'] == id).firstOrNull;
    if (d == null && s == null) return null;
    // Подробности могут быть старее списка: статус и кнопки берём из более свежего
    final base = d == null ? s! : (s == null || '${d['updatedAt']}'.compareTo('${s['updatedAt']}') >= 0 ? d : {...d, ...s});
    return view(base);
  }

  // ───────── Заказы: действия ─────────

  Future<void> _dropFailed(String prefix) async {
    for (final i in outbox.pendingFor(prefix).where((i) => i.failed).toList()) {
      await outbox.remove(i.id);
    }
  }

  Future<void> setStatus(String id, String action, {String? reason, required String label}) async {
    await _dropFailed('/supplier/orders/$id/');
    await outbox.add(method: 'POST', path: '/supplier/orders/$id/status', label: label, body: {'action': action, if (reason != null && reason.isNotEmpty) 'reason': reason});
  }

  Future<void> assignCourier(String id, String? courierId, {bool makeReady = false, required String label}) async {
    await _dropFailed('/supplier/orders/$id/');
    await outbox.add(method: 'PUT', path: '/supplier/orders/$id/courier', label: label, body: {'courierId': courierId, if (makeReady) 'makeReady': true}, coalesceKey: makeReady ? null : 'courier:$id');
  }

  Future<void> decideCancel(String id, bool approve, {String? comment, required String label}) =>
      outbox.add(method: 'POST', path: '/supplier/orders/$id/cancel-request', label: label, idempotent: true, body: {'approve': approve, if (comment != null && comment.isNotEmpty) 'comment': comment});

  Future<void> resolveProblem(String id, String resolution, {String? comment, required String label}) =>
      outbox.add(method: 'POST', path: '/supplier/orders/$id/problem', label: label, idempotent: true, body: {'resolution': resolution, if (comment != null && comment.isNotEmpty) 'comment': comment});

  // ───────── Склад ─────────

  List<J> get productList => products.values.toList()..sort((a, b) => '${a['name']}'.toLowerCase().compareTo('${b['name']}'.toLowerCase()));

  /// Изменение остатка единицы, которое ещё не ушло (приход +, списание −).
  num pendingStock(String unitId) {
    num d = 0;
    for (final i in outbox.pendingFor('/supplier/units/$unitId/stock').where((i) => !i.failed)) {
      final b = _m(i.body);
      d += b['type'] == 'WRITE_OFF' ? -_n(b['qty']) : _n(b['qty']);
    }
    return d;
  }

  /// Цена, заданная на телефоне и ещё не отправленная.
  num? pendingPrice(String unitId) {
    for (final i in outbox.items.where((i) => !i.failed && i.coalesceKey == 'price:$unitId')) {
      return _m(i.body)['price'] as num?;
    }
    return null;
  }

  /// Единицы, у которых остаток на исходе (с учётом неотправленного).
  List<(J product, J unit)> get lowStock {
    final out = <(J, J)>[];
    for (final p in productList) {
      for (final u in _l(p['units'])) {
        final thr = u['lowStockThreshold'] as num?;
        if (u['baseUnitId'] != null || thr == null || thr <= 0) continue;
        if (_n(u['available']) + pendingStock(u['id'] as String) <= thr) out.add((p, u));
      }
    }
    return out;
  }

  Future<void> stock(String unitId, String type, num qty, {String? reason, required String label}) => outbox.add(
        method: 'POST',
        path: '/supplier/units/$unitId/stock',
        label: label,
        idempotent: true,
        body: {'type': type, 'qty': qty, if (reason != null && reason.isNotEmpty) 'reason': reason},
      );

  Future<void> setPrice(String unitId, num price, {required String label}) =>
      outbox.add(method: 'PUT', path: '/supplier/units/$unitId', label: label, body: {'price': price}, coalesceKey: 'price:$unitId');

  // ───────── Магазины и касса ─────────

  /// Оплаты долга, записанные на телефоне и ещё не отправленные.
  num pendingPayments(String shopId) {
    num s = 0;
    for (final i in outbox.pendingFor('/supplier/shops/$shopId/payments').where((i) => !i.failed)) {
      s += _n(_m(i.body)['amount']);
    }
    return s;
  }

  num balance(J shop) => _n(shop['balance'] ?? (shop['account'] as Map?)?['balance']) - pendingPayments(shop['id'] as String);

  Future<void> payment(String shopId, num amount, String method, {String? comment, required String label}) => outbox.add(
        method: 'POST',
        path: '/supplier/shops/$shopId/payments',
        label: label,
        idempotent: true,
        body: {'amount': amount, 'method': method, if (comment != null && comment.isNotEmpty) 'comment': comment},
      );

  num pendingHandover(String courierId) {
    num s = 0;
    for (final i in outbox.pendingFor('/supplier/cash/handovers').where((i) => !i.failed)) {
      final b = _m(i.body);
      if (b['courierId'] == courierId) s += _n(b['amount']);
    }
    return s;
  }

  Future<void> handover(String courierId, num amount, {String? comment, required String label}) => outbox.add(
        method: 'POST',
        path: '/supplier/cash/handovers',
        label: label,
        idempotent: true,
        body: {'courierId': courierId, 'amount': amount, if (comment != null && comment.isNotEmpty) 'comment': comment},
      );

  // ───────── Ответы очереди ─────────

  void _onResult(OutboxItem item, J res) {
    if (!item.path.startsWith('/supplier/')) return;
    if (res['order'] != null) _acceptOrder(_m(res['order']));
    if (res['product'] != null) {
      final p = _m(res['product']);
      products[p['id'] as String] = p;
      unawaited(_saveProducts());
    }
    if (res['shop'] != null) {
      final s = _m(res['shop']);
      _acceptShop(s);
      final i = shops.indexWhere((x) => x['id'] == s['id']);
      if (i >= 0) shops[i] = {...shops[i], 'balance': _m(s['account'])['balance']};
      unawaited(_saveShops());
    }
    if (res['couriers'] != null && res['totalOnHand'] != null) {
      cash = {'totalOnHand': res['totalOnHand'], 'couriers': res['couriers']};
      unawaited(_store.write('supplier.cash', cash!));
    }
    notifyListeners();
    // Очередь опустела — забрать точные итоги (долги, счётчики, выручку)
    if (!outbox.items.any((i) => !i.failed && i.path.startsWith('/supplier/'))) unawaited(sync());
  }

  Future<void> clear() async {
    orders = [];
    closed = [];
    counts = {};
    couriers = [];
    orderDetails.clear();
    products.clear();
    categories = [];
    productsTime = null;
    shops = [];
    shopsSummary = {};
    shopDetails.clear();
    cash = null;
    today = null;
    loaded = false;
    blocked = null;
    for (final k in ['supplier.orders', 'supplier.products', 'supplier.shops', 'supplier.cash', 'supplier.today']) {
      await _store.remove(k);
    }
    notifyListeners();
  }
}
