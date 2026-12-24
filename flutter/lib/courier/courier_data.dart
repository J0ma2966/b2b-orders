import 'dart:async';

import 'package:flutter/foundation.dart';

import '../core/api.dart';
import '../core/local_store.dart';
import '../core/outbox.dart';

typedef J = Map<String, dynamic>;
J _m(Object? o) => (o as Map).cast<String, dynamic>();
List<J> _l(Object? o) => ((o as List?) ?? const []).map(_m).toList();
num _n(Object? o) => (o as num?) ?? 0;

/// Что доставщик сделал с заказом на телефоне, пока сервер об этом не знает.
enum LocalStep { none, started, problem, notDelivered, confirmed }

/// Доставка для экрана: ответ сервера плюс действия, которые ещё ждут отправки.
class DeliveryView {
  DeliveryView(this.d, this.step, this.error, this.confirmBody);
  final J d;
  final LocalStep step;

  /// Сервер отказал в действии (например, код магазина не подошёл) — показываем доставщику.
  final String? error;

  /// Приёмка, сохранённая на телефоне (количества и деньги), если она ещё не ушла.
  final J? confirmBody;

  String get id => d['id'] as String;
  bool get waiting => step != LocalStep.none;
  String get status => switch (step) {
        LocalStep.started => 'IN_TRANSIT',
        LocalStep.problem => 'DELIVERY_PROBLEM',
        LocalStep.notDelivered => 'NOT_DELIVERED',
        LocalStep.confirmed => 'COMPLETED',
        LocalStep.none => '${d['status']}',
      };

  /// Заказ закрыт на телефоне: приёмка или «не доставлен» уже сохранены.
  bool get doneHere => step == LocalStep.confirmed || step == LocalStep.notDelivered;
  J get _can => d['can'] == null ? {} : _m(d['can']);
  bool get canStart => step == LocalStep.none && _can['start'] == true;
  bool get canConfirm => step == LocalStep.started || (step == LocalStep.none && _can['confirm'] == true);
  bool get canProblem => canConfirm;
  bool get canNotDelivered => step == LocalStep.started || step == LocalStep.problem || (step == LocalStep.none && _can['notDelivered'] == true);
  List<J> get items => _l(d['items']);
  J get shop => _m(d['shop']);
  J? get account => d['account'] == null ? null : _m(d['account']);
  num get total => _n(d['total']);
}

/// Сумма по принятому: подарки (BONUS) бесплатны.
num acceptedTotal(List<J> items, Map<String, num> accepted) {
  num s = 0;
  for (final i in items) {
    if (i['kind'] == 'BONUS') continue;
    s += _n(i['price']) * (accepted[i['id']] ?? _n(i['qty']));
  }
  return (s * 100).round() / 100;
}

/// Можно ли оставить магазину долг — та же проверка, что на сервере, чтобы отказ не пришёл
/// уже после отъезда. Возвращает текст причины или null.
String? creditProblem(J? account, num total, num received) {
  if (account == null) return null;
  final before = _n(account['balance']);
  final after = before + total - received;
  if (after <= (before > 0 ? before : 0)) return null;
  if (account['creditAllowed'] != true) return 'Магазину не разрешена работа в долг: нужно получить всю сумму';
  if (account['overdue'] == true) return 'У магазина просрочен долг: нужно получить всю сумму заказа';
  final limit = account['creditLimit'] as num?;
  if (limit != null && after > limit) return 'Превышен лимит задолженности магазина';
  return null;
}

/// Данные доставщика на телефоне. Утром одним запросом сохраняется весь день; в дороге экраны
/// читают сохранённое, а «Выехал», приёмка и проблемы идут через очередь и уходят по порядку.
class CourierData extends ChangeNotifier {
  CourierData(this._api, this._store, this.outbox) {
    outbox.addListener(notifyListeners);
    outbox.onResult(_onResult);
  }

  final ApiClient _api;
  final LocalStore _store;
  final Outbox outbox;
  static const _prefix = '/courier/deliveries/';

  J? day;
  J? cash;
  List<J> history = [];
  String? historyCursor;
  bool loaded = false;
  bool syncing = false;
  bool notCourier = false;

  Future<void> load() async {
    if (loaded) return;
    day = await _store.read('courier.day');
    cash = await _store.read('courier.cash');
    final h = await _store.read('courier.history');
    history = _l(h?['deliveries']);
    historyCursor = h?['nextCursor'] as String?;
    loaded = true;
    notifyListeners();
  }

  /// Отправить очередь и забрать свежий день, кассу и историю. Без связи остаётся сохранённое.
  Future<void> sync() async {
    await load();
    if (syncing) return;
    syncing = true;
    notifyListeners();
    try {
      await outbox.flush();
      final d = await _api.get('/courier/deliveries');
      day = d;
      notCourier = false;
      await _store.write('courier.day', d);
      notifyListeners();
      final c = await _api.get('/courier/cash');
      cash = c;
      await _store.write('courier.cash', c);
      final h = await _api.get('/courier/history', query: {'limit': '30'});
      history = _l(h['deliveries']);
      historyCursor = h['nextCursor'] as String?;
      await _store.write('courier.history', h);
    } on NetworkException {
      // нет связи — работаем с сохранённым
    } on ApiException catch (e) {
      if (e.code == 'not_courier') notCourier = true;
    } finally {
      syncing = false;
      notifyListeners();
    }
  }

  Future<bool> moreHistory() async {
    if (historyCursor == null) return false;
    try {
      final h = await _api.get('/courier/history', query: {'limit': '30', 'cursor': historyCursor});
      history = [...history, ..._l(h['deliveries'])];
      historyCursor = h['nextCursor'] as String?;
      notifyListeners();
      return true;
    } on NetworkException {
      return false;
    }
  }

  // ───────── Чтение ─────────

  String _action(OutboxItem i) {
    final rest = i.path.substring(_prefix.length).split('/');
    if (rest.length < 2) return '';
    if (rest[1] == 'problem') return _m(i.body)['kind'] == 'not_delivered' ? 'not_delivered' : 'problem';
    return rest[1];
  }

  DeliveryView view(J d) {
    final id = d['id'] as String;
    var step = LocalStep.none;
    String? error;
    J? confirm;
    for (final i in outbox.pendingFor('$_prefix$id/')) {
      if (i.failed) {
        error = i.error;
        continue;
      }
      switch (_action(i)) {
        case 'start':
          if (step == LocalStep.none) step = LocalStep.started;
        case 'problem':
          step = LocalStep.problem;
        case 'not_delivered':
          step = LocalStep.notDelivered;
        case 'confirm':
          step = LocalStep.confirmed;
          confirm = _m(i.body);
      }
    }
    return DeliveryView(d, step, error, confirm);
  }

  List<DeliveryView> get today => _l(day?['today']).map(view).toList();
  List<DeliveryView> get later => _l(day?['later']).map(view).toList();

  /// Что ещё везти сегодня (без закрытых на телефоне).
  List<DeliveryView> get todo => today.where((v) => !v.doneHere).toList();
  List<DeliveryView> get doneWaiting => [...today, ...later].where((v) => v.doneHere).toList();

  DeliveryView? find(String id) {
    for (final d in [..._l(day?['today']), ..._l(day?['later'])]) {
      if (d['id'] == id) return view(d);
    }
    return null;
  }

  List<J> get replacements {
    final sent = outbox.pendingFor('/courier/replacements/').where((i) => !i.failed).map((i) => i.path.split('/')[3]).toSet();
    return _l(day?['replacements']).map((r) => {...r, 'waiting': sent.contains(r['id'])}).toList();
  }

  /// Наличные на руках с учётом приёмок, которые ещё не ушли на сервер.
  num get onHand {
    final base = _n((cash ?? (day?['cash'] == null ? null : _m(day!['cash'])))?['onHand']);
    num extra = 0;
    for (final v in doneWaiting) {
      final b = v.confirmBody;
      if (b != null && (b['method'] ?? 'CASH') == 'CASH') extra += _n(b['received']);
    }
    return base + extra;
  }

  // ───────── Действия ─────────

  /// Новая попытка заменяет прежний отказ по этому заказу: старое сообщение об ошибке больше не нужно.
  /// Свой порядок объезда (нужна связь): id заказов «Назначен» в нужной очерёдности.
  Future<bool> setRoute(List<String> orderIds) => _route(() => _api.put('/courier/route', {'orderIds': orderIds}));

  /// Вернуть порядок по расстоянию.
  Future<bool> resetRoute() => _route(() => _api.delete('/courier/route'));

  Future<bool> _route(Future<J> Function() call) async {
    try {
      final d = await call();
      day = d;
      await _store.write('courier.day', d);
      notifyListeners();
      return true;
    } on NetworkException {
      return false;
    } on ApiException {
      return false;
    }
  }

  Future<void> _dropFailed(String id) async {
    for (final i in outbox.pendingFor('$_prefix$id/').where((i) => i.failed).toList()) {
      await outbox.remove(i.id);
    }
  }

  Future<void> start(String id, {required String label}) async {
    await _dropFailed(id);
    await outbox.add(method: 'POST', path: '$_prefix$id/start', label: label);
  }

  /// Приёмка. QR магазина одноразовый, поэтому повтор после обрыва ничего не проведёт второй раз.
  Future<void> confirm(String id, {required List<J> items, required num received, required String method, required String qr, required String label}) async {
    await _dropFailed(id);
    await outbox.add(method: 'POST', path: '$_prefix$id/confirm', label: label, body: {'items': items, 'received': received, 'method': method, 'qr': qr});
  }

  Future<void> problem(String id, {required bool notDelivered, required String reason, String? note, required String label}) async {
    await _dropFailed(id);
    await outbox.add(
      method: 'POST',
      path: '$_prefix$id/problem',
      label: label,
      idempotent: true,
      body: {'kind': notDelivered ? 'not_delivered' : 'problem', 'reason': reason, if (note != null && note.isNotEmpty) 'note': note},
    );
  }

  Future<void> completeReplacement(String id, {String? comment, required String label}) => outbox.add(
        method: 'POST',
        path: '/courier/replacements/$id/complete',
        label: label,
        idempotent: true,
        body: {if (comment != null && comment.isNotEmpty) 'comment': comment},
      );

  void _onResult(OutboxItem item, J res) {
    if (!item.path.startsWith('/courier/')) return;
    final d = res['delivery'];
    if (d != null && day != null) {
      final fresh = _m(d);
      for (final k in ['today', 'later']) {
        final list = _l(day![k]);
        final i = list.indexWhere((x) => x['id'] == fresh['id']);
        if (i < 0) continue;
        // Закрытый заказ уходит из маршрута в историю
        fresh['closed'] == true ? list.removeAt(i) : list[i] = fresh;
        day![k] = list;
      }
      unawaited(_store.write('courier.day', day!));
    }
    if (res['replacements'] != null && day != null) {
      day!['replacements'] = res['replacements'];
      unawaited(_store.write('courier.day', day!));
    }
    notifyListeners();
    // Очередь опустела — забрать точное состояние (касса, история, порядок объезда)
    if (!outbox.items.any((i) => !i.failed && i.path.startsWith('/courier/'))) unawaited(sync());
  }

  Future<void> clear() async {
    day = null;
    cash = null;
    history = [];
    historyCursor = null;
    loaded = false;
    notCourier = false;
    for (final k in ['courier.day', 'courier.cash', 'courier.history']) {
      await _store.remove(k);
    }
    notifyListeners();
  }
}
