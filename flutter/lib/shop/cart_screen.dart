import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/offline_bar.dart';
import '../ui/widgets.dart';
import 'shop_data.dart';
import 'shop_shell.dart';

/// Корзина: по одной на поставщика, у каждой своя кнопка «Оформить».
/// Корзина как на сайте: поставщики с галочками, общая сумма, одна форма и «Оформить все».
/// Количество меняется на экране корзины поставщика (нажмите на поставщика).
class CartTab extends StatefulWidget {
  const CartTab({super.key});
  @override
  State<CartTab> createState() => _CartTabState();
}

class _CartTabState extends State<CartTab> {
  final Set<String> _off = {}; // снятые галочки
  String _pay = 'CASH';
  TextEditingController? _address, _name, _phone;
  final _comment = TextEditingController();
  final _formKey = GlobalKey();
  Map<String, String> _err = {};

  bool _filled = false;
  void _initForm(ShopData data) {
    _address ??= TextEditingController();
    _name ??= TextEditingController();
    _phone ??= TextEditingController();
    if (_filled || data.checkoutDefaults.isEmpty) return;
    _filled = true;
    final d = data.checkoutDefaults;
    if (_address!.text.isEmpty) _address!.text = '${d['deliveryAddress'] ?? ''}';
    if (_name!.text.isEmpty) _name!.text = '${d['contactName'] ?? ''}';
    if (_phone!.text.isEmpty) _phone!.text = formatLocal('${d['contactPhone'] ?? ''}');
  }

  static List<String> blockersOf(CartGroup g) {
    final min = g.server?['minOrderTotal'] as num?;
    final b = g.blockers.where((x) => x != 'below_min_total' || (min != null && g.total < min)).toList();
    if (min != null && g.total < min && !b.contains('below_min_total')) b.add('below_min_total');
    return b;
  }

  Future<void> _submit(List<CartGroup> groups) async {
    final l = context.read<Lang>();
    final phone = normalizePhone(_phone?.text ?? '');
    setState(() => _err = {
          if ((_address?.text.trim() ?? '').isEmpty) 'address': l.t('Укажите адрес доставки'),
          if ((_name?.text.trim() ?? '').isEmpty) 'name': l.t('Укажите контактное лицо'),
          if (phone == null) 'phone': l.t('Неверный номер телефона'),
        });
    if (_err.isNotEmpty) return;
    final data = context.read<ShopData>();
    final online = context.read<ConnectionMonitor>().online;
    final shell = ShopShell.of(context);
    final messenger = ScaffoldMessenger.of(context);
    for (final g in groups) {
      final dates = (g.server?['deliveryDates'] as List?)?.cast<String>();
      await data.checkout(
        g.supplierId,
        g.supplierName,
        {
          'paymentMethod': _pay,
          'deliveryAddress': _address!.text.trim(),
          'contactName': _name!.text.trim(),
          'contactPhone': phone,
          if (dates != null && dates.isNotEmpty) 'deliveryDate': dates.first,
          if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim(),
        },
        label: l.t('Заказ: {0}, {1} сум', [g.supplierName, money(g.total)]),
      );
    }
    if (!mounted) return;
    _comment.clear();
    shell.go(2);
    messenger.showSnackBar(SnackBar(
      content: Text(online ? l.t('Оформлено заказов: {0}', [groups.length]) : l.t('Нет связи. Заказ сохранён и уйдёт, когда появится связь')),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final l = context.watch<Lang>();
    _initForm(data);
    final groups = data.carts();
    final count = groups.fold<int>(0, (s, g) => s + g.lines.length);
    final selected = groups.where((g) => !_off.contains(g.supplierId)).toList();
    final ready = selected.where((g) => blockersOf(g).isEmpty).toList();
    final total = ready.fold<num>(0, (s, g) => s + g.total);
    final selLines = selected.fold<int>(0, (s, g) => s + g.lines.length);
    final list = RefreshIndicator(
      color: C.night,
      onRefresh: data.syncCart,
      child: ListView(padding: EdgeInsets.only(bottom: navGap(context) + (groups.isEmpty ? 0 : 84)), children: [
        PageTitle(context.t('Корзина'), badge: count),
        if (groups.isEmpty)
          EmptyState(
            icon: Icons.shopping_cart_outlined,
            title: context.t('Корзина пуста'),
            text: context.t('Откройте поставщика и добавьте товары — корзина работает и без интернета.'),
            action: context.t('К поставщикам'),
            onAction: () => ShopShell.of(context).go(0),
          )
        else ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: CardBox(
              radius: 24,
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => setState(() => selected.length == groups.length ? _off.addAll(groups.map((g) => g.supplierId)) : _off.clear()),
                  child: Row(children: [
                    _Check(selected.length == groups.length),
                    const SizedBox(width: 10),
                    Text(l.t('Выбрать все'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                    const SizedBox(width: 10),
                    Text('$selLines/$count', style: const TextStyle(color: C.muted, fontSize: 15)),
                  ]),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFFDC2626),
                    side: const BorderSide(color: Color(0xFFFECACA)),
                    minimumSize: const Size(0, 40),
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    shape: const StadiumBorder(),
                  ),
                  onPressed: selected.isEmpty
                      ? null
                      : () async {
                          for (final g in selected) {
                            for (final line in g.lines) {
                              await data.setQty(g.supplierId, line.unitId, 0, label: '${line.name} — 0 ${line.unitLabel}');
                            }
                          }
                        },
                  icon: const Icon(Icons.delete_outline_rounded, size: 18),
                  label: Text(l.t('Удалить выбранные'), style: const TextStyle(fontWeight: FontWeight.w700)),
                ),
              ]),
            ),
          ),
          for (final g in groups)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: _SummaryCard(g, on: !_off.contains(g.supplierId), onToggle: () => setState(() => _off.contains(g.supplierId) ? _off.remove(g.supplierId) : _off.add(g.supplierId))),
            ),
          Padding(
            key: _formKey,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 0),
            child: CardBox(
              radius: 24,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Headline(l.t('Оформить сразу'), size: 20),
                const SizedBox(height: 14),
                _label(l.t('Способ оплаты')),
                DropdownButtonFormField<String>(
                  initialValue: _pay,
                  decoration: const InputDecoration(fillColor: Colors.white),
                  items: [for (final (v, t) in [('CASH', l.t('Наличные')), ('CARD', l.t('Банковская карта')), ('TRANSFER', l.t('Безналичный расчёт'))]) DropdownMenuItem(value: v, child: Text(t))],
                  onChanged: (v) => setState(() => _pay = v ?? 'CASH'),
                ),
                const SizedBox(height: 12),
                _label(l.t('Адрес доставки')),
                TextField(controller: _address, maxLines: 2, minLines: 1, decoration: InputDecoration(errorText: _err['address'], fillColor: Colors.white)),
                const SizedBox(height: 12),
                _label(l.t('Контактное лицо')),
                TextField(controller: _name, decoration: InputDecoration(errorText: _err['name'], fillColor: Colors.white)),
                const SizedBox(height: 12),
                _label(l.t('Телефон')),
                PhoneField(controller: _phone!, errorText: _err['phone']),
                const SizedBox(height: 12),
                _label(l.t('Комментарий')),
                TextField(controller: _comment, maxLines: 4, minLines: 3, decoration: const InputDecoration(fillColor: Colors.white)),
                const SizedBox(height: 8),
                Text(l.t('Дата доставки у каждого поставщика — ближайшая доступная'), style: const TextStyle(color: C.muted, fontSize: 12)),
                const SizedBox(height: 14),
                FilledButton(
                  style: limeButton(),
                  onPressed: ready.isEmpty ? null : () => _submit(ready),
                  child: Text(l.t('Оформить все ({0}) на {1} сум', [ready.length, money(total)])),
                ),
              ]),
            ),
          ),
        ],
      ]),
    );
    if (groups.isEmpty) return list;
    return Stack(children: [
      Positioned.fill(child: list),
      // Плашка с итогом над нижней панелью, как на сайте
      Positioned(
        left: 16,
        right: 16,
        bottom: navGap(context) - 8,
        child: Container(
          padding: const EdgeInsets.fromLTRB(18, 10, 10, 10),
          decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(24), boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 16, offset: Offset(0, 6))]),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.t('Итого · поставщиков: {0}', [ready.length]), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
                Money(total, size: 22, displayFont: true),
              ]),
            ),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: C.night, foregroundColor: Colors.white, minimumSize: const Size(0, 52), padding: const EdgeInsets.symmetric(horizontal: 18), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18))),
              onPressed: ready.isEmpty
                  ? null
                  : () {
                      final c = _formKey.currentContext;
                      if (c != null) Scrollable.ensureVisible(c, duration: const Duration(milliseconds: 350), alignment: 0.1);
                    },
              iconAlignment: IconAlignment.end,
              icon: const Icon(Icons.arrow_forward_rounded, size: 20, color: C.lime),
              label: Text(l.t('Оформить'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            ),
          ]),
        ),
      ),
    ]);
  }

}

class _Check extends StatelessWidget {
  const _Check(this.on);
  final bool on;
  @override
  Widget build(BuildContext context) => Container(
        width: 20,
        height: 20,
        decoration: BoxDecoration(color: on ? C.lime : Colors.white, borderRadius: BorderRadius.circular(4), border: on ? null : Border.all(color: const Color(0x33000000), width: 1.5)),
        child: on ? const Icon(Icons.check_rounded, size: 18, color: C.night) : null,
      );
}

/// Поставщик в корзине: галочка, логотип, сумма, позиции и отметка о минимальной сумме.
class _SummaryCard extends StatelessWidget {
  const _SummaryCard(this.g, {required this.on, required this.onToggle});
  final CartGroup g;
  final bool on;
  final VoidCallback onToggle;
  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final l = context.watch<Lang>();
    final sup = data.suppliers.where((s) => s['id'] == g.supplierId).firstOrNull;
    final logo = sup?['logo'] as String?;
    final min = g.server?['minOrderTotal'] as num?;
    final dates = (g.server?['deliveryDates'] as List?)?.cast<String>();
    final blockers = _CartTabState.blockersOf(g);
    void open() => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierCartScreen(supplierId: g.supplierId)));
    return CardBox(
      radius: 24,
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          GestureDetector(onTap: onToggle, behavior: HitTestBehavior.opaque, child: Padding(padding: const EdgeInsets.only(right: 12, top: 8, bottom: 8), child: _Check(on))),
          Expanded(
            child: GestureDetector(
              onTap: open,
              behavior: HitTestBehavior.opaque,
              child: Row(children: [
                logo != null ? Photo(logo, size: 48, radius: 14, fit: BoxFit.cover) : Initials(g.supplierName, size: 48),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(g.supplierName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 18, height: 1.2)),
                    Text(dates != null && dates.isNotEmpty ? l.t('Доставка {0}', [dayMonth(dates.first, l.code)]) : l.t('Позиций: {0}', [g.lines.length]),
                        maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 14)),
                  ]),
                ),
                const SizedBox(width: 8),
                Text('${money(g.total).replaceAll(RegExp(r'\s'), ' ')} ${l.t('сум')}', style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 17)),
              ]),
            ),
          ),
        ]),
        const SizedBox(height: 6),
        for (final line in g.lines)
          GestureDetector(
            onTap: open,
            behavior: HitTestBehavior.opaque,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Row(children: [
                const SizedBox(width: 34),
                Expanded(child: Text('${line.name} · ${qty(line.qty)} ${line.unitLabel}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15))),
                const SizedBox(width: 10),
                Text('${money(line.total)} ${l.t('сум')}', style: const TextStyle(fontSize: 15)),
                if (line.pending) const Padding(padding: EdgeInsets.only(left: 6), child: Icon(Icons.schedule_send_rounded, size: 15, color: C.muted)),
              ]),
            ),
          ),
        const SizedBox(height: 6),
        if (blockers.isEmpty)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
            decoration: BoxDecoration(color: const Color(0xFFF0F7E0), borderRadius: BorderRadius.circular(16)),
            child: Row(children: [
              const Icon(Icons.check_rounded, size: 18, color: C.limeDark),
              const SizedBox(width: 8),
              Expanded(child: Text(l.t(min != null && min > 0 ? 'Минимальная сумма набрана' : 'Можно оформлять'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: C.limeDark))),
            ]),
          )
        else
          for (final b in blockers) _Note(blockerText(l, b, min)),
      ]),
    );
  }
}

/// Корзина одного поставщика, как на сайте: позиции с количеством, итог, долг, форма и «Оформить заказ».
/// Без связи заказ встаёт в очередь с ключом повтора и уходит, когда связь появится.
class SupplierCartScreen extends StatefulWidget {
  const SupplierCartScreen({super.key, required this.supplierId});
  final String supplierId;
  @override
  State<SupplierCartScreen> createState() => _SupplierCartScreenState();
}

class _SupplierCartScreenState extends State<SupplierCartScreen> {
  String _pay = 'CASH';
  TextEditingController? _address, _name, _phone;
  final _comment = TextEditingController();
  String? _date;
  Map<String, String> _err = {};

  Future<void> _submit(CartGroup g) async {
    final l = context.read<Lang>();
    final phone = normalizePhone(_phone!.text);
    setState(() => _err = {
          if (_address!.text.trim().isEmpty) 'address': l.t('Укажите адрес доставки'),
          if (_name!.text.trim().isEmpty) 'name': l.t('Укажите контактное лицо'),
          if (phone == null) 'phone': l.t('Неверный номер телефона'),
        });
    if (_err.isNotEmpty) return;
    final data = context.read<ShopData>();
    final online = context.read<ConnectionMonitor>().online;
    final shell = ShopShell.of(context);
    final nav = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    await data.checkout(
      g.supplierId,
      g.supplierName,
      {
        'paymentMethod': _pay,
        'deliveryAddress': _address!.text.trim(),
        'contactName': _name!.text.trim(),
        'contactPhone': phone,
        'deliveryDate': ?_date,
        if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim(),
      },
      label: l.t('Заказ: {0}, {1} сум', [g.supplierName, money(g.total)]),
    );
    if (!mounted) return;
    nav.popUntil((r) => r.isFirst);
    shell.go(2);
    messenger.showSnackBar(SnackBar(content: Text(online ? l.t('Заказ отправлен поставщику') : l.t('Нет связи. Заказ сохранён и уйдёт, когда появится связь'))));
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final l = context.watch<Lang>();
    final g = data.carts().where((x) => x.supplierId == widget.supplierId).firstOrNull;
    final d = data.checkoutDefaults;
    _address ??= TextEditingController(text: '${d['deliveryAddress'] ?? ''}');
    _name ??= TextEditingController(text: '${d['contactName'] ?? ''}');
    _phone ??= TextEditingController(text: formatLocal('${d['contactPhone'] ?? ''}'));
    final sName = g?.supplierName ?? '${data.suppliers.where((x) => x['id'] == widget.supplierId).firstOrNull?['name'] ?? ''}';
    final header = Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(l.t('Корзина'), style: const TextStyle(fontFamily: display, fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: -0.4, color: C.night)),
        const SizedBox(height: 6),
        GestureDetector(
          onTap: () => Navigator.of(context).pop(),
          child: Text('← $sName', style: const TextStyle(color: C.limeDark, fontWeight: FontWeight.w600, fontSize: 15)),
        ),
      ]),
    );
    if (g == null) {
      return AppPage(child: ListView(children: [header, EmptyState(icon: Icons.shopping_cart_outlined, title: l.t('Корзина пуста'))]));
    }
    final server = g.server;
    final min = server?['minOrderTotal'] as num?;
    final bonuses = ((server?['bonuses'] as List?) ?? []).cast<Map>();
    final payment = server?['payment'] as Map?;
    final dates = (server?['deliveryDates'] as List?)?.cast<String>() ?? const <String>[];
    if (dates.isNotEmpty && !dates.contains(_date)) _date = dates.first;
    final blockers = _CartTabState.blockersOf(g);
    final account = ((data.debts?['accounts'] as List?) ?? []).cast<Map>().where((a) => a['supplierId'] == g.supplierId).firstOrNull;
    final balance = (payment?['balance'] as num?) ?? 0;
    final overdue = (account?['overdueAmount'] as num?) ?? 0;
    final required = (payment?['required'] as num?) ?? 0;
    const wd = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    Widget pair(String a, String b, {bool bold = false}) => Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Row(children: [
            Expanded(child: Text(a, style: bold ? const TextStyle(fontWeight: FontWeight.w700, fontSize: 17) : const TextStyle(color: Color(0xFF4B5563), fontSize: 14))),
            Text(b, style: bold ? const TextStyle(fontWeight: FontWeight.w700, fontSize: 17) : const TextStyle(fontSize: 14)),
          ]),
        );
    return AppPage(
      child: ListView(padding: const EdgeInsets.only(bottom: 32), children: [
        header,
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: CardBox(
            radius: 16,
            padding: EdgeInsets.zero,
            child: Column(children: [
              for (final (n, line) in g.lines.indexed)
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  decoration: BoxDecoration(border: n == 0 ? null : const Border(top: BorderSide(color: Color(0xFFF3F4F6)))),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Expanded(child: Text(line.name, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15, height: 1.35))),
                      const SizedBox(width: 12),
                      Text('${money(line.total)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15)),
                    ]),
                    Text('${money(line.price)} ${l.t('сум')} / ${line.unitLabel} · ${l.t('в наличии {0}', [qty(line.available ?? 0)])}', style: const TextStyle(color: C.muted, fontSize: 12)),
                    if (line.note == 'priceChanged') Text(l.t('Цена изменилась'), style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12)),
                    if (line.note == 'unavailable') Text(l.t('Снят с продажи — уберётся при оформлении'), style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12)),
                    if (line.pending) Text(l.t('ждёт отправки'), style: const TextStyle(color: C.muted, fontSize: 12)),
                    const SizedBox(height: 8),
                    _QtyEdit(key: ValueKey('${line.unitId}:${line.qty}'), line: line),
                  ]),
                ),
              for (final b in bonuses)
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                  decoration: const BoxDecoration(border: Border(top: BorderSide(color: Color(0xFFF3F4F6)))),
                  child: Row(children: [
                    const Text('🎁 '),
                    Expanded(child: Text('${l.t('Подарок')}: ${b['name']} — ${qty(b['qty'] as num)} ${b['unitLabel']}', style: const TextStyle(fontSize: 14))),
                  ]),
                ),
            ]),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: CardBox(
            radius: 16,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              pair(l.t('Итого'), '${money(g.total)} ${l.t('сум')}', bold: true),
              const SizedBox(height: 6),
              if (balance > 0) pair(l.t('Ваш долг поставщику'), '${money(balance)} ${l.t('сум')}'),
              if (overdue > 0)
                Container(
                  margin: const EdgeInsets.only(top: 6),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: const Color(0xFFFEF2F2), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFFECACA))),
                  child: Text(l.t('Долг {0} сум просрочен на {1} дн. Пока он не погашен, заказ нужно оплатить полностью при получении.', [money(overdue), account?['overdueDays'] ?? 0]),
                      style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 14, height: 1.4)),
                ),
              if (required > 0)
                Container(
                  margin: const EdgeInsets.only(top: 10),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(color: const Color(0xFFF9FAFB), borderRadius: BorderRadius.circular(8)),
                  child: Row(children: [
                    Expanded(child: Text(l.t('При получении оплатить не менее'), style: const TextStyle(fontSize: 14))),
                    const SizedBox(width: 12),
                    Text('${money(required)} ${l.t('сум')}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                  ]),
                ),
              for (final b in blockers) Padding(padding: const EdgeInsets.only(top: 10), child: _Note(blockerText(l, b, min))),
              const SizedBox(height: 14),
              _label(l.t('Способ оплаты')),
              DropdownButtonFormField<String>(
                initialValue: _pay,
                decoration: const InputDecoration(fillColor: Colors.white),
                items: [for (final (v, t) in [('CASH', l.t('Наличные')), ('CARD', l.t('Банковская карта')), ('TRANSFER', l.t('Безналичный расчёт'))]) DropdownMenuItem(value: v, child: Text(t))],
                onChanged: (v) => setState(() => _pay = v ?? 'CASH'),
              ),
              const SizedBox(height: 12),
              _label(l.t('Адрес доставки')),
              TextField(controller: _address, maxLines: 2, minLines: 1, decoration: InputDecoration(errorText: _err['address'], fillColor: Colors.white)),
              const SizedBox(height: 12),
              _label(l.t('Контактное лицо')),
              TextField(controller: _name, decoration: InputDecoration(errorText: _err['name'], fillColor: Colors.white)),
              const SizedBox(height: 12),
              _label(l.t('Телефон')),
              PhoneField(controller: _phone!, errorText: _err['phone']),
              if (dates.isNotEmpty) ...[
                const SizedBox(height: 12),
                _label(l.t('Дата доставки')),
                DropdownButtonFormField<String>(
                  initialValue: _date,
                  decoration: const InputDecoration(fillColor: Colors.white),
                  items: [for (final x in dates) DropdownMenuItem(value: x, child: Text('${l.t(wd[DateTime.parse(x).weekday - 1])}, ${dateShort(x, l.code)}'))],
                  onChanged: (v) => setState(() => _date = v),
                ),
                const SizedBox(height: 4),
                Text(l.t('Поставщик доставляет только в эти дни'), style: const TextStyle(color: C.muted, fontSize: 12)),
              ],
              const SizedBox(height: 12),
              _label(l.t('Комментарий')),
              TextField(controller: _comment, maxLines: 4, minLines: 3, decoration: InputDecoration(fillColor: Colors.white, hintText: l.t('Например: звонить за час, вход со двора'))),
              const SizedBox(height: 14),
              FilledButton(style: limeButton(), onPressed: blockers.isEmpty ? () => _submit(g) : null, child: Text(l.t('Оформить заказ'))),
            ]),
          ),
        ),
      ]),
    );
  }
}

/// Количество в строке корзины: поле, «ОК» и «×», как на сайте.
class _QtyEdit extends StatefulWidget {
  const _QtyEdit({super.key, required this.line});
  final CartLine line;
  @override
  State<_QtyEdit> createState() => _QtyEditState();
}

class _QtyEditState extends State<_QtyEdit> {
  late final _c = TextEditingController(text: qty(widget.line.qty));
  @override
  Widget build(BuildContext context) {
    final data = context.read<ShopData>();
    final line = widget.line;
    void apply() {
      final v = num.tryParse(_c.text.trim().replaceAll(',', '.'));
      if (v == null || v < 0) return;
      var q = line.fraction ? v : v.floor();
      final max = line.available;
      if (max != null && q > max) q = max;
      if (q > 0 && q < line.minOrderQty) q = line.minOrderQty;
      FocusScope.of(context).unfocus();
      data.setQty(line.supplierId, line.unitId, q, label: '${line.name} — ${qty(q)} ${line.unitLabel}');
    }

    Widget btn(Widget child, VoidCallback f, {bool border = true}) => Material(
          color: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: border ? const BorderSide(color: Color(0x26000000)) : BorderSide.none),
          child: InkWell(borderRadius: BorderRadius.circular(12), onTap: f, child: SizedBox(width: 52, height: 46, child: Center(child: child))),
        );
    return Row(children: [
      Expanded(
        child: SizedBox(
          height: 46,
          child: TextField(
            controller: _c,
            keyboardType: TextInputType.numberWithOptions(decimal: line.fraction),
            onSubmitted: (_) => apply(),
            decoration: const InputDecoration(fillColor: Colors.white, contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10)),
          ),
        ),
      ),
      const SizedBox(width: 6),
      btn(const Text('OK', style: TextStyle(fontWeight: FontWeight.w500, fontSize: 14)), apply),
      const SizedBox(width: 6),
      btn(const Text('×', style: TextStyle(fontSize: 18, color: Color(0xFF4B5563))), () => data.setQty(line.supplierId, line.unitId, 0, label: '${line.name} — 0'), border: false),
    ]);
  }
}

String blockerText(Lang l, String b, num? min) => switch (b) {
      'below_min_total' => l.t('Минимальная сумма заказа {0} сум', [money(min ?? 0)]),
      'orders_disabled' => l.t('Поставщик временно не принимает заказы'),
      'supplier_unavailable' => l.t('Поставщик сейчас недоступен для вашего магазина'),
      'over_credit_limit' => l.t('Превышен кредитный лимит у этого поставщика'),
      'owner_only' => l.t('Оформить заказ может только владелец магазина'),
      'shop_blocked' => l.t('Магазин заблокирован, заказы недоступны'),
      _ => b,
    };

class _Note extends StatelessWidget {
  const _Note(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: C.coralSoft, borderRadius: BorderRadius.circular(12)),
        child: Text(text, style: const TextStyle(color: Color(0xFF7A2410), fontSize: 13)),
      );
}

Widget _label(String t) => Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(t, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Color(0xFF374151))));
