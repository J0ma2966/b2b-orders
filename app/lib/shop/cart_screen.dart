import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'shop_data.dart';
import 'shop_shell.dart';

/// Корзина: по одной на поставщика, у каждой своя кнопка «Оформить».
class CartTab extends StatelessWidget {
  const CartTab({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final groups = data.carts();
    final count = groups.fold<int>(0, (s, g) => s + g.lines.length);
    return RefreshIndicator(
      color: C.night,
      onRefresh: data.syncCart,
      child: ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
        PageTitle(context.t('Корзина'), badge: count),
        if (groups.isEmpty)
          EmptyState(
            icon: Icons.shopping_cart_outlined,
            title: context.t('Корзина пуста'),
            text: context.t('Откройте поставщика и добавьте товары — корзина работает и без интернета.'),
            action: context.t('К поставщикам'),
            onAction: () => ShopShell.of(context).go(0),
          ),
        for (final g in groups) Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 12), child: _CartCard(g)),
      ]),
    );
  }
}

class _CartCard extends StatelessWidget {
  const _CartCard(this.g);
  final CartGroup g;

  @override
  Widget build(BuildContext context) {
    final data = context.read<ShopData>();
    final lang = context.watch<Lang>();
    final server = g.server;
    final min = server?['minOrderTotal'] as num?;
    final bonuses = ((server?['bonuses'] as List?) ?? []).cast<Map>();
    final payment = server?['payment'] as Map?;
    final blockers = g.blockers.where((b) => b != 'below_min_total' || (min != null && g.total < min)).toList();
    if (min != null && g.total < min && !blockers.contains('below_min_total')) blockers.add('below_min_total');
    return CardBox(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Initials(g.supplierName, size: 40),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(g.supplierName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              Text(lang.t('Позиций: {0}', [g.lines.length]), style: const TextStyle(color: C.muted, fontSize: 12)),
            ]),
          ),
          Money(g.total, size: 17),
        ]),
        const Divider(height: 22, color: C.line),
        for (final l in g.lines)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(children: [
              Photo(l.photo, size: 48, radius: 12),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14)),
                  Text('${money(l.price)} ${lang.t('сум')} · ${l.unitLabel}', style: const TextStyle(color: C.muted, fontSize: 12)),
                  if (l.note == 'priceChanged') Text(lang.t('Цена изменилась'), style: const TextStyle(color: Color(0xFFB4381A), fontSize: 12)),
                  if (l.note == 'unavailable') Text(lang.t('Снят с продажи — уберётся при оформлении'), style: const TextStyle(color: Color(0xFFB4381A), fontSize: 12)),
                  if (l.pending)
                    Row(children: [
                      const Icon(Icons.schedule_rounded, size: 13, color: C.muted),
                      const SizedBox(width: 3),
                      Text(lang.t('ждёт отправки'), style: const TextStyle(color: C.muted, fontSize: 12)),
                    ]),
                ]),
              ),
              QtyStepper(
                compact: true,
                value: l.qty,
                min: l.minOrderQty,
                step: l.fraction ? 0.5 : 1,
                max: l.available,
                onChanged: (v) => data.setQty(l.supplierId, l.unitId, v, label: '${l.name} — ${qty(v)} ${l.unitLabel}'),
              ),
            ]),
          ),
        for (final b in bonuses)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(children: [
              const Icon(Icons.card_giftcard_rounded, size: 18, color: C.limeDark),
              const SizedBox(width: 8),
              Expanded(child: Text('${lang.t('Подарок')}: ${b['name']} — ${qty(b['qty'] as num)} ${b['unitLabel']}', style: const TextStyle(fontSize: 13))),
            ]),
          ),
        if (payment != null && (payment['required'] as num? ?? 0) > 0)
          _Note(lang.t('Чтобы уложиться в кредит, при получении нужно оплатить {0} сум', [money(payment['required'] as num)])),
        for (final b in blockers) _Note(_blockerText(lang, b, min)),
        const SizedBox(height: 6),
        FilledButton.icon(
          onPressed: blockers.isEmpty ? () => _checkout(context, g) : null,
          iconAlignment: IconAlignment.end,
          icon: const Icon(Icons.arrow_forward_rounded),
          label: Text(lang.t('Оформить')),
        ),
      ]),
    );
  }

  static String _blockerText(Lang l, String b, num? min) => switch (b) {
        'below_min_total' => l.t('Минимальная сумма заказа {0} сум', [money(min ?? 0)]),
        'orders_disabled' => l.t('Поставщик временно не принимает заказы'),
        'supplier_unavailable' => l.t('Поставщик сейчас недоступен для вашего магазина'),
        'over_credit_limit' => l.t('Превышен кредитный лимит у этого поставщика'),
        'owner_only' => l.t('Оформить заказ может только владелец магазина'),
        'shop_blocked' => l.t('Магазин заблокирован, заказы недоступны'),
        _ => b,
      };

  void _checkout(BuildContext context, CartGroup g) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: C.page,
      builder: (_) => CheckoutSheet(group: g),
    );
  }
}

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

/// Оформление: способ оплаты, адрес, контакт, дата, комментарий. Без связи заказ встаёт в очередь
/// с ключом повтора и уходит, когда связь появится.
class CheckoutSheet extends StatefulWidget {
  const CheckoutSheet({super.key, required this.group});
  final CartGroup group;
  @override
  State<CheckoutSheet> createState() => _CheckoutSheetState();
}

class _CheckoutSheetState extends State<CheckoutSheet> {
  String _pay = 'CASH';
  late final TextEditingController _address, _name, _phone;
  final _comment = TextEditingController();
  String? _date;
  Map<String, String> _err = {};

  @override
  void initState() {
    super.initState();
    final d = context.read<ShopData>().checkoutDefaults;
    _address = TextEditingController(text: '${d['deliveryAddress'] ?? ''}');
    _name = TextEditingController(text: '${d['contactName'] ?? ''}');
    _phone = TextEditingController(text: formatLocal('${d['contactPhone'] ?? ''}'));
    final dates = (widget.group.server?['deliveryDates'] as List?)?.cast<String>();
    if (dates != null && dates.isNotEmpty) _date = dates.first;
  }

  Future<void> _submit() async {
    final l = context.read<Lang>();
    final phone = normalizePhone(_phone.text);
    setState(() => _err = {
          if (_address.text.trim().isEmpty) 'address': l.t('Укажите адрес доставки'),
          if (_name.text.trim().isEmpty) 'name': l.t('Укажите контактное лицо'),
          if (phone == null) 'phone': l.t('Неверный номер телефона'),
        });
    if (_err.isNotEmpty) return;
    final data = context.read<ShopData>();
    final online = context.read<ConnectionMonitor>().online;
    final shell = ShopShell.of(context);
    final messenger = ScaffoldMessenger.of(context);
    await data.checkout(
      widget.group.supplierId,
      widget.group.supplierName,
      {
        'paymentMethod': _pay,
        'deliveryAddress': _address.text.trim(),
        'contactName': _name.text.trim(),
        'contactPhone': phone,
        'deliveryDate': ?_date,
        if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim(),
      },
      label: l.t('Заказ: {0}, {1} сум', [widget.group.supplierName, money(widget.group.total)]),
    );
    if (!mounted) return;
    Navigator.pop(context);
    shell.go(2);
    messenger.showSnackBar(SnackBar(
      content: Text(online ? l.t('Заказ отправлен поставщику') : l.t('Нет связи. Заказ сохранён и уйдёт, когда появится связь')),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final dates = (widget.group.server?['deliveryDates'] as List?)?.cast<String>();
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Headline(l.t('Оформление заказа'), size: 20),
          const SizedBox(height: 4),
          Text(widget.group.supplierName, style: const TextStyle(color: C.muted)),
          const SizedBox(height: 16),
          Text(l.t('Способ оплаты'), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
            child: Row(children: [
              for (final (v, t) in [('CASH', l.t('Наличные')), ('CARD', l.t('Карта')), ('TRANSFER', l.t('Перечисление'))])
                Expanded(
                  child: GestureDetector(
                    onTap: () => setState(() => _pay = v),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      height: 42,
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: _pay == v ? C.night : Colors.transparent, borderRadius: BorderRadius.circular(12)),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(t, style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14, color: _pay == v ? Colors.white : C.ink)),
                      ),
                    ),
                  ),
                ),
            ]),
          ),
          const SizedBox(height: 16),
          if (dates != null && dates.isNotEmpty) ...[
            Text(l.t('Дата доставки'), style: const TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final d in dates.take(8)) Chip2(dayMonth(d, l.code), selected: _date == d, onTap: () => setState(() => _date = d)),
            ]),
            const SizedBox(height: 16),
          ],
          TextField(controller: _address, maxLines: 2, minLines: 1, decoration: InputDecoration(labelText: l.t('Адрес доставки'), errorText: _err['address'], fillColor: Colors.white)),
          const SizedBox(height: 10),
          TextField(controller: _name, decoration: InputDecoration(labelText: l.t('Контактное лицо'), errorText: _err['name'], fillColor: Colors.white)),
          const SizedBox(height: 10),
          PhoneField(controller: _phone, errorText: _err['phone']),
          const SizedBox(height: 10),
          TextField(controller: _comment, maxLines: 3, minLines: 1, decoration: InputDecoration(labelText: l.t('Комментарий'), fillColor: Colors.white)),
          const SizedBox(height: 18),
          Row(children: [
            Text(l.t('Итого'), style: const TextStyle(color: C.muted)),
            const Spacer(),
            Money(widget.group.total, size: 22, displayFont: true),
          ]),
          const SizedBox(height: 12),
          FilledButton(style: limeButton(), onPressed: _submit, child: Text(l.t('Оформить заказ'))),
        ]),
      ),
    );
  }
}
