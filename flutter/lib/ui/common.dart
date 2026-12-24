import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../theme.dart';

extension Tr on BuildContext {
  /// Перевод: context.t('Вход')
  String t(String ru, [List<Object?> args = const []]) => watch<Lang>().t(ru, args);
  String tr(String ru, [List<Object?> args = const []]) => read<Lang>().t(ru, args);
}

/// Текст ошибки для человека. Нет ответа — это «нет связи», а не «ошибка».
String errorText(BuildContext context, Object e) {
  final l = context.read<Lang>();
  if (e is NetworkException) return l.t('Сервер не ответил. Попробуйте ещё раз.');
  if (e is ApiException) return e.message;
  return '$e';
}

void toast(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));
}

class Logo extends StatelessWidget {
  const Logo({super.key, this.height = 36, this.white = false, this.mark = false});
  final double height;
  final bool white;
  final bool mark;
  @override
  Widget build(BuildContext context) => Image.asset(
        'assets/brand/${mark ? 'logo-mark' : 'logo'}${white ? '-white' : ''}.png',
        height: height,
        filterQuality: FilterQuality.medium,
        semanticLabel: 'OptoLink',
      );
}

class Headline extends StatelessWidget {
  const Headline(this.text, {super.key, this.color = C.ink, this.size = 24});
  final String text;
  final Color color;
  final double size;
  @override
  Widget build(BuildContext context) => Text(
        text,
        style: TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: size, height: 1.2, color: color),
      );
}

/// Поле телефона: «+998» уже стоит, человек вводит 9 цифр, формат «90 123-45-67».
class PhoneField extends StatelessWidget {
  const PhoneField({super.key, required this.controller, this.errorText, this.onSubmitted, this.autofocus = false});
  final TextEditingController controller;
  final String? errorText;
  final ValueChanged<String>? onSubmitted;
  final bool autofocus;

  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        autofocus: autofocus,
        keyboardType: TextInputType.phone,
        textInputAction: TextInputAction.next,
        autofillHints: const [AutofillHints.telephoneNumberNational],
        inputFormatters: [_PhoneFormatter()],
        style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w500, letterSpacing: 0.3),
        decoration: InputDecoration(
          labelText: context.t('Телефон'),
          hintText: '90 123-45-67',
          prefixText: '+998 ',
          prefixStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w500, color: C.ink),
          errorText: errorText,
        ),
        onSubmitted: onSubmitted,
      );
}

class _PhoneFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final f = formatLocal(newValue.text);
    return TextEditingValue(text: f, selection: TextSelection.collapsed(offset: f.length));
  }
}

class PasswordField extends StatefulWidget {
  const PasswordField({super.key, required this.controller, required this.label, this.errorText, this.onSubmitted, this.newPassword = false});
  final TextEditingController controller;
  final String label;
  final String? errorText;
  final ValueChanged<String>? onSubmitted;
  final bool newPassword;
  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _hidden = true;
  @override
  Widget build(BuildContext context) => TextField(
        controller: widget.controller,
        obscureText: _hidden,
        autofillHints: [widget.newPassword ? AutofillHints.newPassword : AutofillHints.password],
        decoration: InputDecoration(
          labelText: widget.label,
          errorText: widget.errorText,
          suffixIcon: IconButton(
            icon: Icon(_hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined),
            onPressed: () => setState(() => _hidden = !_hidden),
          ),
        ),
        onSubmitted: widget.onSubmitted,
      );
}

/// Кнопка с крутилкой, пока идёт запрос.
class BusyButton extends StatelessWidget {
  const BusyButton({super.key, required this.label, required this.busy, required this.onPressed, this.style});
  final String label;
  final bool busy;
  final VoidCallback? onPressed;
  final ButtonStyle? style;
  @override
  Widget build(BuildContext context) => FilledButton(
        style: style,
        onPressed: busy ? null : onPressed,
        child: busy
            ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4))
            : Text(label),
      );
}

/// Сообщение об ошибке над кнопкой.
class ErrorNote extends StatelessWidget {
  const ErrorNote(this.text, {super.key, this.icon = Icons.error_outline});
  final String text;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: C.coralSoft, borderRadius: BorderRadius.circular(14)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 20, color: const Color(0xFFB4381A)),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(color: Color(0xFF7A2410), height: 1.35))),
        ]),
      );
}

/// Переключатель языка RU / UZ.
class LangSwitch extends StatelessWidget {
  const LangSwitch({super.key, this.dark = false, this.accent = C.lime, this.words = false, this.onAccent = C.night});
  final bool dark;
  final Color accent;

  /// «Рус / O‘zb» вместо «RU / UZ» — как в шапке доставщика на сайте.
  final bool words;
  final Color onAccent;
  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Lang>();
    Widget chip(String code, String label) {
      final on = lang.code == code;
      return GestureDetector(
        onTap: () => lang.set(code),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(
            color: on ? accent : Colors.transparent,
            borderRadius: BorderRadius.circular(99),
          ),
          child: Text(label,
              style: TextStyle(
                fontWeight: FontWeight.w600,
                fontSize: 13,
                color: on ? onAccent : (dark ? Colors.white70 : C.muted),
              )),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: dark ? Colors.white.withValues(alpha: 0.08) : Colors.black.withValues(alpha: 0.05),
        borderRadius: BorderRadius.circular(99),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [chip('ru', words ? 'Рус' : 'RU'), chip('uz', words ? 'O‘zb' : 'UZ')]),
    );
  }
}
