import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../core/api.dart';
import '../core/connection.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../courier/courier_data.dart' show CourierData;
import '../courier/deliveries_screen.dart';
import '../courier/ui.dart' show CourierPage, KHeader;
import '../i18n.dart';
import '../shop/notifications_screen.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'supplier_data.dart';
import 'supplier_shell.dart';
import 'ui.dart';

num? _num(String s) => num.tryParse(s.replaceAll(RegExp(r'\s'), '').replaceAll(',', '.'));

/// «Ещё»: касса доставщиков, свои доставки, язык, профиль, выход.
class MoreTab extends StatelessWidget {
  const MoreTab({super.key});

  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final me = s.me!;
    final sup = me.activeSupplier;
    final base = context.read<ApiClient>().baseUrl;
    void site(String path) => launchUrl(Uri.parse('$base$path'), mode: LaunchMode.externalApplication);
    final delivers = sup?['delivers'] == true || sup?['isDeliverer'] == true;
    void cash() => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CashOfficeScreen()));
    void deliveries() {
      context.read<CourierData>().sync();
      Navigator.of(context).push(MaterialPageRoute<void>(settings: const RouteSettings(name: 'my-deliveries'), builder: (_) => const _MyDeliveries()));
    }

    return ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
      VTitle(l.t('Ещё')),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: VCard(
          child: Row(children: [
            Container(width: 44, height: 44, decoration: BoxDecoration(color: V.violet, borderRadius: BorderRadius.circular(12)), child: const Icon(LucideIcons.building, size: 20, color: Colors.white)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${sup?['name'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: G.g900)),
                Text('${me.fullName} · ${sup?['role'] == 'OWNER' ? l.t('Владелец') : l.t('Администратор')} · ${formatPhone(me.phone)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: G.g500, fontSize: 14)),
              ]),
            ),
          ]),
        ),
      ),
      if (me.suppliers.length > 1)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: VCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(l.t('Мои поставщики'), style: const TextStyle(color: G.g500, fontSize: 13)),
              for (final sp in me.suppliers)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${sp['name']}'),
                  trailing: sp['id'] == sup?['id'] ? const Icon(LucideIcons.circleCheck, color: V.violet) : null,
                  onTap: () async {
                    try {
                      await s.setContext(supplierId: sp['id'] as String);
                      await data.clear();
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
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
        child: VCard(
          color: delivers ? V.violet : Colors.white,
          onTap: delivers ? deliveries : () => site('/supplier/delivery'),
          child: Row(children: [
            const Text('🚚', style: TextStyle(fontSize: 24)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(delivers ? l.t('Режим доставки') : l.t('Сам развожу заказы'), style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: delivers ? Colors.white : G.g900)),
                Text(
                  delivers ? l.t('Маршрут, приёмка по QR, оплата, работа без сети') : l.t('Включите, чтобы доставлять заказы из этого же приложения'),
                  style: TextStyle(fontSize: 14, height: 1.4, color: delivers ? Colors.white.withValues(alpha: 0.85) : G.g500),
                ),
              ]),
            ),
            if (!delivers) const Text('›', style: TextStyle(color: G.g400, fontSize: 16)),
          ]),
        ),
      ),
      _group(l.t('Товары')),
      _menu([
        _item(LucideIcons.package, l.t('Каталог'), () => site('/supplier/catalog')),
        _item(LucideIcons.gift, l.t('Бонусы'), () => site('/supplier/bonuses')),
        _item(LucideIcons.repeat2, l.t('Замены'), () => site('/supplier/replacements')),
        _item(LucideIcons.undo2, l.t('Возвращённые товары'), () => site('/supplier/returned')),
      ]),
      _group(l.t('Деньги')),
      _menu([
        _item(LucideIcons.banknote, l.t('Касса доставщиков'), cash),
        _item(LucideIcons.chartLine, l.t('Отчёты'), () => site('/supplier/reports')),
        _item(LucideIcons.percent, l.t('Комиссия платформы'), () => site('/supplier/commission')),
      ]),
      _group(l.t('Компания')),
      _menu([
        _item(LucideIcons.building, l.t('Профиль'), () => site('/supplier/profile')),
        _item(LucideIcons.users, l.t('Сотрудники и доставщики'), () => site('/supplier/team')),
        _item(LucideIcons.map, l.t('Территория доставки'), () => site('/supplier/territory')),
        _item(LucideIcons.map, l.t('Карта'), () => site('/supplier/map')),
        _item(LucideIcons.receiptText, l.t('Журнал действий'), () => site('/supplier/audit')),
      ]),
      _group(l.t('Мой профиль')),
      _menu([
        _item(LucideIcons.userRound, l.t('Профиль, пароль, уведомления'), () => site('/account'), thin: true),
        _item(LucideIcons.bell, l.t('Уведомления'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen())), thin: true),
        _item(LucideIcons.lock, l.t('Политика конфиденциальности'), () => site('/privacy'), thin: true),
        _item(LucideIcons.logOut, l.t('Выйти'), () => s.signOut(), danger: true),
      ]),
      Padding(padding: const EdgeInsets.all(16), child: Text('OptoLink $appVersion', textAlign: TextAlign.center, style: const TextStyle(color: G.g400, fontSize: 12))),
    ]);
  }

  Widget _group(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 6),
        child: Text(t.toUpperCase(), style: const TextStyle(color: G.g500, fontSize: 12, fontWeight: FontWeight.w500, letterSpacing: 0.3)),
      );

  Widget _menu(List<Widget> rows) => VList(children: rows);

  Widget _item(IconData icon, String title, VoidCallback onTap, {bool thin = false, bool danger = false}) => InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(children: [
              Container(width: 36, height: 36, decoration: BoxDecoration(color: V.violetBg, borderRadius: BorderRadius.circular(12)), child: Icon(icon, size: 18, color: V.violet)),
              const SizedBox(width: 12),
              Expanded(child: Text(title, style: TextStyle(fontSize: 15, color: danger ? const Color(0xFFDC2626) : G.g900))),
              if (!danger) thin ? const Text('›', style: TextStyle(color: G.g400, fontSize: 16)) : const Icon(LucideIcons.chevronRight, size: 16, color: G.g300),
            ]),
          ),
        ),
      );
}

/// Доставки владельца, который развозит сам: тот же экран, что у доставщика.
class _MyDeliveries extends StatelessWidget {
  const _MyDeliveries();
  @override
  Widget build(BuildContext context) => CourierPage(child: Column(children: [KHeader(context.t('Мои доставки')), const Expanded(child: DeliveriesTab(embedded: true))]));
}

/// Касса: сколько наличных у каждого доставщика и приём денег.
class CashOfficeScreen extends StatelessWidget {
  const CashOfficeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final couriers = ((data.cash?['couriers'] as List?) ?? []).cast<Map>().map((c) => c.cast<String, dynamic>()).toList();
    num pendAll = 0;
    for (final c in couriers) {
      pendAll += data.pendingHandover(c['courierId'] as String);
    }
    return SupplierPage(
      child: Column(children: [
        VHeader(l.t('Касса доставщиков')),
        Expanded(
          child: RefreshIndicator(
            color: V.violet,
            onRefresh: data.sync,
            child: ListView(padding: const EdgeInsets.fromLTRB(12, 4, 12, 24), children: [
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF5B21B6), Color(0xFF7C3AED)]), borderRadius: BorderRadius.circular(22)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('Наличные у доставщиков'), style: const TextStyle(color: Colors.white70, fontSize: 13)),
                  Text.rich(TextSpan(children: [
                    TextSpan(text: money(((data.cash?['totalOnHand'] as num?) ?? 0) - pendAll), style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800)),
                    TextSpan(text: ' ${l.t('сум')}', style: const TextStyle(fontSize: 15)),
                  ]), style: const TextStyle(color: Colors.white)),
                ]),
              ),
              if (data.cash == null) Padding(padding: const EdgeInsets.only(top: 10), child: Note(l.t('Касса загрузится, когда появится связь'))),
              for (final c in couriers)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Builder(builder: (context) {
                    final pend = data.pendingHandover(c['courierId'] as String);
                    final onHand = ((c['onHand'] as num?) ?? 0) - pend;
                    return VCard(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          VInitials(Initials.letters('${c['name']}')),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${c['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                              Text(l.t('Сегодня: {0} сум, заказов {1}', [money((c['today'] as num?) ?? 0), c['todayOrders'] ?? 0]), style: const TextStyle(color: V.muted, fontSize: 12.5)),
                            ]),
                          ),
                          Text(money(onHand), style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17, color: onHand > 0 ? V.violet : V.muted)),
                        ]),
                        if (pend > 0) Padding(padding: const EdgeInsets.only(top: 10), child: Note.waiting(l.t('Приём {0} сум ждёт отправки', [money(pend)]))),
                        if (onHand > 0)
                          Padding(
                            padding: const EdgeInsets.only(top: 10),
                            child: OutlinedButton(
                              style: OutlinedButton.styleFrom(foregroundColor: V.violet, minimumSize: const Size.fromHeight(46)),
                              onPressed: () => _accept(context, c, onHand),
                              child: Text(l.t('Принять наличные')),
                            ),
                          ),
                      ]),
                    );
                  }),
                ),
            ]),
          ),
        ),
      ]),
    );
  }

  void _accept(BuildContext context, J c, num onHand) {
    final l = context.read<Lang>();
    final data = context.read<SupplierData>();
    final amount = TextEditingController(text: money(onHand));
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (ctx) => Theme(
        data: supplierTheme(),
        child: StatefulBuilder(builder: (ctx, set) {
          final a = _num(amount.text);
          final diff = a == null ? 0 : onHand - a;
          return Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 20 + MediaQuery.viewInsetsOf(ctx).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(l.t('Принять наличные'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
              Text('${c['name']} · ${l.t('на руках {0} сум', [money(onHand)])}', style: const TextStyle(color: V.muted, fontSize: 13)),
              const SizedBox(height: 14),
              TextField(
                controller: amount,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
                decoration: InputDecoration(suffixText: l.t('сум'), fillColor: V.page),
                onChanged: (_) => set(() {}),
              ),
              if (diff != 0) Padding(padding: const EdgeInsets.only(top: 8), child: Note(l.t('Расхождение: {0} сум', [money(diff)]), fg: V.amber, bg: V.amberSoft)),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: a == null || a <= 0
                    ? null
                    : () async {
                        final online = ctx.read<ConnectionMonitor>().online;
                        final messenger = ScaffoldMessenger.of(ctx);
                        final nav = Navigator.of(ctx);
                        await data.handover(c['courierId'] as String, a, label: l.t('Касса: {0} — {1} сум', [c['name'], money(a)]));
                        nav.pop();
                        messenger.showSnackBar(SnackBar(content: Text(online ? l.t('Сохранено') : l.t('Нет связи. Сохранено на телефоне и уйдёт, когда появится связь'))));
                      },
                child: Text(l.t('Подтвердить')),
              ),
            ]),
          );
        }),
      ),
    );
  }
}
