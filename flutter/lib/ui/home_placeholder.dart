import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../theme.dart';
import 'common.dart';
import 'offline_bar.dart';

/// Временный экран после входа: разделы магазина, доставщика и поставщика появятся следующими шагами.
class HomePlaceholder extends StatelessWidget {
  const HomePlaceholder({super.key});

  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final me = s.me!;
    final (title, color) = switch (me.section) {
      'shop' => (context.t('Магазин'), C.lime),
      'courier' => (context.t('Доставщик'), C.amber),
      'supplier' => (context.t('Поставщик'), C.tileViolet),
      _ => ('OptoLink', C.tileBlue),
    };
    final org = me.section == 'shop' ? (me.activeShop?['name']) : (me.activeSupplier?['name']);
    return AppPage(
      background: C.page,
      child: ListView(padding: EdgeInsets.zero, children: [
        Container(
          color: C.night,
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [const Logo(height: 28, white: true), const Spacer(), const LangSwitch(dark: true)]),
            const SizedBox(height: 26),
            Headline(context.t('Здравствуйте, {0}', [me.fullName.split(' ').first]), color: Colors.white, size: 22),
            const SizedBox(height: 6),
            Text(formatPhone(me.phone), style: const TextStyle(color: Colors.white60)),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(99)),
              child: Text(org == null ? title : '$title · $org',
                  style: const TextStyle(color: C.night, fontWeight: FontWeight.w600, fontSize: 13)),
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(
                switch (me.section) {
                  'admin' => context.t('Кабинет администратора работает на сайте.'),
                  'none' => context.t('У вас пока нет магазина или поставщика.'),
                  _ => context.t('Раздел «{0}» появится в следующем шаге.', [title]),
                },
                style: const TextStyle(fontSize: 16, height: 1.4),
              ),
              if (me.section == 'admin' || me.section == 'none') ...[
                const SizedBox(height: 14),
                OutlinedButton(
                  onPressed: () => launchUrl(Uri.parse(context.read<ApiClient>().baseUrl), mode: LaunchMode.externalApplication),
                  child: Text(context.t('Открыть сайт')),
                ),
              ],
            ]),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: OutlinedButton.icon(
            onPressed: () => s.signOut(),
            icon: const Icon(Icons.logout_rounded, size: 20),
            label: Text(context.t('Выйти из аккаунта')),
          ),
        ),
      ]),
    );
  }
}
