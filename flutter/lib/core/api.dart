import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

/// Ответ сервера с ошибкой: { "error": { "code", "message", "fields" } }.
class ApiException implements Exception {
  ApiException(this.status, this.code, this.message, {this.fields = const {}, this.data = const {}});

  final int status;
  final String code;
  final String message;
  final Map<String, List<String>> fields;

  /// Остальные поля error (например changes и carts у 409 cart_changed).
  final Map<String, dynamic> data;

  String? field(String name) => fields[name]?.isNotEmpty == true ? fields[name]!.first : null;

  /// Повторить позже имеет смысл: сервер занят или временно не может ответить.
  bool get retryable => status >= 500 || status == 429 || code == 'request_in_progress';

  @override
  String toString() => 'ApiException($status $code: $message)';
}

/// Нет ответа вовсе: нет сети, сервер недоступен, таймаут. Это не ошибка сервера.
class NetworkException implements Exception {
  NetworkException(this.cause);
  final Object cause;
  @override
  String toString() => 'NetworkException($cause)';
}

typedef TokenGetter = String? Function();

/// Клиент /api/v1. Сообщает наблюдателю о каждом успешном ответе и каждом обрыве связи,
/// чтобы приложение знало, есть ли связь с сервером.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    required this.token,
    required this.locale,
    http.Client? client,
    this.timeout = const Duration(seconds: 25),
  }) : _http = client ?? http.Client();

  String baseUrl;
  final TokenGetter token;
  final String Function() locale;
  final Duration timeout;
  final http.Client _http;

  /// Вызывается с true, когда сервер ответил (любым статусом), и с false, когда ответа нет.
  void Function(bool reachable)? onReachability;

  /// Вызывается на 401 unauthorized: токен больше не действует.
  void Function()? onUnauthorized;

  Uri uri(String path, [Map<String, String?>? query]) {
    final q = <String, String>{};
    query?.forEach((k, v) {
      if (v != null) q[k] = v;
    });
    final base = baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl;
    return Uri.parse('$base/api/v1$path').replace(queryParameters: q.isEmpty ? null : q);
  }

  Future<Map<String, dynamic>> get(String path, {Map<String, String?>? query, Duration? timeout}) =>
      send('GET', path, query: query, timeout: timeout);
  Future<Map<String, dynamic>> post(String path, [Object? body, String? idempotencyKey]) =>
      send('POST', path, body: body, idempotencyKey: idempotencyKey);
  Future<Map<String, dynamic>> put(String path, [Object? body, String? idempotencyKey]) =>
      send('PUT', path, body: body, idempotencyKey: idempotencyKey);
  Future<Map<String, dynamic>> delete(String path, {Map<String, String?>? query}) => send('DELETE', path, query: query);

  /// Запрос с файлами (multipart/form-data): [data] уходит JSON в поле data (товары),
  /// [fields] — обычными полями формы (регистрация). Файлы — в поле [fileField].
  Future<Map<String, dynamic>> sendFiles(
    String method,
    String path, {
    Object? data,
    Map<String, String>? fields,
    required List<({String name, List<int> bytes, String? mime})> files,
    String fileField = 'photos',
    String? idempotencyKey,
  }) {
    final req = http.MultipartRequest(method, uri(path));
    if (data != null) req.fields['data'] = jsonEncode(data);
    if (fields != null) req.fields.addAll(fields);
    for (final f in files) {
      final ext = f.name.toLowerCase().split('.').last;
      final mime = f.mime ?? switch (ext) { 'png' => 'image/png', 'webp' => 'image/webp', _ => 'image/jpeg' };
      req.files.add(http.MultipartFile.fromBytes(fileField, f.bytes, filename: f.name, contentType: MediaType.parse(mime)));
    }
    return send(method, path, idempotencyKey: idempotencyKey, request: req, timeout: const Duration(seconds: 90));
  }

  Future<Map<String, dynamic>> send(
    String method,
    String path, {
    Map<String, String?>? query,
    Object? body,
    String? idempotencyKey,
    Duration? timeout,
    http.BaseRequest? request,
  }) async {
    final req = request ?? http.Request(method, uri(path, query));
    req.headers['Accept'] = 'application/json';
    req.headers['Accept-Language'] = locale();
    final t = token();
    if (t != null) req.headers['Authorization'] = 'Bearer $t';
    if (idempotencyKey != null) req.headers['Idempotency-Key'] = idempotencyKey;
    if (body != null && req is http.Request) {
      req.headers['Content-Type'] = 'application/json';
      req.body = jsonEncode(body);
    }
    http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req).timeout(timeout ?? this.timeout))
          .timeout(timeout ?? this.timeout);
    } catch (e) {
      onReachability?.call(false);
      throw NetworkException(e);
    }
    // Прокси или страница провайдера вместо ответа сервера — тоже «нет связи»
    final isJson = res.headers['content-type']?.contains('application/json') ?? false;
    if (!isJson && res.statusCode != 204) {
      onReachability?.call(false);
      throw NetworkException('HTTP ${res.statusCode} без JSON');
    }
    onReachability?.call(true);
    final decoded = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(res.bodyBytes));
    final map = decoded is Map<String, dynamic> ? decoded : <String, dynamic>{'data': decoded};
    if (res.statusCode >= 400) {
      final err = (map['error'] as Map?)?.cast<String, dynamic>() ?? {};
      final fields = <String, List<String>>{};
      (err['fields'] as Map?)?.forEach((k, v) => fields['$k'] = (v as List).map((e) => '$e').toList());
      final ex = ApiException(
        res.statusCode,
        '${err['code'] ?? 'http_${res.statusCode}'}',
        '${err['message'] ?? 'Ошибка сервера'}',
        fields: fields,
        data: Map.of(err)..removeWhere((k, _) => k == 'code' || k == 'message' || k == 'fields'),
      );
      if (ex.status == 401 && ex.code == 'unauthorized' && t != null) onUnauthorized?.call();
      throw ex;
    }
    return map;
  }

  /// Файл с сервера (Excel): байты и имя из Content-Disposition. Ошибка приходит JSON, как обычно.
  Future<({List<int> bytes, String name, String mime})> download(String path, {Map<String, String?>? query}) async {
    final req = http.Request('GET', uri(path, query));
    req.headers['Accept-Language'] = locale();
    final t = token();
    if (t != null) req.headers['Authorization'] = 'Bearer $t';
    http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req).timeout(const Duration(seconds: 90))).timeout(const Duration(seconds: 90));
    } catch (e) {
      onReachability?.call(false);
      throw NetworkException(e);
    }
    onReachability?.call(true);
    final type = res.headers['content-type'] ?? '';
    if (res.statusCode >= 400 || type.contains('application/json')) {
      final m = res.body.isEmpty ? <String, dynamic>{} : (jsonDecode(utf8.decode(res.bodyBytes)) as Map).cast<String, dynamic>();
      final err = (m['error'] as Map?)?.cast<String, dynamic>() ?? {};
      throw ApiException(res.statusCode, '${err['code'] ?? 'http_${res.statusCode}'}', '${err['message'] ?? 'Ошибка сервера'}');
    }
    final cd = res.headers['content-disposition'] ?? '';
    final star = RegExp(r"filename\*=UTF-8''([^;]+)", caseSensitive: false).firstMatch(cd);
    final plain = RegExp(r'filename="?([^";]+)"?', caseSensitive: false).firstMatch(cd);
    final name = star != null ? Uri.decodeComponent(star.group(1)!) : (plain?.group(1) ?? 'file.xlsx');
    return (bytes: res.bodyBytes, name: name, mime: type.split(';').first);
  }
}
