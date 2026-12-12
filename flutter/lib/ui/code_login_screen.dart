import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../theme.dart';
import 'common.dart';
import 'offline_bar.dart';

/// Вход по коду: Telegram-бот (или SMS, если включено на сервере). reset — «Забыли пароль?»:
/// после входа откроется экран нового пароля.
class CodeLoginScreen extends StatefulWidget {
  const CodeLoginScreen({super.key, this.initialPhone = '', this.reset = false});
  final String initialPhone;
  final bool reset;
  @override
  State<CodeLoginScreen> createState() => _CodeLoginScreenState();
}

class _CodeLoginScreenState extends State<CodeLoginScreen> {
  late final _phone = TextEditingController(text: formatLocal(widget.initialPhone));
  final _code = TextEditingController();
  String _channel = 'TELEGRAM';
  bool _both = false;
  bool _sent = false;
  String? _botUrl;
  bool _busy = false;
  String? _error;
  String? _phoneError;
  String? _codeError;
  int _wait = 0;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    // Если Telegram на сервере выключен, а SMS включены — код придёт в SMS
    context.read<Session>().codeChannels().then((c) {
      if (!mounted) return;
      setState(() {
        // Включены оба способа — человек выбирает сам, как на сайте
        _both = c['telegram'] == true && c['sms'] == true;
        if (c['telegram'] != true && c['sms'] == true) _channel = 'SMS';
      });
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _countdown(int secs) {
    _timer?.cancel();
    setState(() => _wait = secs);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return t.cancel();
      setState(() => _wait--);
      if (_wait <= 0) t.cancel();
    });
  }

  Future<void> _request() async {
    final phone = normalizePhone(_phone.text);
    setState(() {
      _error = null;
      _phoneError = phone == null ? context.tr('Неверный номер телефона') : null;
    });
    if (phone == null) return;
    setState(() => _busy = true);
    try {
      final r = await context.read<Session>().requestCode(phone, channel: _channel, reset: widget.reset);
      setState(() {
        _sent = true;
        _botUrl = r.botUrl;
      });
      _countdown(r.retryAfterSec);
      if (r.botUrl != null) unawaited(_openBot());
    } on ApiException catch (e) {
      setState(() {
        _error = e.fields.isEmpty ? e.message : null;
        _phoneError = e.field('phone');
      });
      final n = (e.data['n'] as num?)?.toInt();
      if (e.code == 'retry_later' && n != null) {
        setState(() => _sent = true);
        _countdown(n);
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openBot() async {
    if (_botUrl == null) return;
    await launchUrl(Uri.parse(_botUrl!), mode: LaunchMode.externalApplication);
  }

  Future<void> _verify() async {
    final code = digitsOnly(_code.text);
    setState(() {
      _error = null;
      _codeError = code.length == 6 ? null : context.tr('Введите 6 цифр кода');
    });
    if (_codeError != null) return;
    setState(() => _busy = true);
    try {
      await context.read<Session>().verifyCode(normalizePhone(_phone.text)!, code, reset: widget.reset);
      if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
        _codeError = e.field('code');
        _error = _codeError == null ? e.message : null;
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
    final tg = _channel == 'TELEGRAM';
    return AppPage(
      child: Scaffold(
        backgroundColor: C.page,
        appBar: AppBar(backgroundColor: C.page, surfaceTintColor: C.page, actions: const [LangSwitch(), SizedBox(width: 12)]),
        body: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 24), children: [
          Headline(widget.reset
              ? context.t('Восстановление пароля')
              : context.t(tg ? 'Войти по коду из Telegram' : 'Войти по коду из SMS')),
          if (widget.reset) ...[
            const SizedBox(height: 8),
            Text(context.t('Войдите по коду, затем задайте новый пароль.'), style: const TextStyle(color: C.muted, height: 1.4)),
          ],
          const SizedBox(height: 20),
          PhoneField(controller: _phone, errorText: _phoneError, autofocus: !_sent && _phone.text.isEmpty),
          const SizedBox(height: 14),
          if (!_sent) ...[
            if (_both) ...[
              Text(context.t('Куда прислать код'), style: const TextStyle(color: C.muted, fontSize: 13, fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Row(children: [
                for (final c in const ['TELEGRAM', 'SMS']) ...[
                  if (c == 'SMS') const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                        backgroundColor: _channel == c ? C.ink : Colors.white,
                        foregroundColor: _channel == c ? C.lime : C.ink,
                        side: BorderSide(color: _channel == c ? C.ink : C.line),
                      ),
                      onPressed: () => setState(() => _channel = c),
                      icon: Icon(c == 'SMS' ? Icons.sms_outlined : Icons.send_rounded, size: 18),
                      label: Text(c == 'SMS' ? 'SMS' : 'Telegram'),
                    ),
                  ),
                ],
              ]),
              const SizedBox(height: 14),
            ],
            if (_error != null) ...[ErrorNote(_error!), const SizedBox(height: 12)],
            BusyButton(label: context.t('Получить код'), busy: _busy, onPressed: _request),
          ] else ...[
            _Steps(tg: tg, onOpen: _botUrl == null ? null : _openBot),
            const SizedBox(height: 16),
            TextField(
              controller: _code,
              autofocus: true,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 28, letterSpacing: 10, fontWeight: FontWeight.w600),
              decoration: InputDecoration(labelText: context.t('Код'), hintText: '••••••', errorText: _codeError),
              onChanged: (v) {
                if (v.length == 6) _verify();
              },
            ),
            if (_error != null) ...[const SizedBox(height: 12), ErrorNote(_error!)],
            const SizedBox(height: 14),
            BusyButton(label: context.t('Войти'), busy: _busy, onPressed: _verify),
            const SizedBox(height: 6),
            TextButton(
              onPressed: _wait > 0 || _busy ? null : _request,
              child: Text(_wait > 0 ? context.t('Отправить код ещё раз через {0} с', [_wait]) : context.t('Отправить код ещё раз')),
            ),
            if (_both)
              TextButton(
                onPressed: _busy
                    ? null
                    : () => setState(() {
                          _sent = false;
                          _botUrl = null;
                          _error = null;
                          _code.clear();
                          _channel = tg ? 'SMS' : 'TELEGRAM';
                        }),
                child: Text(context.t(tg ? 'Получить код по SMS' : 'Получить код в Telegram')),
              ),
          ],
        ]),
      ),
    );
  }
}

class _Steps extends StatelessWidget {
  const _Steps({required this.tg, this.onOpen});
  final bool tg;
  final VoidCallback? onOpen;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: tg ? const Color(0xFFE3F2FC) : C.tileMint, borderRadius: BorderRadius.circular(18)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(
            tg
                ? context.t('Откройте бота, нажмите «Start». В первый раз бот попросит «Поделиться номером».')
                : context.t('Код придёт в SMS на этот номер.'),
            style: const TextStyle(height: 1.4, fontSize: 15),
          ),
          if (tg && onOpen != null) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: const Color(0xFF229ED9), minimumSize: const Size.fromHeight(48)),
              onPressed: onOpen,
              icon: const Icon(Icons.send_rounded, size: 18),
              label: Text(context.t('Открыть Telegram')),
            ),
          ],
        ]),
      );
}
