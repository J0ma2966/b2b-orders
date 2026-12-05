import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../core/api.dart';
import '../i18n.dart';
import 'common.dart';

/// Скачать файл Excel с сервера и открыть окно «Поделиться»: сохранить, открыть в Excel,
/// отправить в Telegram. Как кнопка «Excel» на сайте, только без браузера.
Future<void> shareExport(BuildContext context, String path, {Map<String, String?>? query}) async {
  final api = context.read<ApiClient>();
  final l = context.read<Lang>();
  final messenger = ScaffoldMessenger.of(context);
  messenger.showSnackBar(SnackBar(content: Text(l.t('Готовлю файл…')), duration: const Duration(seconds: 2)));
  try {
    final f = await api.download(path, query: query);
    await SharePlus.instance.share(ShareParams(
      files: [XFile.fromData(Uint8List.fromList(f.bytes), name: f.name, mimeType: f.mime)],
      fileNameOverrides: [f.name],
    ));
  } catch (e) {
    if (context.mounted) toast(context, errorText(context, e));
  }
}
