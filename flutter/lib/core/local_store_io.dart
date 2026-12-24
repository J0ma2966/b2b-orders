import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

import 'local_store.dart';

Future<LocalStore> openDefault() async {
  final base = await getApplicationSupportDirectory();
  return FileStore(Directory('${base.path}/data'));
}

class FileStore implements LocalStore {
  FileStore(this.dir);
  final Directory dir;

  File _file(String key) => File('${dir.path}/${key.replaceAll(RegExp(r'[^a-zA-Z0-9_.-]'), '_')}.json');

  @override
  Future<Map<String, dynamic>?> read(String key) async {
    final f = _file(key);
    if (!await f.exists()) return null;
    try {
      return (jsonDecode(await f.readAsString()) as Map).cast<String, dynamic>();
    } catch (_) {
      return null; // повреждённый файл считаем отсутствующим: данные заново придут с сервера
    }
  }

  @override
  Future<void> write(String key, Map<String, dynamic> value) async {
    await dir.create(recursive: true);
    final f = _file(key);
    final tmp = File('${f.path}.tmp');
    await tmp.writeAsString(jsonEncode(value), flush: true);
    await tmp.rename(f.path);
  }

  @override
  Future<void> remove(String key) async {
    final f = _file(key);
    if (await f.exists()) await f.delete();
  }

  @override
  Future<void> clear() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  }
}
