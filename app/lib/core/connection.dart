import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';

import 'api.dart';

enum Link { online, offline }

/// Есть ли связь с сервером. Сеть на телефоне ещё не значит связь: мобильный интернет может
/// быть «подключён», но ничего не пропускать. Поэтому состояние меняют ответы сервера,
/// а без связи приложение само проверяет /health с растущей паузой (5 с … 1 мин).
class ConnectionMonitor extends ChangeNotifier {
  // ignore: prefer_initializing_formals
  ConnectionMonitor(this._api, {Connectivity? connectivity}) : _connectivity = connectivity {
    _api.onReachability = _report;
  }

  final ApiClient _api;
  final Connectivity? _connectivity;
  StreamSubscription<List<ConnectivityResult>>? _sub;
  Timer? _timer;
  int _failures = 0;
  Link _link = Link.online;
  DateTime? _lastOnline;
  final _restored = <VoidCallback>[];

  Link get link => _link;
  bool get online => _link == Link.online;
  DateTime? get lastOnline => _lastOnline;

  /// Связь вернулась: отправить очередь, обновить данные.
  void onRestored(VoidCallback cb) => _restored.add(cb);
  void offRestored(VoidCallback cb) => _restored.remove(cb);

  void start() {
    final c = _connectivity ?? Connectivity();
    _sub = c.onConnectivityChanged.listen((r) {
      if (r.every((x) => x == ConnectivityResult.none)) {
        _set(Link.offline);
      } else {
        // Сеть появилась или сменилась — сразу проверить сервер
        _failures = 0;
        unawaited(check());
      }
    });
    unawaited(check());
  }

  Future<bool> check() async {
    try {
      await _api.get('/health', timeout: const Duration(seconds: 10));
      return true;
    } on NetworkException {
      return false;
    } on ApiException {
      return true; // сервер ответил — связь есть
    }
  }

  void _report(bool reachable) => _set(reachable ? Link.online : Link.offline);

  void _set(Link next) {
    if (next == Link.online) {
      _lastOnline = DateTime.now();
      _failures = 0;
      _timer?.cancel();
      _timer = null;
    } else {
      _failures++;
      _schedule();
    }
    if (next == _link) return;
    _link = next;
    notifyListeners();
    if (next == Link.online) {
      for (final cb in _restored) {
        cb();
      }
    }
  }

  void _schedule() {
    if (_timer != null) return;
    final secs = [5, 10, 20, 40, 60][(_failures - 1).clamp(0, 4)];
    _timer = Timer(Duration(seconds: secs), () {
      _timer = null;
      unawaited(check());
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    _timer?.cancel();
    super.dispose();
  }
}
