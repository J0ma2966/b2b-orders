import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'api.dart';

// Данные проекта Firebase зашиваются при сборке (GitHub Actions берёт их из секрета GOOGLE_SERVICES_JSON).
// Без них приложение работает как обычно, только без системных push.
const _apiKey = String.fromEnvironment('FCM_API_KEY');
const _appId = String.fromEnvironment('FCM_APP_ID');
const _senderId = String.fromEnvironment('FCM_SENDER_ID');
const _projectId = String.fromEnvironment('FCM_PROJECT_ID');

/// Системные push-уведомления (Android, Firebase). Токен телефона привязывается к входу на сервере
/// (POST /devices) и удаляется сервером при выходе.
class Push {
  Push(this._api);
  final ApiClient _api;

  bool _ready = false;
  String? _sent;

  /// Пришло уведомление, пока приложение открыто: (заголовок, текст, путь раздела).
  void Function(String title, String body, String? url)? onMessage;

  /// Человек нажал на уведомление: путь раздела, как на сайте (/shop/orders/…).
  void Function(String? url)? onOpen;

  static bool get configured => !kIsWeb && defaultTargetPlatform == TargetPlatform.android && _apiKey.isNotEmpty && _appId.isNotEmpty;

  Future<void> init() async {
    if (!configured || _ready) return;
    try {
      await Firebase.initializeApp(
        options: const FirebaseOptions(apiKey: _apiKey, appId: _appId, messagingSenderId: _senderId, projectId: _projectId),
      );
      _ready = true;
      final m = FirebaseMessaging.instance;
      FirebaseMessaging.onMessage.listen((msg) {
        final n = msg.notification;
        onMessage?.call(n?.title ?? '', n?.body ?? '', msg.data['url'] as String?);
      });
      FirebaseMessaging.onMessageOpenedApp.listen((msg) => onOpen?.call(msg.data['url'] as String?));
      // ignore: deprecated_member_use
      m.onTokenRefresh.listen((t) => unawaited(_send(t)));
      final first = await m.getInitialMessage();
      if (first != null) onOpen?.call(first.data['url'] as String?);
    } catch (e) {
      debugPrint('push init: $e');
    }
  }

  /// После входа: спросить разрешение и отправить токен на сервер. Без связи повторится при следующем вызове.
  Future<void> register() async {
    await init();
    if (!_ready) return;
    try {
      await FirebaseMessaging.instance.requestPermission();
      // ignore: deprecated_member_use
      final t = await FirebaseMessaging.instance.getToken();
      if (t != null) await _send(t);
    } catch (e) {
      debugPrint('push register: $e');
    }
  }

  Future<void> _send(String token) async {
    if (_sent == token) return;
    try {
      await _api.post('/devices', {'platform': 'android', 'token': token});
      _sent = token;
    } catch (_) {
      // нет связи или сессии — отправим при следующем входе или возврате связи
    }
  }

  /// После выхода сервер сам удаляет токен этой сессии; забываем, что отправляли.
  void forget() => _sent = null;
}
