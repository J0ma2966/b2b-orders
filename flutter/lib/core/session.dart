import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'api.dart';
import 'local_store.dart';

/// Где лежит токен входа. На телефоне — защищённое хранилище (Keystore / Keychain).
abstract class TokenStore {
  Future<String?> read();
  Future<void> write(String? token);
}

class SecureTokenStore implements TokenStore {
  static const _key = 'api_token';
  final _s = const FlutterSecureStorage();
  @override
  Future<String?> read() => _s.read(key: _key);
  @override
  Future<void> write(String? token) => token == null ? _s.delete(key: _key) : _s.write(key: _key, value: token);
}

class MemoryTokenStore implements TokenStore {
  String? token;
  @override
  Future<String?> read() async => token;
  @override
  Future<void> write(String? t) async => token = t;
}

/// Профиль из GET /me: кто вошёл и какой раздел открыть.
class Me {
  Me(this.json);
  final Map<String, dynamic> json;

  Map<String, dynamic> get user => (json['user'] as Map).cast<String, dynamic>();
  String get section => '${json['section']}'; // shop | courier | supplier | admin | none
  String get fullName => '${user['fullName'] ?? ''}';
  String get phone => '${user['phone'] ?? ''}';
  bool get mustChangePassword => user['mustChangePassword'] == true;
  List<Map<String, dynamic>> get shops => _list('shops');
  List<Map<String, dynamic>> get suppliers => _list('suppliers');
  Map<String, dynamic>? get activeShop => shops.where((s) => s['active'] == true).firstOrNull;
  Map<String, dynamic>? get activeSupplier => suppliers.where((s) => s['active'] == true).firstOrNull;

  List<Map<String, dynamic>> _list(String k) =>
      ((json[k] as List?) ?? []).map((e) => (e as Map).cast<String, dynamic>()).toList();
}

enum SessionState { loading, signedOut, signedIn }

class CodeRequest {
  CodeRequest(this.botUrl, this.retryAfterSec);
  final String? botUrl;
  final int retryAfterSec;
}

/// Вход и выход. Войти нужно один раз со связью; дальше приложение открывается сразу,
/// с сохранённым профилем, даже без интернета, и тихо обновляет его, когда связь есть.
class Session extends ChangeNotifier {
  Session(this._api, this._tokens, this._store, {required this.locale}) {
    _api.onUnauthorized = () => unawaited(signOut(local: true));
  }

  final ApiClient _api;
  final TokenStore _tokens;
  final LocalStore _store;
  final String Function() locale;
  static const _meKey = 'me';

  SessionState state = SessionState.loading;
  String? token;
  Me? me;

  /// До этого времени новый пароль задаётся без старого (вход по коду, «Забыли пароль?»).
  DateTime? passwordResetUntil;

  Future<void> init() async {
    token = await _tokens.read();
    final cached = await _store.read(_meKey);
    if (token != null && cached != null) {
      me = Me(cached);
      state = SessionState.signedIn;
      notifyListeners();
      unawaited(refreshMe().catchError((_) {}));
    } else {
      token = null;
      state = SessionState.signedOut;
      notifyListeners();
    }
  }

  Future<void> _accept(Map<String, dynamic> res) async {
    token = res['token'] as String;
    final until = res['passwordResetUntil'] as String?;
    passwordResetUntil = until == null ? null : DateTime.parse(until);
    me = Me((res['me'] as Map).cast<String, dynamic>());
    await _tokens.write(token);
    await _store.write(_meKey, me!.json);
    state = SessionState.signedIn;
    notifyListeners();
  }

  /// Ответ регистрации с токеном: человек сразу входит в приложение.
  Future<void> acceptRegistration(Map<String, dynamic> res) => _accept(res);

  Future<void> login(String phone, String password) async {
    wantsNewPassword = false;
    await _accept(await _api.post('/auth/login', {'phone': phone, 'password': password, 'locale': locale()}));
  }

  /// Какие способы получения кода включены: {telegram, sms}.
  Future<Map<String, dynamic>> codeChannels() => _api.get('/auth/code/request');

  Future<CodeRequest> requestCode(String phone, {String channel = 'TELEGRAM', bool reset = false}) async {
    final r = await _api.post('/auth/code/request', {'phone': phone, 'channel': channel, if (reset) 'reset': true});
    return CodeRequest(r['botUrl'] as String?, (r['retryAfterSec'] as num?)?.toInt() ?? 60);
  }

  /// reset: человек пришёл через «Забыли пароль?» — после входа покажем экран нового пароля.
  Future<void> verifyCode(String phone, String code, {bool reset = false}) async {
    wantsNewPassword = reset;
    await _accept(await _api.post('/auth/code/verify', {'phone': phone, 'code': code, 'locale': locale()}));
  }

  /// После входа через «Забыли пароль?» — открыть экран нового пароля.
  bool wantsNewPassword = false;

  void skipNewPassword() {
    wantsNewPassword = false;
    notifyListeners();
  }

  bool get canResetWithoutCurrent => passwordResetUntil != null && passwordResetUntil!.isAfter(DateTime.now());

  Future<void> changePassword({String? current, required String password}) async {
    await _api.post('/me/password', {if (current != null && current.isNotEmpty) 'current': current, 'password': password});
    passwordResetUntil = null;
    wantsNewPassword = false;
    await refreshMe();
  }

  Future<void> refreshMe() async {
    if (token == null) return;
    final r = await _api.get('/me');
    me = Me(r);
    await _store.write(_meKey, r);
    notifyListeners();
  }

  /// Выбрать магазин или поставщика, если их несколько.
  Future<void> setContext({String? shopId, String? supplierId}) async {
    final r = await _api.put('/me/context', {'shopId': ?shopId, 'supplierId': ?supplierId});
    me = Me(r);
    await _store.write(_meKey, r);
    notifyListeners();
  }

  /// Выход. local: токен уже недействителен, сервер не спрашиваем.
  Future<void> signOut({bool local = false}) async {
    if (!local && token != null) {
      try {
        await _api.post('/auth/logout');
      } catch (_) {
        // Без связи выходим только на телефоне; токен на сервере истечёт сам
      }
    }
    token = null;
    me = null;
    passwordResetUntil = null;
    await _tokens.write(null);
    await _store.clear();
    state = SessionState.signedOut;
    notifyListeners();
  }
}
