import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import 'api.dart';
import 'local_store.dart';

/// Действие, которое ждёт отправки на сервер. Хранится на телефоне и переживает
/// перезапуск приложения. idempotencyKey создаётся один раз, когда человек нажал кнопку,
/// поэтому повтор после обрыва связи не создаст второй заказ или второй приход.
class OutboxItem {
  OutboxItem({
    required this.id,
    required this.method,
    required this.path,
    required this.label,
    this.body,
    this.idempotencyKey,
    this.coalesceKey,
    required this.createdAt,
    this.attempts = 0,
    this.error,
  });

  final String id;
  final String method;
  final String path;
  final Object? body;
  final String? idempotencyKey;

  /// Действия с одинаковым ключом заменяют друг друга (например, количество товара в корзине:
  /// важно только последнее).
  final String? coalesceKey;

  /// Что показать человеку: «Заказ у «Поставщик»», «Приход 24 шт».
  final String label;
  final DateTime createdAt;
  int attempts;

  /// Сервер отказал (не связь, а правила): действие не отправится само, человек решает, что делать.
  String? error;

  bool get failed => error != null;

  Map<String, dynamic> toJson() => {
        'id': id,
        'method': method,
        'path': path,
        'body': body,
        'idempotencyKey': idempotencyKey,
        'coalesceKey': coalesceKey,
        'label': label,
        'createdAt': createdAt.toIso8601String(),
        'attempts': attempts,
        'error': error,
      };

  factory OutboxItem.fromJson(Map<String, dynamic> j) => OutboxItem(
        id: j['id'] as String,
        method: j['method'] as String,
        path: j['path'] as String,
        body: j['body'],
        idempotencyKey: j['idempotencyKey'] as String?,
        coalesceKey: j['coalesceKey'] as String?,
        label: j['label'] as String,
        createdAt: DateTime.parse(j['createdAt'] as String),
        attempts: (j['attempts'] as num?)?.toInt() ?? 0,
        error: j['error'] as String?,
      );
}

/// Ответ сервера на отправленное действие — экраны обновляют по нему свои данные.
typedef OutboxResult = void Function(OutboxItem item, Map<String, dynamic> response);

/// Очередь действий: отправляет по порядку, пока есть связь. Обрыв связи или занятый сервер —
/// остановиться и попробовать позже; отказ по правилам (4xx) — пометить действие ошибкой
/// и идти дальше, чтобы одно отклонённое действие не держало остальные.
class Outbox extends ChangeNotifier {
  Outbox(this._store, this._api);

  static const _key = 'outbox';
  final LocalStore _store;
  final ApiClient _api;
  final _items = <OutboxItem>[];
  final _listeners = <OutboxResult>[];
  final _rejected = <void Function(OutboxItem item, ApiException e)>[];
  bool _flushing = false;
  bool _loaded = false;

  List<OutboxItem> get items => List.unmodifiable(_items);
  int get pendingCount => _items.where((i) => !i.failed).length;
  int get failedCount => _items.where((i) => i.failed).length;
  bool get flushing => _flushing;

  void onResult(OutboxResult cb) => _listeners.add(cb);

  /// Сервер отказал по правилам (например 409 cart_changed): экран может обновить данные из ответа.
  void onRejected(void Function(OutboxItem item, ApiException e) cb) => _rejected.add(cb);

  /// Действия, которые ещё не отправлены (для показа «ждёт отправки» на экранах).
  Iterable<OutboxItem> pendingFor(String pathPrefix) => _items.where((i) => i.path.startsWith(pathPrefix));

  Future<void> load() async {
    if (_loaded) return;
    final j = await _store.read(_key);
    _items
      ..clear()
      ..addAll(((j?['items'] as List?) ?? []).map((e) => OutboxItem.fromJson((e as Map).cast<String, dynamic>())));
    _loaded = true;
    notifyListeners();
  }

  Future<void> _save() => _store.write(_key, {'items': _items.map((i) => i.toJson()).toList()});

  Future<OutboxItem> add({
    required String method,
    required String path,
    required String label,
    Object? body,
    bool idempotent = false,
    String? coalesceKey,
  }) async {
    await load();
    if (coalesceKey != null) _items.removeWhere((i) => i.coalesceKey == coalesceKey && !i.failed);
    final item = OutboxItem(
      id: const Uuid().v4(),
      method: method,
      path: path,
      body: body,
      label: label,
      idempotencyKey: idempotent ? const Uuid().v4() : null,
      coalesceKey: coalesceKey,
      createdAt: DateTime.now(),
    );
    _items.add(item);
    await _save();
    notifyListeners();
    unawaited(flush());
    return item;
  }

  Future<void> remove(String id) async {
    _items.removeWhere((i) => i.id == id);
    await _save();
    notifyListeners();
  }

  /// Повторить отклонённое действие (человек что-то поправил или просто «Ещё раз»).
  Future<void> retry(String id) async {
    for (final i in _items) {
      if (i.id == id) i.error = null;
    }
    await _save();
    notifyListeners();
    await flush();
  }

  /// Отправить всё, что можно. Возвращает true, если очередь пуста или остались только отклонённые.
  /// Если отправка уже идёт, ждём её: она подхватит и новые действия.
  Future<bool> flush() => _running ??= _run().whenComplete(() => _running = null);

  Future<bool>? _running;

  Future<bool> _run() async {
    await load();
    _flushing = true;
    notifyListeners();
    try {
      while (true) {
        final next = _items.where((i) => !i.failed).firstOrNull;
        if (next == null) return true;
        next.attempts++;
        try {
          final res = await _api.send(next.method, next.path, body: next.body, idempotencyKey: next.idempotencyKey);
          _items.remove(next);
          await _save();
          for (final l in _listeners) {
            l(next, res);
          }
        } on NetworkException {
          await _save();
          return false;
        } on ApiException catch (e) {
          if (e.retryable || e.status == 401) {
            await _save();
            return false;
          }
          final changes = e.data['changes'];
          next.error = changes is List && changes.isNotEmpty ? '${e.message}\n• ${changes.join('\n• ')}' : e.message;
          await _save();
          for (final l in _rejected) {
            l(next, e);
          }
        }
        notifyListeners();
      }
    } finally {
      _flushing = false;
      notifyListeners();
    }
  }

  Future<void> clear() async {
    _items.clear();
    await _store.remove(_key);
    notifyListeners();
  }
}
