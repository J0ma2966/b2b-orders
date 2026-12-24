import 'dart:convert';

import 'local_store_io.dart' if (dart.library.js_interop) 'local_store_web.dart' as impl;

/// Данные приложения на телефоне: JSON-документы по ключу (каталог, заказы, очередь действий).
/// Запись атомарная (временный файл + переименование), чтобы обрыв не оставил битый файл.
abstract class LocalStore {
  Future<Map<String, dynamic>?> read(String key);
  Future<void> write(String key, Map<String, dynamic> value);
  Future<void> remove(String key);

  /// Удалить всё (выход из аккаунта).
  Future<void> clear();

  static Future<LocalStore> open() => impl.openDefault();
}

/// Хранилище в памяти: для тестов и веб-сборки со скриншотами.
class MemoryStore implements LocalStore {
  final _data = <String, String>{};

  @override
  Future<Map<String, dynamic>?> read(String key) async =>
      _data[key] == null ? null : (jsonDecode(_data[key]!) as Map).cast<String, dynamic>();

  @override
  Future<void> write(String key, Map<String, dynamic> value) async => _data[key] = jsonEncode(value);

  @override
  Future<void> remove(String key) async => _data.remove(key);

  @override
  Future<void> clear() async => _data.clear();
}
