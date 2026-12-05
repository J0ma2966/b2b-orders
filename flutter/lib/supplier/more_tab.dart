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
import '../theme.dart';
import '../shop/notifications_screen.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'office_screens.dart';
import 'product_form.dart';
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
    void go(Widget w) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => w));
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
        _item(LucideIcons.package, l.t('Каталог'), () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CatalogScreen()))),
        _item(LucideIcons.gift, l.t('Бонусы'), () => go(const BonusesScreen())),
        _item(LucideIcons.repeat2, l.t('Замены'), () => go(const ReplacementsScreen())),
        _item(LucideIcons.undo2, l.t('Возвращённые товары'), () => go(const ReturnedScreen())),
      ]),
      _group(l.t('Деньги')),
      _menu([
        _item(LucideIcons.banknote, l.t('Касса доставщиков'), cash),
        _item(LucideIcons.chartLine, l.t('Отчёты'), () => go(const ReportsScreen())),
        _item(LucideIcons.percent, l.t('Комиссия платформы'), () => go(const CommissionScreen())),
      ]),
      _group(l.t('Компания')),
      _menu([
        _item(LucideIcons.building, l.t('Профиль'), () => go(const CompanyProfileScreen())),
        _item(LucideIcons.users, l.t('Сотрудники и доставщики'), () => go(const TeamScreen())),
        _item(LucideIcons.map, l.t('Территория доставки'), () => go(const TerritoryScreen())),
        _item(LucideIcons.map, l.t('Карта'), () => go(const SupplierMapScreen())),
        _item(LucideIcons.receiptText, l.t('Журнал действий'), () => go(const AuditScreen())),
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

/// «Касса доставщиков», как на сайте: по карточке на доставщика с формой приёма наличных.
class CashOfficeScreen extends StatelessWidget {
  const CashOfficeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final couriers = ((data.cash?['couriers'] as List?) ?? []).cast<Map>().map((c) => c.cast<String, dynamic>()).toList();
    return SupplierPage(
      child: Column(children: [
        const SupplierHeader(),
        Expanded(
          child: RefreshIndicator(
            color: V.violet,
            onRefresh: data.sync,
            child: ListView(padding: const EdgeInsets.only(bottom: 28), children: [
              VBackTitle(l.t('Касса доставщиков'), sub: l.t('Наличные, полученные при доставке, минус принятые от доставщика')),
              if (data.cash == null) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Note(l.t('Касса загрузится, когда появится связь'))),
              if (data.cash != null && couriers.isEmpty) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: VCard(child: Text(l.t('Доставщиков нет'), style: const TextStyle(color: G.g500)))),
              for (final c in couriers) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: _CashCard(c: c)),
            ]),
          ),
        ),
      ]),
    );
  }
}

class _CashCard extends StatefulWidget {
  const _CashCard({required this.c});
  final J c;
  @override
  State<_CashCard> createState() => _CashCardState();
}

class _CashCardState extends State<_CashCard> {
  late final _amount = TextEditingController();
  final _comment = TextEditingController();
  num? _filled;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final c = widget.c;
    final pend = data.pendingHandover(c['courierId'] as String);
    final onHand = ((c['onHand'] as num?) ?? 0) - pend;
    if (_filled != onHand) {
      _filled = onHand;
      _amount.text = onHand > 0 ? onHand.round().toString() : '';
    }
    final handovers = ((c['handovers'] as List?) ?? []).cast<Map>();
    final b = OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: G.g300));
    InputDecoration dec() => InputDecoration(isDense: true, contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12), border: b, enabledBorder: b, focusedBorder: b.copyWith(borderSide: const BorderSide(color: V.violet, width: 1.5)));
    const label = TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: G.g700);
    return VCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text('${c['name']}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: G.g900))),
          Text('${money(onHand)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 20, color: G.g900)),
        ]),
        const SizedBox(height: 8),
        Text(l.t('Сегодня получено {0} сум по {1} заказам', [money((c['today'] as num?) ?? 0), c['todayOrders'] ?? 0]), style: const TextStyle(color: G.g500, fontSize: 14)),
        if (pend > 0) Padding(padding: const EdgeInsets.only(top: 10), child: Note.waiting(l.t('Приём {0} сум ждёт отправки', [money(pend)]))),
        if (onHand > 0) ...[
          const SizedBox(height: 10),
          Text(l.t('Принято, сум'), style: label),
          const SizedBox(height: 4),
          TextField(controller: _amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: dec()),
          const SizedBox(height: 10),
          Text(l.t('Комментарий'), style: label),
          const SizedBox(height: 4),
          TextField(controller: _comment, decoration: dec()),
          const SizedBox(height: 10),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 16), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)), textStyle: const TextStyle(fontFamily: sans, fontSize: 14, fontWeight: FontWeight.w500)),
            onPressed: () async {
              final a = _num(_amount.text);
              if (a == null || a <= 0) return toast(context, l.t('Укажите сумму'));
              final online = context.read<ConnectionMonitor>().online;
              final messenger = ScaffoldMessenger.of(context);
              final comment = _comment.text.trim();
              await data.handover(c['courierId'] as String, a, comment: comment.isEmpty ? null : comment, label: l.t('Касса: {0} — {1} сум', [c['name'], money(a)]));
              _comment.clear();
              messenger.showSnackBar(SnackBar(content: Text(online ? l.t('Сохранено') : l.t('Нет связи. Сохранено на телефоне и уйдёт, когда появится связь'))));
            },
            child: Text(l.t('Принял наличные')),
          ),
        ],
        if (handovers.isNotEmpty) ...[
          const SizedBox(height: 12),
          Container(
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: G.g100)),
            child: Column(children: [
              for (final (i, h) in handovers.take(5).indexed)
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                  decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: G.g100))),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(dateTime(h['at'] as String?).replaceFirst(' ', ', '), style: const TextStyle(fontSize: 14, color: G.g900)),
                        if ('${h['comment'] ?? ''}'.isNotEmpty) Text(l.srv(h['comment']), style: const TextStyle(fontSize: 12, color: G.g500)),
                      ]),
                    ),
                    Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text('${money((h['amount'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: G.g900)),
                      if (((h['diff'] as num?) ?? 0) > 0) Text(l.t('не хватало {0} сум', [money(h['diff'] as num)]), style: const TextStyle(fontSize: 12, color: Color(0xFFDC2626))),
                      if (((h['diff'] as num?) ?? 0) < 0) Text(l.t('лишние {0} сум', [money(-(h['diff'] as num))]), style: const TextStyle(fontSize: 12, color: Color(0xFFB45309))),
                    ]),
                  ]),
                ),
            ]),
          ),
        ],
      ]),
    );
  }
}

/// «Каталог», как на сайте: товары с ценами и остатками по единицам.
class CatalogScreen extends StatefulWidget {
  const CatalogScreen({super.key});
  @override
  State<CatalogScreen> createState() => _CatalogScreenState();
}

class _CatalogScreenState extends State<CatalogScreen> {
  final _q = TextEditingController();
  String _cat = '';

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final base = context.read<ApiClient>().baseUrl;
    void site(String path) => launchUrl(Uri.parse('$base$path'), mode: LaunchMode.externalApplication);
    final cats = {for (final c in data.categories) '${c['id']}': '${c['name']}'};
    final q = _q.text.trim().toLowerCase();
    final rows = data.productList.where((p) => p['archived'] != true && (_cat.isEmpty || p['categoryId'] == _cat) && (q.isEmpty || '${p['name']} ${p['brand'] ?? ''} ${p['sku'] ?? ''}'.toLowerCase().contains(q))).toList();
    final b = OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: G.g200));
    Widget btn(String t, VoidCallback f, {bool primary = false}) => primary
        ? FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)), textStyle: const TextStyle(fontFamily: sans, fontSize: 14, fontWeight: FontWeight.w500)), onPressed: f, child: Text(t))
        : OutlinedButton(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 14), side: const BorderSide(color: G.g300), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)), textStyle: const TextStyle(fontFamily: sans, fontSize: 14, fontWeight: FontWeight.w500)), onPressed: f, child: Text(t));
    return SupplierPage(
      child: Column(children: [
        const SupplierHeader(),
        Expanded(
          child: RefreshIndicator(
            color: V.violet,
            onRefresh: data.sync,
            child: ListView(padding: const EdgeInsets.only(bottom: 28), children: [
              VBackTitle(
                l.t('Каталог'),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  btn(l.t('Загрузить из Excel'), () => site('/supplier/catalog/import')),
                  const SizedBox(width: 8),
                  btn('+ ${l.t('Товар')}', () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const ProductFormScreen())), primary: true),
                ]),
              ),
              VSearch(controller: _q, hint: l.t('Название, бренд, артикул'), onChanged: (_) => setState(() {})),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: DropdownButtonFormField<String>(
                  initialValue: _cat,
                  isExpanded: true,
                  icon: const Icon(LucideIcons.chevronDown, size: 18, color: G.g700),
                  style: const TextStyle(fontSize: 16, color: G.g900, fontFamily: sans),
                  decoration: InputDecoration(contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), border: b, enabledBorder: b, focusedBorder: b),
                  items: [DropdownMenuItem(value: '', child: Text(l.t('Все категории'))), for (final c in cats.entries) DropdownMenuItem(value: c.key, child: Text(c.value))],
                  onChanged: (v) => setState(() => _cat = v ?? ''),
                ),
              ),
              if (rows.isEmpty)
                EmptyNote(LucideIcons.package, data.products.isEmpty ? l.t('Товаров пока нет') : l.t('Ничего не найдено'))
              else
                VList(children: [
                  for (final p in rows)
                    InkWell(
                      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ProductFormScreen(product: p))),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Padding(padding: const EdgeInsets.only(top: 4), child: Photo(((p['photos'] as List?) ?? []).firstOrNull as String?, size: 48, radius: 12, color: G.g100)),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${p['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15, color: G.g900)),
                              if (p['isAvailable'] == false)
                                Padding(
                                  padding: const EdgeInsets.symmetric(vertical: 3),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 1),
                                    decoration: BoxDecoration(color: const Color(0xFFFEF9C3), borderRadius: BorderRadius.circular(99)),
                                    child: Text(l.t('Снят с продажи'), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: Color(0xFF854D0E))),
                                  ),
                                ),
                              Text([cats['${p['categoryId']}'], p['brand'], if ('${p['sku'] ?? ''}'.isNotEmpty) '${l.t('арт.')} ${p['sku']}'].where((x) => x != null && '$x'.isNotEmpty).join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: G.g500, fontSize: 12, height: 1.6)),
                              for (final u in ((p['units'] as List?) ?? []).cast<Map>())
                                Text.rich(
                                  TextSpan(children: [
                                    TextSpan(text: '${u['label']}: '),
                                    TextSpan(text: u['price'] == null ? l.t('цена не задана') : '${money(u['price'] as num)} ${l.t('сум')}', style: TextStyle(fontWeight: FontWeight.w600, color: u['price'] == null ? const Color(0xFFDC2626) : G.g900)),
                                    TextSpan(text: ' · ${l.t('доступно {0}', [qty(((u['available'] as num?) ?? 0) + data.pendingStock(u['id'] as String))])}'),
                                  ]),
                                  style: const TextStyle(color: G.g600, fontSize: 12, height: 1.6),
                                ),
                            ]),
                          ),
                        ]),
                      ),
                    ),
                ]),
            ]),
          ),
        ),
      ]),
    );
  }
}
