import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../i18n.dart';
import '../ui/common.dart';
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
      Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 16), child: Text(lang.t('Мой профиль'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: K.ink))),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: KCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (final (n, d) in [(lang.t('ФИО'), me.fullName), (lang.t('Телефон'), formatPhone(me.phone)), if (sup != null) (lang.t('Поставщик'), '${sup['name']}')].indexed)
              Container(
                padding: const EdgeInsets.symmetric(vertical: 10),
                decoration: BoxDecoration(border: n == 0 ? null : const Border(top: BorderSide(color: Color(0x66414C59)))),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d.$1, style: const TextStyle(color: K.muted, fontSize: 14)),
                  const SizedBox(height: 4),
                  Text(d.$2, style: const TextStyle(color: K.ink, fontSize: 15)),
                ]),
              ),
          ]),
        ),
      ),
      if (me.suppliers.length > 1)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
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
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
        child: KCard(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Column(children: [
            _row(LucideIcons.keyRound, lang.t('Сменить пароль'), () => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}/account'), mode: LaunchMode.externalApplication)),
            _row(LucideIcons.shieldCheck, lang.t('Политика конфиденциальности'),
                () => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}/privacy'), mode: LaunchMode.externalApplication)),
          ]),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
        child: OutlinedButton.icon(onPressed: () => s.signOut(), icon: const Icon(Icons.logout_rounded, size: 20), label: Text(lang.t('Выйти из аккаунта'))),
      ),
      Padding(padding: const EdgeInsets.all(16), child: Text('OptoLink $appVersion', textAlign: TextAlign.center, style: const TextStyle(color: K.muted, fontSize: 12))),
    ]);
  }

  Widget _row(IconData i, String t, VoidCallback f) => ListTile(
        onTap: f,
        leading: Container(width: 38, height: 38, decoration: BoxDecoration(color: K.surface2, borderRadius: BorderRadius.circular(12)), child: Icon(i, size: 20, color: K.yellow)),
        title: Text(t, style: const TextStyle(fontWeight: FontWeight.w500, color: K.ink)),
        trailing: const Icon(Icons.chevron_right_rounded, color: K.muted),
      );
}
