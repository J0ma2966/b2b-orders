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
    return ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
      VTitle(l.t('Ещё'), sub: '${sup?['name'] ?? ''}'),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: VCard(
          child: Row(children: [
            VInitials(Initials.letters(me.fullName), size: 48),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(me.fullName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                Text('${sup?['role'] == 'OWNER' ? l.t('Владелец') : l.t('Администратор')} · ${formatPhone(me.phone)}', style: const TextStyle(color: V.muted, fontSize: 13)),
              ]),
            ),
          ]),
        ),
      ),
      _group(l.t('Деньги')),
      _menu([
        _item(Icons.payments_outlined, l.t('Касса доставщиков'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CashOfficeScreen())),
            trailing: data.cash == null ? null : '${money((data.cash!['totalOnHand'] as num?) ?? 0)} ${l.t('сум')}'),
      ]),
      if (sup?['isDeliverer'] == true) ...[
        _group(l.t('Доставка')),
        _menu([
          _item(Icons.local_shipping_outlined, l.t('Мои доставки'), () {
            context.read<CourierData>().sync();
            Navigator.of(context).push(MaterialPageRoute<void>(settings: const RouteSettings(name: 'my-deliveries'), builder: (_) => const _MyDeliveries()));
          }),
        ]),
      ],
      _group(l.t('На сайте')),
      _menu([
        _item(Icons.add_box_outlined, l.t('Новый товар и фото'), () => site('/supplier/products'), external: true),
        _item(Icons.card_giftcard_rounded, l.t('Акции и бонусы'), () => site('/supplier/promotions'), external: true),
        _item(Icons.groups_outlined, l.t('Команда'), () => site('/supplier/team'), external: true),
        _item(Icons.bar_chart_rounded, l.t('Отчёты'), () => site('/supplier/reports'), external: true),
      ]),
      _group(l.t('Приложение')),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: VCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(l.t('Язык приложения'), style: const TextStyle(color: V.muted, fontSize: 13)),
            const SizedBox(height: 8),
            Row(children: [
              for (final (code, label) in const [('ru', 'Русский'), ('uz', 'Oʻzbekcha')])
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 3),
                    child: GestureDetector(
                      onTap: () => l.set(code),
                      child: Container(
                        height: 44,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: l.code == code ? V.violet : V.page, borderRadius: BorderRadius.circular(12)),
                        child: Text(label, style: TextStyle(fontWeight: FontWeight.w700, color: l.code == code ? Colors.white : V.ink)),
                      ),
                    ),
                  ),
                ),
            ]),
          ]),
        ),
      ),
      if (me.suppliers.length > 1)
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
          child: VCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(l.t('Мои поставщики'), style: const TextStyle(color: V.muted, fontSize: 13)),
              for (final sp in me.suppliers)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${sp['name']}'),
                  trailing: sp['id'] == sup?['id'] ? const Icon(Icons.check_circle_rounded, color: V.violet) : null,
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
        padding: const EdgeInsets.fromLTRB(12, 14, 12, 0),
        child: OutlinedButton.icon(onPressed: () => s.signOut(), icon: const Icon(Icons.logout_rounded, size: 20), label: Text(l.t('Выйти из аккаунта'))),
      ),
      Padding(padding: const EdgeInsets.all(16), child: Text('OptoLink $appVersion', textAlign: TextAlign.center, style: const TextStyle(color: V.muted, fontSize: 12))),
    ]);
  }

  Widget _group(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
        child: Text(t.toUpperCase(), style: const TextStyle(color: V.muted, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.6)),
      );

  Widget _menu(List<Widget> rows) => Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: VCard(padding: const EdgeInsets.symmetric(vertical: 4), child: Column(children: rows)));

  Widget _item(IconData icon, String title, VoidCallback onTap, {String? trailing, bool external = false}) => ListTile(
        onTap: onTap,
        leading: Container(width: 38, height: 38, decoration: BoxDecoration(color: V.violetBg, borderRadius: BorderRadius.circular(10)), child: Icon(icon, size: 20, color: V.violet)),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          if (trailing != null) Text(trailing, style: const TextStyle(fontWeight: FontWeight.w700, color: V.ink)),
          Icon(external ? Icons.open_in_new_rounded : Icons.chevron_right_rounded, color: V.muted, size: external ? 18 : 24),
        ]),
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
