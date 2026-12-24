import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/api.dart';
import '../core/connection.dart';
import 'common.dart';

/// Только отладочная сборка для проверки по Wi‑Fi (DEV_SETUP): адрес сервера на ноутбуке.
/// Открывается долгим нажатием на логотип на экране входа.
Future<void> showServerSetting(BuildContext context) async {
  final api = context.read<ApiClient>();
  final conn = context.read<ConnectionMonitor>();
  final c = TextEditingController(text: api.baseUrl);
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(ctx.t('Сервер')),
      content: TextField(
        controller: c,
        keyboardType: TextInputType.url,
        decoration: InputDecoration(labelText: ctx.t('Адрес сервера'), hintText: 'http://192.168.1.10:3000'),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(ctx.t('Отмена'))),
        FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(ctx.t('Сохранить'))),
      ],
    ),
  );
  if (ok != true) return;
  api.baseUrl = c.text.trim();
  try {
    (await SharedPreferences.getInstance()).setString('apiUrl', api.baseUrl);
  } catch (_) {}
  await conn.check();
}
