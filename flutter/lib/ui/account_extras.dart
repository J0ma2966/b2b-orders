import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../i18n.dart';
import '../theme.dart';
import 'common.dart';
import 'offline_bar.dart';

/// Настройки аккаунта, как страница «Настройки» (/account) на сайте: уведомления, Telegram,
/// пароль, политика конфиденциальности, удаление аккаунта. Общие для всех ролей.

Widget _card(String? title, List<Widget> children) => Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: const Color(0xFFE5E7EB))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (title != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
        ...children,
      ]),
    );

Widget _top(BuildContext context, String title) => Padding(
      padding: const EdgeInsets.fromLTRB(4, 8, 16, 4),
      child: Row(children: [
        IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded)),
        Expanded(child: Text(title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700))),
      ]),
    );

/// Уведомления, Telegram, конфиденциальность — карточки, которые встраиваются в профиль роли.
class AccountExtras extends StatefulWidget {
  const AccountExtras({super.key});
  @override
  State<AccountExtras> createState() => _AccountExtrasState();
}

class _AccountExtrasState extends State<AccountExtras> {
  String? _busy;

  Future<void> _run(String what, Future<void> Function() f) async {
    setState(() => _busy = what);
    try {
      await f();
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _setting(String key, bool v) => _run(key, () async {
        final api = context.read<ApiClient>();
        final session = context.read<Session>();
        await api.put('/me/settings', {key: v});
        await session.refreshMe();
      });

  Future<void> _link() => _run('tg', () async {
        final r = await context.read<ApiClient>().post('/me/telegram');
        await launchUrl(Uri.parse('${r['url']}'), mode: LaunchMode.externalApplication);
      });

  Future<void> _unlink() => _run('tg', () async {
        final api = context.read<ApiClient>();
        final session = context.read<Session>();
        await api.delete('/me/telegram');
        await session.refreshMe();
      });

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final user = context.watch<Session>().me?.user ?? const {};
    final linked = user['telegramLinked'] == true;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _card(l.t('Уведомления'), [
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: user['pushEnabled'] != false,
          onChanged: _busy != null ? null : (v) => _setting('pushEnabled', v),
          title: Text(l.t('Push-уведомления на телефон'), style: const TextStyle(fontSize: 15)),
        ),
        if (linked)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: user['telegramNotify'] == true,
            onChanged: _busy != null ? null : (v) => _setting('telegramNotify', v),
            title: Text(l.t('Уведомления в Telegram'), style: const TextStyle(fontSize: 15)),
          ),
      ]),
      _card('Telegram', [
        Text(linked ? l.t('Telegram привязан: коды входа и уведомления приходят в бот.') : l.t('Привяжите Telegram, чтобы получать коды входа и уведомления в бот.'), style: const TextStyle(color: C.muted, height: 1.4)),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: _busy != null ? null : (linked ? _unlink : _link),
          child: _busy == 'tg' ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : Text(linked ? l.t('Отвязать Telegram') : l.t('Привязать Telegram')),
        ),
      ]),
      _card(l.t('Конфиденциальность'), [
        InkWell(
          onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const PrivacyScreen())),
          child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(l.t('Политика конфиденциальности'), style: const TextStyle(color: Color(0xFF2563EB), fontSize: 15))),
        ),
        InkWell(
          onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const DeleteAccountScreen())),
          child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(l.t('Удалить аккаунт'), style: const TextStyle(color: Color(0xFFDC2626), fontSize: 15))),
        ),
      ]),
    ]);
  }
}

/// Полный экран настроек для поставщика и доставщика: имя, телефон, пароль и [AccountExtras].
class AccountSettingsScreen extends StatefulWidget {
  const AccountSettingsScreen({super.key});
  @override
  State<AccountSettingsScreen> createState() => _AccountSettingsScreenState();
}

class _AccountSettingsScreenState extends State<AccountSettingsScreen> {
  final _cur = TextEditingController();
  final _new = TextEditingController();
  final _rep = TextEditingController();
  Map<String, String> _err = {};
  bool _busy = false;

  Future<void> _password() async {
    final l = context.read<Lang>();
    if (_new.text != _rep.text) return setState(() => _err = {'repeat': l.t('Пароли не совпадают')});
    setState(() {
      _busy = true;
      _err = {};
    });
    try {
      await context.read<ApiClient>().post('/me/password', {if (_cur.text.isNotEmpty) 'current': _cur.text, 'password': _new.text});
      if (!mounted) return;
      _cur.clear();
      _new.clear();
      _rep.clear();
      toast(context, l.t('Пароль изменён'));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = {for (final f in e.fields.entries) if (f.value.isNotEmpty) f.key: l.srv(f.value.first), if (e.fields.isEmpty) '': l.srv(e.message)});
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final s = context.watch<Session>();
    final me = s.me;
    return AppPage(
      background: const Color(0xFFF6F5FA),
      child: Column(children: [
        _top(context, l.t('Профиль и настройки')),
        Expanded(
          child: ListView(padding: EdgeInsets.fromLTRB(16, 8, 16, 24 + MediaQuery.paddingOf(context).bottom), children: [
            _card(null, [
              Text(l.t('ФИО'), style: const TextStyle(color: C.muted, fontSize: 13)),
              Text(me?.fullName ?? '', style: const TextStyle(fontSize: 16)),
              const SizedBox(height: 8),
              Text(l.t('Телефон'), style: const TextStyle(color: C.muted, fontSize: 13)),
              Text(formatPhone(me?.phone ?? ''), style: const TextStyle(fontSize: 16)),
            ]),
            _card(l.t('Сменить пароль'), [
              if (!s.canResetWithoutCurrent) ...[PasswordField(controller: _cur, label: l.t('Текущий пароль'), errorText: _err['current']), const SizedBox(height: 12)],
              PasswordField(controller: _new, label: l.t('Новый пароль'), errorText: _err['password'], newPassword: true),
              const SizedBox(height: 12),
              PasswordField(controller: _rep, label: l.t('Повторите новый пароль'), errorText: _err['repeat'], newPassword: true),
              if (_err[''] != null) Padding(padding: const EdgeInsets.only(top: 10), child: ErrorNote(_err['']!)),
              const SizedBox(height: 12),
              BusyButton(label: l.t('Сменить пароль'), busy: _busy, onPressed: _password),
            ]),
            const AccountExtras(),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFDC2626), backgroundColor: Colors.white, minimumSize: const Size.fromHeight(48)),
              onPressed: () {
                Navigator.of(context).popUntil((r) => r.isFirst);
                s.signOut();
              },
              icon: const Icon(Icons.logout_rounded, size: 18),
              label: Text(l.t('Выйти из аккаунта')),
            ),
          ]),
        ),
      ]),
    );
  }
}

/// Политика конфиденциальности из GET /legal/privacy (тот же текст, что /privacy на сайте).
class PrivacyScreen extends StatefulWidget {
  const PrivacyScreen({super.key});
  @override
  State<PrivacyScreen> createState() => _PrivacyScreenState();
}

class _PrivacyScreenState extends State<PrivacyScreen> {
  Map<String, dynamic>? _doc;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final api = context.read<ApiClient>();
    final l = context.read<Lang>();
    setState(() => _error = null);
    try {
      final r = await api.get('/legal/privacy', query: {'lang': l.code});
      if (mounted) setState(() => _doc = r);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(context, e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final d = _doc;
    final blocks = ((d?['blocks'] as List?) ?? []).cast<Map>();
    return AppPage(
      background: Colors.white,
      child: Column(children: [
        _top(context, d == null ? l.t('Политика конфиденциальности') : '${d['title']}'),
        Expanded(
          child: d == null
              ? Center(
                  child: _error == null
                      ? const CircularProgressIndicator()
                      : Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(mainAxisSize: MainAxisSize.min, children: [
                            Text(_error!, textAlign: TextAlign.center),
                            const SizedBox(height: 12),
                            OutlinedButton(onPressed: _load, child: Text(l.t('Повторить'))),
                          ]),
                        ),
                )
              : ListView(padding: EdgeInsets.fromLTRB(20, 4, 20, 24 + MediaQuery.paddingOf(context).bottom), children: [
                  for (final b in blocks)
                    switch (b['type']) {
                      'heading' => Padding(padding: const EdgeInsets.only(top: 16, bottom: 6), child: Text('${b['text']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
                      'list' => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          for (final i in (b['items'] as List? ?? []))
                            Padding(padding: const EdgeInsets.only(bottom: 4, left: 4), child: Text('•  $i', style: const TextStyle(fontSize: 15, height: 1.45))),
                        ]),
                      _ => Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('${b['text']}', style: const TextStyle(fontSize: 15, height: 1.45))),
                    },
                ]),
        ),
      ]),
    );
  }
}

/// Удаление аккаунта (требование магазинов приложений): пароль и подтверждение.
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});
  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  final _pw = TextEditingController();
  bool _confirm = false;
  bool _busy = false;
  Map<String, String> _err = {};

  Future<void> _delete() async {
    final l = context.read<Lang>();
    if (!_confirm) return setState(() => _err = {'confirm': l.t('Подтвердите удаление')});
    final api = context.read<ApiClient>();
    final session = context.read<Session>();
    final nav = Navigator.of(context);
    setState(() {
      _busy = true;
      _err = {};
    });
    try {
      await api.post('/me/delete', {'password': _pw.text, 'confirm': true});
      nav.popUntil((r) => r.isFirst);
      await session.signOut(local: true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = {for (final f in e.fields.entries) if (f.value.isNotEmpty) f.key: l.srv(f.value.first), if (e.fields.isEmpty) '': l.srv(e.message)});
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return AppPage(
      child: Column(children: [
        _top(context, l.t('Удалить аккаунт')),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
            _card(null, [
              Text(
                l.t('Имя, телефон, пароль, входы и уведомления удаляются сразу. Заказы и долги остаются у организаций без вашего имени и телефона. Отменить удаление нельзя.'),
                style: const TextStyle(height: 1.45),
              ),
              const SizedBox(height: 14),
              PasswordField(controller: _pw, label: l.t('Пароль'), errorText: _err['password']),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: _confirm,
                onChanged: (v) => setState(() => _confirm = v == true),
                title: Text(l.t('Я понимаю, что аккаунт удалится навсегда'), style: const TextStyle(fontSize: 14)),
                subtitle: _err['confirm'] == null ? null : Text(_err['confirm']!, style: const TextStyle(color: Color(0xFFDC2626))),
              ),
              if (_err[''] != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: ErrorNote(_err['']!)),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: const Color(0xFFDC2626), minimumSize: const Size.fromHeight(50)),
                onPressed: _busy ? null : _delete,
                child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(l.t('Удалить аккаунт')),
              ),
            ]),
          ]),
        ),
      ]),
    );
  }
}
