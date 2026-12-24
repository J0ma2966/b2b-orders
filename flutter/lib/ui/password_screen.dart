import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/session.dart';
import '../theme.dart';
import 'common.dart';
import 'offline_bar.dart';

/// Новый пароль: временный пароль от администратора (обязательно) или после «Забыли пароль?».
class PasswordScreen extends StatefulWidget {
  const PasswordScreen({super.key});
  @override
  State<PasswordScreen> createState() => _PasswordScreenState();
}

class _PasswordScreenState extends State<PasswordScreen> {
  static const minLength = 8;
  final _current = TextEditingController();
  final _password = TextEditingController();
  final _repeat = TextEditingController();
  Map<String, String?> _err = {};
  String? _error;
  bool _busy = false;

  Future<void> _save() async {
    final s = context.read<Session>();
    final needCurrent = !s.canResetWithoutCurrent;
    setState(() {
      _error = null;
      _err = {
        if (needCurrent && _current.text.isEmpty) 'current': context.tr('Введите пароль'),
        if (_password.text.length < minLength) 'password': context.tr('Минимум {0} символов', [minLength]),
        if (_repeat.text != _password.text) 'repeat': context.tr('Пароли не совпадают'),
      };
    });
    if (_err.isNotEmpty) return;
    setState(() => _busy = true);
    try {
      await s.changePassword(current: needCurrent ? _current.text : null, password: _password.text);
      if (mounted) toast(context, context.tr('Пароль сохранён'));
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
        _err = {for (final f in e.fields.entries) f.key: f.value.first};
        _error = e.fields.isEmpty ? e.message : null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final forced = s.me?.mustChangePassword ?? false;
    return AppPage(
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 24, 20, 24), children: [
        Row(children: [const Logo(height: 28), const Spacer(), const LangSwitch()]),
        const SizedBox(height: 28),
        Headline(context.t(forced ? 'Задайте свой пароль' : 'Новый пароль')),
        if (forced) ...[
          const SizedBox(height: 8),
          Text(context.t('Пароль выдан временно. Придумайте свой, чтобы продолжить.'), style: const TextStyle(color: C.muted, height: 1.4)),
        ],
        const SizedBox(height: 20),
        if (!s.canResetWithoutCurrent) ...[
          PasswordField(controller: _current, label: context.t('Текущий пароль'), errorText: _err['current']),
          const SizedBox(height: 12),
        ],
        PasswordField(controller: _password, label: context.t('Новый пароль'), errorText: _err['password'], newPassword: true),
        const SizedBox(height: 12),
        PasswordField(controller: _repeat, label: context.t('Повторите пароль'), errorText: _err['repeat'], newPassword: true, onSubmitted: (_) => _save()),
        if (_error != null) ...[const SizedBox(height: 12), ErrorNote(_error!)],
        const SizedBox(height: 16),
        BusyButton(label: context.t('Сохранить'), busy: _busy, onPressed: _save),
        const SizedBox(height: 8),
        TextButton(
          onPressed: forced ? () => s.signOut() : s.skipNewPassword,
          child: Text(context.t(forced ? 'Выйти' : 'Отмена'), style: const TextStyle(color: C.muted)),
        ),
      ]),
    );
  }
}
