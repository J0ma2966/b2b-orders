import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/widgets.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'ui.dart';

class CourierProfileTab extends StatelessWidget {
  const CourierProfileTab({super.key});

  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final lang = context.watch<Lang>();
    final me = s.me!;
    final sup = me.activeSupplier;
    return ListView(padding: EdgeInsets.only(bottom: courierNavGap(context)), children: [
      Container(
        margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
        padding: const EdgeInsets.fromLTRB(18, 18, 18, 20),
        decoration: BoxDecoration(color: K.yellow, borderRadius: BorderRadius.circular(28)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Headline(lang.t('Профиль'), size: 26, color: K.page),
          const SizedBox(height: 16),
          Row(children: [
            Container(
              width: 56,
              height: 56,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: K.page, borderRadius: BorderRadius.circular(18)),
              child: Text(Initials.letters(me.fullName), style: const TextStyle(color: K.yellow, fontFamily: display, fontWeight: FontWeight.w700, fontSize: 18)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(me.fullName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 17, color: K.page)),
                Text('${lang.t('Доставщик')} · ${formatPhone(me.phone)}', style: const TextStyle(fontSize: 13, color: K.page)),
                if (sup != null) Text('${sup['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: K.page)),
              ]),
            ),
          ]),
        ]),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
        child: KCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(lang.t('Язык приложения'), style: const TextStyle(color: K.muted, fontSize: 13)),
            const SizedBox(height: 8),
            Row(children: [_lang(lang, 'ru', 'Русский'), const SizedBox(width: 6), _lang(lang, 'uz', 'Oʻzbekcha')]),
          ]),
        ),
      ),
      if (me.suppliers.length > 1)
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
          child: KCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(lang.t('Мои поставщики'), style: const TextStyle(color: K.muted, fontSize: 13)),
              for (final sp in me.suppliers)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${sp['name']}', style: const TextStyle(color: K.ink)),
                  trailing: sp['id'] == sup?['id'] ? const Icon(Icons.check_circle_rounded, color: K.yellow) : null,
                  onTap: () async {
                    final data = context.read<CourierData>();
                    try {
                      await s.setContext(supplierId: sp['id'] as String);
                      await data.sync();
                    } catch (e) {
                      if (context.mounted) toast(context, errorText(context, e));
                    }
                  },
                ),
            ]),
          ),
        ),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
        child: KCard(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Column(children: [
            _row(Icons.local_shipping_rounded, lang.t('Доставки'), () => CourierShell.of(context).go(0)),
            _row(Icons.public_rounded, lang.t('Открыть сайт'), () => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}/courier'), mode: LaunchMode.externalApplication)),
            _row(Icons.privacy_tip_outlined, lang.t('Политика конфиденциальности'),
                () => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}/privacy'), mode: LaunchMode.externalApplication)),
          ]),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 14, 12, 0),
        child: OutlinedButton.icon(onPressed: () => s.signOut(), icon: const Icon(Icons.logout_rounded, size: 20), label: Text(lang.t('Выйти из аккаунта'))),
      ),
      Padding(padding: const EdgeInsets.all(16), child: Text('OptoLink $appVersion', textAlign: TextAlign.center, style: const TextStyle(color: K.muted, fontSize: 12))),
    ]);
  }

  Widget _lang(Lang lang, String code, String label) => Expanded(
        child: GestureDetector(
          onTap: () => lang.set(code),
          child: Container(
            height: 44,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: lang.code == code ? K.yellow : K.surface2, borderRadius: BorderRadius.circular(12)),
            child: Text(label, style: TextStyle(fontWeight: FontWeight.w700, color: lang.code == code ? K.page : K.ink)),
          ),
        ),
      );

  Widget _row(IconData i, String t, VoidCallback f) => ListTile(
        onTap: f,
        leading: Container(width: 38, height: 38, decoration: BoxDecoration(color: K.surface2, borderRadius: BorderRadius.circular(12)), child: Icon(i, size: 20, color: K.yellow)),
        title: Text(t, style: const TextStyle(fontWeight: FontWeight.w500, color: K.ink)),
        trailing: const Icon(Icons.chevron_right_rounded, color: K.muted),
      );
}
