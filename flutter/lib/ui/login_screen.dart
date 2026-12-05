import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../core/api.dart';
import '../core/connection.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../theme.dart';
import 'code_login_screen.dart';
import 'register_screen.dart';
import 'common.dart';
import 'offline_bar.dart';
import 'server_setting.dart';

/// Вход по телефону и паролю. Сверху — тёмная витрина с логотипом (как главная магазина).
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;
  bool _offlineError = false;
  Map<String, List<String>> _fields = {};

  Future<void> _submit() async {
    final phone = normalizePhone(_phone.text);
    setState(() {
      _error = null;
      _offlineError = false;
      _fields = {
        if (_phone.text.trim().isEmpty) 'phone': [context.tr('Введите телефон')] else if (phone == null) 'phone': [context.tr('Неверный номер телефона')],
        if (_password.text.isEmpty) 'password': [context.tr('Введите пароль')],
      };
    });
    if (_fields.isNotEmpty) return;
    setState(() => _busy = true);
    try {
      await context.read<Session>().login(phone!, _password.text);
    } on NetworkException {
      if (mounted) setState(() => _offlineError = true);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
        _error = e.fields.isEmpty ? e.message : null;
        _fields = e.fields;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _open(String path) => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}$path'), mode: LaunchMode.externalApplication);

  @override
  Widget build(BuildContext context) {
    final online = context.watch<ConnectionMonitor>().online;
    // Связь вернулась — подсказка «нужна связь» больше не нужна
    final offlineError = _offlineError && !online;
    return AppPage(
      background: C.night,
      child: CustomScrollView(slivers: [
        SliverFillRemaining(
          hasScrollBody: false,
          child: Column(children: [
            _Hero(onLongPress: devSetup ? () => showServerSetting(context) : null),
            Expanded(child: Container(
              width: double.infinity,
              decoration: const BoxDecoration(color: C.page, borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
              padding: EdgeInsets.fromLTRB(20, 26, 20, 20 + MediaQuery.paddingOf(context).bottom),
              child: AutofillGroup(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Headline(context.t('Вход')),
                  const SizedBox(height: 18),
                  PhoneField(controller: _phone, errorText: _fields['phone']?.first),
                  const SizedBox(height: 12),
                  PasswordField(
                    controller: _password,
                    label: context.t('Пароль'),
                    errorText: _fields['password']?.first,
                    onSubmitted: (_) => _submit(),
                  ),
                  if (offlineError || _error != null) ...[
                    const SizedBox(height: 12),
                    ErrorNote(
                      offlineError
                          ? context.t('Для входа нужна связь. Войти нужно один раз, дальше приложение работает и без интернета.')
                          : _error!,
                      icon: offlineError ? Icons.cloud_off_rounded : Icons.error_outline,
                    ),
                  ],
                  const SizedBox(height: 16),
                  BusyButton(label: context.t('Войти'), busy: _busy, onPressed: _submit),
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                      builder: (_) => CodeLoginScreen(initialPhone: _phone.text),
                    )),
                    icon: const Icon(Icons.send_rounded, size: 18, color: Color(0xFF229ED9)),
                    label: Text(context.t('Войти по коду из Telegram')),
                  ),
                  Align(
                    child: TextButton(
                      onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                        builder: (_) => CodeLoginScreen(initialPhone: _phone.text, reset: true),
                      )),
                      child: Text(context.t('Забыли пароль?'), style: const TextStyle(color: C.muted)),
                    ),
                  ),
                  const SizedBox(height: 14),
                  const Divider(color: C.line),
                  const SizedBox(height: 6),
                  _LinkRow(question: context.t('Нет аккаунта?'), link: context.t('Регистрация магазина'), onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const RegisterScreen(supplier: false)))),
                  _LinkRow(question: context.t('Вы поставщик?'), link: context.t('Подать заявку'), onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const RegisterScreen(supplier: true)))),
                  const SizedBox(height: 8),
                  Align(
                    child: TextButton(
                      onPressed: () => _open('/privacy'),
                      child: Text(context.t('Политика конфиденциальности'),
                          style: const TextStyle(color: C.muted, fontSize: 13, fontWeight: FontWeight.w500)),
                    ),
                  ),
                ]),
              ),
            )),
          ]),
        ),
      ]),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero({this.onLongPress});
  final VoidCallback? onLongPress;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 30),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            GestureDetector(onLongPress: onLongPress, child: const Logo(height: 34, white: true)),
            const Spacer(),
            const LangSwitch(dark: true),
          ]),
          const SizedBox(height: 34),
          Headline(context.t('Оптовые заказы для магазинов'), color: Colors.white, size: 26),
          const SizedBox(height: 10),
          Text(context.t('Заказы, доставка и долги — в одном приложении'),
              style: const TextStyle(color: Colors.white70, fontSize: 15, height: 1.4)),
          const SizedBox(height: 18),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _Pill(context.t('Магазин'), C.lime),
            _Pill(context.t('Доставщик'), C.amber),
            _Pill(context.t('Поставщик'), C.tileViolet),
          ]),
        ]),
      );
}

class _Pill extends StatelessWidget {
  const _Pill(this.text, this.color);
  final String text;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(99)),
        child: Text(text, style: const TextStyle(color: C.night, fontWeight: FontWeight.w600, fontSize: 13)),
      );
}

class _LinkRow extends StatelessWidget {
  const _LinkRow({required this.question, required this.link, required this.onTap});
  final String question, link;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(children: [
            Expanded(
              child: Text.rich(TextSpan(children: [
                TextSpan(text: '$question ', style: const TextStyle(color: C.muted)),
                TextSpan(text: link, style: const TextStyle(fontWeight: FontWeight.w600, color: C.limeDark)),
              ])),
            ),
            const Icon(Icons.chevron_right_rounded, color: C.muted),
          ]),
        ),
      );
}
