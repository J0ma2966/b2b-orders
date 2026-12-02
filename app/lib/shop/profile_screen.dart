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
import 'shop_shell.dart';

/// Профиль: магазин, язык, выход. Остальное (сотрудники, замены, уведомления) — следующими шагами.
class ProfileTab extends StatelessWidget {
  const ProfileTab({super.key});

  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final lang = context.watch<Lang>();
    final me = s.me!;
    final shop = me.activeShop;
    final owner = shop?['role'] == 'OWNER';
    return ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
      Container(
        margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
        padding: const EdgeInsets.fromLTRB(18, 18, 18, 20),
        decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(28)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Headline(lang.t('Профиль'), size: 26),
          const SizedBox(height: 16),
          Row(children: [
            Container(
              width: 56,
              height: 56,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(18)),
              child: Text(Initials.letters('${shop?['name'] ?? me.fullName}'),
                  style: const TextStyle(color: C.lime, fontFamily: display, fontWeight: FontWeight.w700, fontSize: 18)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${shop?['name'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 17)),
                Text('${owner ? lang.t('Владелец') : lang.t('Сотрудник')} · ${formatPhone(me.phone)}', style: const TextStyle(fontSize: 13)),
              ]),
            ),
          ]),
        ]),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
        child: CardBox(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(lang.t('Язык приложения'), style: const TextStyle(color: C.muted, fontSize: 13)),
            const SizedBox(height: 8),
            Row(children: [
              _lang(context, lang, 'ru', 'Русский'),
              const SizedBox(width: 6),
              _lang(context, lang, 'uz', 'Oʻzbekcha'),
            ]),
          ]),
        ),
      ),
      if (me.shops.length > 1)
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
          child: CardBox(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(lang.t('Мои магазины'), style: const TextStyle(color: C.muted, fontSize: 13)),
              for (final sh in me.shops)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${sh['name']}'),
                  trailing: sh['id'] == shop?['id'] ? const Icon(Icons.check_circle_rounded, color: C.limeDark) : null,
                  onTap: () => s.setContext(shopId: sh['id'] as String).catchError((Object e) {
                    if (context.mounted) toast(context, errorText(context, e));
                  }),
                ),
            ]),
          ),
        ),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
        child: CardBox(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Column(children: [
            _row(Icons.storefront_rounded, C.tileBlue, lang.t('Поставщики'), () => ShopShell.of(context).go(0)),
            _row(Icons.public_rounded, C.tileMint, lang.t('Открыть сайт'),
                () => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}/shop'), mode: LaunchMode.externalApplication)),
            _row(Icons.privacy_tip_outlined, C.tileViolet, lang.t('Политика конфиденциальности'),
                () => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}/privacy'), mode: LaunchMode.externalApplication)),
          ]),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 14, 12, 0),
        child: OutlinedButton.icon(
          onPressed: () => s.signOut(),
          icon: const Icon(Icons.logout_rounded, size: 20),
          label: Text(lang.t('Выйти из аккаунта')),
        ),
      ),
      Padding(
        padding: const EdgeInsets.all(16),
        child: Text('OptoLink $appVersion', textAlign: TextAlign.center, style: const TextStyle(color: C.muted, fontSize: 12)),
      ),
    ]);
  }

  Widget _lang(BuildContext context, Lang lang, String code, String label) => Expanded(
        child: GestureDetector(
          onTap: () => lang.set(code),
          child: Container(
            height: 44,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: lang.code == code ? C.night : C.page, borderRadius: BorderRadius.circular(12)),
            child: Text(label, style: TextStyle(fontWeight: FontWeight.w600, color: lang.code == code ? Colors.white : C.ink)),
          ),
        ),
      );

  Widget _row(IconData i, Color c, String t, VoidCallback f) => ListTile(
        onTap: f,
        leading: Container(width: 38, height: 38, decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(12)), child: Icon(i, size: 20, color: C.night)),
        title: Text(t, style: const TextStyle(fontWeight: FontWeight.w500)),
        trailing: const Icon(Icons.chevron_right_rounded, color: C.muted),
      );
}
