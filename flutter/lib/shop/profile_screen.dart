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
import 'more_screens.dart';
import 'notifications_screen.dart';
import 'shop_data.dart';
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
    final data = context.watch<ShopData>();
    final top = MediaQuery.paddingOf(context).top;
    void site(String path) => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}$path'), mode: LaunchMode.externalApplication);
    return ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
      // Шапка как на сайте: лаймовая, во всю ширину, скруглена снизу
      ClipRRect(
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
        child: Container(
          color: C.lime,
          child: Stack(children: [
            Positioned(
              top: -64,
              right: -80,
              child: Container(
                width: 256,
                height: 256,
                decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: const Color(0x0A000000), width: 40)),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(16, top + 24, 16, 24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Headline(lang.t('Профиль'), size: 32),
                const SizedBox(height: 20),
                Row(children: [
                  Container(
                    width: 80,
                    height: 80,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(24)),
                    child: Text(Initials.letters('${shop?['name'] ?? me.fullName}'),
                        style: const TextStyle(color: C.lime, fontFamily: display, fontWeight: FontWeight.w700, fontSize: 24)),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${shop?['name'] ?? ''}',
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 20, height: 1.2)),
                      const SizedBox(height: 4),
                      Text('${owner ? lang.t('Владелец') : lang.t('Сотрудник')} · ${formatPhone(me.phone)}',
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                    ]),
                  ),
                  if (owner) ...[
                    const SizedBox(width: 8),
                    Material(
                      color: C.night,
                      shape: const CircleBorder(),
                      child: InkWell(
                        customBorder: const CircleBorder(),
                        onTap: () => site('/shop/profile/edit'),
                        child: const SizedBox(width: 56, height: 56, child: Icon(Icons.edit_outlined, color: C.lime, size: 22)),
                      ),
                    ),
                  ],
                ]),
              ]),
            ),
          ]),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
        child: CardBox(
          radius: 28,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(lang.t('Язык приложения'), style: const TextStyle(color: C.muted, fontSize: 14, fontWeight: FontWeight.w600)),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(5),
              decoration: BoxDecoration(color: C.page, borderRadius: BorderRadius.circular(18)),
              child: Row(children: [
                _lang(context, lang, 'ru', 'Русский'),
                _lang(context, lang, 'uz', 'Oʻzbekcha'),
              ]),
            ),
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
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
        child: CardBox(
          radius: 28,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Column(children: [
            _row(Icons.location_on_outlined, C.tileYellow, me.shops.length > 1 ? lang.t('Мои точки ({0})', [me.shops.length]) : lang.t('Мои точки'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const PointsScreen()))),
            _line,
            _row(Icons.local_shipping_outlined, C.tileBlue, lang.t('Мои поставщики'), () => ShopShell.of(context).go(0),
                sub: data.suppliers.isEmpty ? null : lang.t('Работаете с {0}', [data.suppliers.length])),
            _line,
            _row(Icons.notifications_none_rounded, C.tilePink, lang.t('Уведомления'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen()))),
            _line,
            _row(Icons.repeat_rounded, C.tileMint, lang.t('Замены'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const ReplacementsScreen()))),
            if (owner) ...[_line, _row(Icons.people_outline_rounded, C.tileViolet, lang.t('Сотрудники'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const TeamScreen())))],
            _line,
            _row(Icons.description_outlined, C.tilePeach, lang.t('Документы'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const DocumentsScreen()))),
            _line,
            _row(Icons.settings_outlined, C.page, lang.t('Настройки'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AccountScreen())),
                sub: lang.t(owner ? 'Данные магазина, пароль, push' : 'Пароль, push-уведомления')),
          ]),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
        child: Material(
          color: C.coralSoft,
          borderRadius: BorderRadius.circular(24),
          child: InkWell(
            borderRadius: BorderRadius.circular(24),
            onTap: () => s.signOut(),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 17),
              child: Text(lang.t('Выйти'), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: Color(0xFF7F1D1D))),
            ),
          ),
        ),
      ),
      Padding(
        padding: const EdgeInsets.all(16),
        child: Text('OptoLink $appVersion', textAlign: TextAlign.center, style: const TextStyle(color: C.muted, fontSize: 12)),
      ),
    ]);
  }

  static const _line = Divider(height: 1, thickness: 1, color: Color(0x0F000000));

  Widget _lang(BuildContext context, Lang lang, String code, String label) => Expanded(
        child: GestureDetector(
          onTap: () => lang.set(code),
          child: Container(
            height: 50,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: lang.code == code ? C.night : Colors.transparent, borderRadius: BorderRadius.circular(14)),
            child: Text(label, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: lang.code == code ? C.lime : C.muted)),
          ),
        ),
      );

  Widget _row(IconData i, Color c, String t, VoidCallback f, {String? sub}) => InkWell(
        onTap: f,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(children: [
            Container(width: 48, height: 48, decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(16)), child: Icon(i, size: 22, color: C.night)),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(t, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                if (sub != null) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 14)),
              ]),
            ),
            const Icon(Icons.chevron_right_rounded, color: Color(0xFF9CA3AF)),
          ]),
        ),
      );
}
