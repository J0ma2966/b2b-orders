import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/connection.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'orders_tab.dart';
import 'supplier_data.dart';
import 'ui.dart';

num? _num(String s) => num.tryParse(s.replaceAll(RegExp(r'\s'), '').replaceAll(',', '.'));

/// Карточка магазина: долг крупно и цветом, приём оплаты, история расчётов.
class SupplierShopScreen extends StatefulWidget {
  const SupplierShopScreen({super.key, required this.id});
  final String id;
  @override
  State<SupplierShopScreen> createState() => _SupplierShopScreenState();
}

class _SupplierShopScreenState extends State<SupplierShopScreen> {
  @override
  void initState() {
    super.initState();
    unawaited(context.read<SupplierData>().shop(widget.id));
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final full = data.shopDetails[widget.id];
    final row = data.shops.where((s) => s['id'] == widget.id).firstOrNull;
    final s = full ?? row;
    if (s == null) {
      return SupplierPage(child: Column(children: [VHeader(l.t('Магазин')), const Expanded(child: Center(child: CircularProgressIndicator(color: V.violet)))]));
    }
    final acc = (full?['account'] as Map?) ?? row ?? const {};
    final pending = data.pendingPayments(widget.id);
    final balance = ((acc['balance'] as num?) ?? 0) - pending;
    final overdueDays = ((acc['overdueDays'] as num?) ?? 0).toInt();
    final tone = toneOf(balance, overdue: overdueDays > 0);
    final entries = ((full?['entries'] as List?) ?? []).cast<Map>();
    final limit = acc['creditLimit'] as num?;
    final colors = switch (tone) {
      'overdue' => const [Color(0xFFDC2626), Color(0xFFEF4444)],
      'due' => const [Color(0xFFD97706), Color(0xFFF59E0B)],
      'prepay' => const [Color(0xFF059669), Color(0xFF10B981)],
      _ => const [Color(0xFF5B21B6), Color(0xFF7C3AED)],
    };
    final hint = switch (tone) {
      'overdue' => l.t('Просрочено {0} дн. Новые заказы — только с полной оплатой.', [overdueDays]),
      'due' => acc['dueDate'] == null ? l.t('Долг в срок') : l.t('Оплатить до {0}', [dayMonth(acc['dueDate'] as String?, l.code)]),
      'prepay' => l.t('Деньги спишутся со следующего заказа.'),
      _ => l.t('Долгов нет'),
    };
    void correction() => _sheet(context, _CorrectionSheet(shopId: widget.id));
    void credit() => _sheet(context, _CreditSheet(shopId: widget.id, account: acc.cast<String, dynamic>()));
    void call() => launchUrl(Uri.parse('tel:${s['phone']}'));
    void pay() => showPaymentSheet(context, widget.id, '${s['name']}', balance);
    final orders = ((full?['orders'] as List?) ?? []).cast<Map>();
    num turnover = 0;
    for (final e in entries) {
      if (e['type'] == 'ORDER_CHARGE') turnover += (e['amount'] as num?) ?? 0;
    }
    final done = row?['completedOrders'] ?? orders.where((o) => const {'COMPLETED', 'PARTIALLY_ACCEPTED'}.contains(o['status'])).length;
    String short(num v) => v >= 1000000 ? '${(v / 1000000).toStringAsFixed(1).replaceAll('.', ',').replaceAll(',0', '')} ${l.t('млн сум')}' : '${money(v)} ${l.t('сум')}';
    const label = TextStyle(color: G.g500, fontSize: 13, height: 1.5);
    const value = TextStyle(color: G.g900, fontSize: 14, height: 1.5);
    Widget def(String k, Widget val, {bool last = false}) => Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: BoxDecoration(border: last ? null : const Border(bottom: BorderSide(color: G.g100))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(k, style: label), val]),
        );
    Widget square(IconData i, VoidCallback f, String tip) => Material(
          color: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: G.g200)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: f, child: Semantics(button: true, label: tip, child: SizedBox(width: 40, height: 40, child: Icon(i, size: 18, color: G.g700)))),
        );
    Widget action(IconData i, String t, VoidCallback f, {bool primary = false}) => Expanded(
          child: VCard(
            onTap: f,
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 12),
            child: Column(children: [
              Container(width: 36, height: 36, decoration: BoxDecoration(color: primary ? V.violet : V.violetBg, borderRadius: BorderRadius.circular(12)), child: Icon(i, size: 18, color: primary ? Colors.white : V.violet)),
              const SizedBox(height: 8),
              Text(t, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: G.g900)),
            ]),
          ),
        );
    Widget stat(String v, String k) => Expanded(
          child: VCard(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(v, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: G.g900))),
              const SizedBox(height: 2),
              Text(k, style: const TextStyle(fontSize: 10.5, color: G.g500, height: 1.25)),
            ]),
          ),
        );
    return SupplierPage(
      child: Column(children: [
        const SupplierHeader(),
        Expanded(
          child: RefreshIndicator(
            color: V.violet,
            onRefresh: () => data.shop(widget.id),
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 28), children: [
              Row(children: [
                square(LucideIcons.chevronLeft, () => Navigator.pop(context), l.t('Назад')),
                const SizedBox(width: 12),
                Expanded(child: Text('${s['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: G.g900))),
                if ('${s['phone'] ?? ''}'.isNotEmpty) square(LucideIcons.phone, call, l.t('Позвонить')),
              ]),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight),
                  borderRadius: BorderRadius.circular(24),
                  boxShadow: [BoxShadow(color: colors[0].withValues(alpha: 0.3), blurRadius: 18, offset: const Offset(0, 8))],
                ),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Icon(tone == 'overdue' ? LucideIcons.triangleAlert : (tone == 'prepay' ? LucideIcons.wallet : LucideIcons.clock), size: 15, color: Colors.white.withValues(alpha: 0.9)),
                    const SizedBox(width: 6),
                    Text(balance < 0 ? l.t('Переплата') : (balance > 0 ? l.t('Задолженность') : l.t('Долгов нет')), style: TextStyle(color: Colors.white.withValues(alpha: 0.9), fontSize: 13)),
                  ]),
                  const SizedBox(height: 6),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text.rich(TextSpan(children: [
                      TextSpan(text: money(balance.abs()), style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w700)),
                      TextSpan(text: ' ${l.t('сум')}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500)),
                    ]), style: const TextStyle(color: Colors.white)),
                  ),
                  if (tone != 'none') ...[
                    const SizedBox(height: 12),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12)),
                      child: Text(
                        tone == 'overdue' ? l.t('Просрочено {0} сум на {1} дн. Новые заказы магазин получает только с полной оплатой.', [money(((acc['overdueAmount'] as num?) ?? balance)), overdueDays]) : hint,
                        style: const TextStyle(color: Colors.white, fontSize: 12.5, height: 1.4),
                      ),
                    ),
                  ],
                ]),
              ),
              if (pending > 0) Padding(padding: const EdgeInsets.only(top: 8), child: Note.waiting(l.t('Оплата {0} сум ждёт отправки. Отправим, когда появится связь', [money(pending)]))),
              const SizedBox(height: 12),
              Row(children: [
                action(LucideIcons.banknote, l.t('Принять оплату'), pay, primary: true),
                const SizedBox(width: 8),
                action(LucideIcons.phone, l.t('Позвонить'), call),
                const SizedBox(width: 8),
                action(LucideIcons.pencilLine, l.t('Корректировка'), correction),
              ]),
              const SizedBox(height: 8),
              Row(children: [
                stat('$done', l.t('Получено заказов')),
                const SizedBox(width: 8),
                stat(short(turnover), l.t('Оборот')),
                const SizedBox(width: 8),
                stat(acc['paymentTermDays'] == null ? '—' : l.t('{0} дн.', [acc['paymentTermDays']]), l.t('Срок оплаты')),
              ]),
              const SizedBox(height: 12),
              VCard(
                onTap: credit,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(l.t('Работа в долг'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14, color: G.g900))),
                    Text(acc['creditAllowed'] != true ? l.t('не разрешена') : (limit == null ? l.t('без лимита') : l.t('Лимит {0} сум', [money(limit)])), style: const TextStyle(color: G.g500, fontSize: 12)),
                  ]),
                  if (acc['creditAllowed'] == true && limit != null && limit > 0) ...[
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: LinearProgressIndicator(value: (balance / limit).clamp(0.02, 1).toDouble(), minHeight: 6, backgroundColor: G.g100, color: tone == 'overdue' ? const Color(0xFFDC2626) : (tone == 'due' ? const Color(0xFFF59E0B) : V.violet2)),
                    ),
                    const SizedBox(height: 8),
                    Row(children: [
                      Expanded(child: Text(l.t('Использовано {0}%', [(balance / limit * 100).clamp(0, 999).round()]), style: const TextStyle(color: G.g500, fontSize: 12))),
                      Text(l.t('Осталось {0} сум', [money((limit - balance).clamp(0, limit))]), style: const TextStyle(color: G.g500, fontSize: 12)),
                    ]),
                  ],
                ]),
              ),
              Padding(padding: const EdgeInsets.fromLTRB(4, 20, 4, 10), child: Text(l.t('История задолженности'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: G.g900))),
              if (full == null)
                Note(l.t('История загрузится, когда появится связь'))
              else if (entries.isEmpty)
                VCard(child: Text(l.t('Операций пока нет'), style: const TextStyle(color: G.g500)))
              else
                VCard(
                  padding: EdgeInsets.zero,
                  child: Column(children: [
                    for (final (idx, e) in entries.take(40).indexed)
                      Container(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                        decoration: BoxDecoration(border: idx == 0 ? null : const Border(top: BorderSide(color: G.g100))),
                        child: Builder(builder: (_) {
                          final amount = (e['amount'] as num?) ?? 0;
                          final minus = amount < 0;
                          return Row(children: [
                            Container(
                              width: 36,
                              height: 36,
                              decoration: BoxDecoration(color: minus ? const Color(0xFFECFDF5) : V.violetBg, borderRadius: BorderRadius.circular(12)),
                              child: Icon(minus ? LucideIcons.arrowDownLeft : LucideIcons.package, size: 16, color: minus ? const Color(0xFF059669) : V.violet),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(_entryTitle(l, e), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14, color: G.g900)),
                                Text(
                                  [dateTime(e['occurredAt'] as String?).replaceFirst(' ', ', '), if (e['paymentMethod'] != null) (e['paymentMethod'] == 'CARD' ? l.tc('Карта', 'pay') : l.t(const {'CASH': 'Наличные', 'TRANSFER': 'Безналичный расчёт'}['${e['paymentMethod']}'] ?? '')), if ('${e['comment'] ?? ''}'.isNotEmpty && e['type'] == 'ORDER_CHARGE') l.srv(e['comment'])].join(' · '),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(color: G.g500, fontSize: 11.5, height: 1.4),
                                ),
                              ]),
                            ),
                            const SizedBox(width: 8),
                            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                              Text('${amount > 0 ? '+' : '−'}${money(amount.abs())} ${l.t('сум')}', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: minus ? const Color(0xFF059669) : G.g900)),
                              if (e['balanceAfter'] != null) Text(l.t('долг {0} сум', [money(e['balanceAfter'] as num)]), style: const TextStyle(color: G.g400, fontSize: 10.5)),
                            ]),
                          ]);
                        }),
                      ),
                  ]),
                ),
              if (orders.isNotEmpty) ...[
                Padding(padding: const EdgeInsets.fromLTRB(4, 20, 4, 10), child: Text(l.t('Заказы магазина'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: G.g900))),
                VCard(
                  padding: EdgeInsets.zero,
                  child: Column(children: [
                    for (final (idx, o) in orders.take(20).indexed)
                      InkWell(
                        onTap: () => openSupplierOrder(context, o['id'] as String),
                        child: Container(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                          decoration: BoxDecoration(border: idx == 0 ? null : const Border(top: BorderSide(color: G.g100))),
                          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text('№${o['number']} · ${s['name']}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14, color: G.g900)),
                                Text('${dateTime(o['placedAt'] as String?).replaceFirst(' ', ', ')} · ${money((o['total'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(color: G.g500, fontSize: 12, height: 1.5)),
                              ]),
                            ),
                            const SizedBox(width: 8),
                            StatusChip('${o['status']}', l.srv(o['statusText']), badge: true),
                          ]),
                        ),
                      ),
                  ]),
                ),
              ],
              const SizedBox(height: 16),
              VCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  def(
                    l.t('Статус'),
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(color: s['status'] == 'VERIFIED' ? const Color(0xFFDCFCE7) : G.g100, borderRadius: BorderRadius.circular(99)),
                        child: Text(s['status'] == 'VERIFIED' ? l.t('Проверенный') : l.t('Новый'), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: s['status'] == 'VERIFIED' ? const Color(0xFF166534) : G.g700)),
                      ),
                    ),
                  ),
                  def(l.t('Телефон'), InkWell(onTap: call, child: Text(formatPhone('${s['phone'] ?? ''}'), style: value.copyWith(color: V.violet)))),
                  if ('${s['contactName'] ?? ''}'.isNotEmpty) def(l.t('Контакт'), Text('${s['contactName']}', style: value)),
                  def(l.t('Адрес'), Text('${s['address'] ?? ''}', style: value), last: '${s['inn'] ?? ''}'.isEmpty),
                  if ('${s['inn'] ?? ''}'.isNotEmpty) def(l.t('ИНН'), Text('${s['inn']}', style: value), last: true),
                ]),
              ),
            ]),
          ),
        ),
      ]),
    );
  }

  String _entryTitle(Lang l, Map e) => switch ('${e['type']}') {
        'ORDER_CHARGE' => l.t('Заказ № {0} получен', [e['orderNumber'] ?? '']),
        'ORDER_PAYMENT' => l.t('Оплата заказа № {0}', [e['orderNumber'] ?? '']),
        'DEBT_PAYMENT' => l.t('Погашение долга'),
        _ => e['comment'] != null ? l.srv(e['comment']) : l.t('Корректировка'),
      };
}

/// Приём оплаты долга. Запись создаётся с ключом повтора: дважды не проведётся.
void showPaymentSheet(BuildContext context, String shopId, String shopName, num balance) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: Colors.white,
    builder: (_) => Theme(data: supplierTheme(), child: _PaymentSheet(shopId: shopId, shopName: shopName, balance: balance)),
  );
}

class _PaymentSheet extends StatefulWidget {
  const _PaymentSheet({required this.shopId, required this.shopName, required this.balance});
  final String shopId, shopName;
  final num balance;
  @override
  State<_PaymentSheet> createState() => _PaymentSheetState();
}

class _PaymentSheetState extends State<_PaymentSheet> {
  late final _amount = TextEditingController(text: widget.balance > 0 ? money(widget.balance) : '');
  String _method = 'CASH';
  String? _err;

  Future<void> _submit() async {
    final l = context.read<Lang>();
    final a = _num(_amount.text);
    if (a == null || a <= 0) return setState(() => _err = l.t('Укажите сумму'));
    final data = context.read<SupplierData>();
    final online = context.read<ConnectionMonitor>().online;
    final messenger = ScaffoldMessenger.of(context);
    final nav = Navigator.of(context);
    await data.payment(widget.shopId, a, _method, label: l.t('Оплата от {0}: {1} сум', [widget.shopName, money(a)]));
    nav.pop();
    messenger.showSnackBar(SnackBar(content: Text(online ? l.t('Оплата записана') : l.t('Нет связи. Оплата сохранена и уйдёт, когда появится связь'))));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final a = _num(_amount.text) ?? 0;
    final after = widget.balance - a;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Text(l.t('Принять оплату'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          Text('${widget.shopName} · ${l.t('сейчас {0} сум', [money(widget.balance)])}', style: const TextStyle(color: V.muted, fontSize: 13)),
          const SizedBox(height: 14),
          TextField(
            controller: _amount,
            autofocus: widget.balance <= 0,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
            decoration: InputDecoration(suffixText: l.t('сум'), errorText: _err),
            onChanged: (_) => setState(() => _err = null),
          ),
          if (widget.balance > 0) ...[
            const SizedBox(height: 10),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final (label, v) in [(l.t('Весь долг · {0}', [money(widget.balance)]), widget.balance), if (widget.balance > 1000000) ('1 000 000', 1000000), if (widget.balance > 500000) ('500 000', 500000)])
                ActionChip(
                  label: Text(label, style: const TextStyle(color: V.violet, fontWeight: FontWeight.w700, fontSize: 13)),
                  backgroundColor: V.violetBg,
                  side: BorderSide.none,
                  onPressed: () => setState(() => _amount.text = money(v)),
                ),
            ]),
          ],
          const SizedBox(height: 12),
          Row(children: [
            for (final (m, icon, label) in [('CASH', Icons.payments_outlined, l.t('Наличные')), ('CARD', Icons.credit_card_rounded, l.tc('Карта', 'pay')), ('TRANSFER', Icons.swap_horiz_rounded, l.t('Перечисление'))])
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  child: GestureDetector(
                    onTap: () => setState(() => _method = m),
                    child: Container(
                      height: 46,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: _method == m ? V.violetBg : Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: _method == m ? V.violet : V.line, width: 1.4)),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 6),
                          child: Row(mainAxisSize: MainAxisSize.min, children: [
                            Icon(icon, size: 16, color: _method == m ? V.violet : V.muted),
                            const SizedBox(width: 5),
                            Text(label, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: _method == m ? V.violet : V.ink)),
                          ]),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ]),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: after > 0 ? V.amberSoft : V.greenSoft, borderRadius: BorderRadius.circular(12)),
            child: Row(children: [
              Expanded(child: Text(l.t('После оплаты'), style: const TextStyle(color: V.muted, fontSize: 13))),
              Text(
                after > 0 ? l.t('Долг {0} сум', [money(after)]) : (after < 0 ? l.t('Переплата {0} сум', [money(-after)]) : l.t('Долгов нет')),
                style: TextStyle(fontWeight: FontWeight.w800, color: after > 0 ? V.amber : V.green),
              ),
            ]),
          ),
          const SizedBox(height: 14),
          FilledButton.icon(onPressed: _submit, icon: const Icon(Icons.check_rounded), label: Text(l.t('Подтвердить оплату'))),
        ]),
      ),
    );
  }
}

void _sheet(BuildContext context, Widget child) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (_) => Theme(
        data: supplierTheme(),
        child: Padding(padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom), child: SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(20, 20, 20, 16), child: child))),
      ),
    );

Widget _sheetTitle(String t, [String? sub]) => Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(t, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: G.g900)),
        if (sub != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(sub, style: const TextStyle(color: G.g500, fontSize: 13, height: 1.4))),
      ]),
    );

/// Корректировка долга, как на сайте: сумма со знаком и основание. Нужна связь.
class _CorrectionSheet extends StatefulWidget {
  const _CorrectionSheet({required this.shopId});
  final String shopId;
  @override
  State<_CorrectionSheet> createState() => _CorrectionSheetState();
}

class _CorrectionSheetState extends State<_CorrectionSheet> {
  final _amount = TextEditingController();
  final _reason = TextEditingController();
  final _key = const Uuid().v4();
  bool _busy = false;
  Map<String, String> _err = {};

  Future<void> _submit() async {
    final l = context.read<Lang>();
    final a = _num(_amount.text.replaceAll('+', ''));
    final err = <String, String>{
      if (a == null || a == 0) 'amount': l.t('Укажите сумму со знаком, например +200 или -500'),
      if (_reason.text.trim().isEmpty) 'reason': l.t('Укажите основание'),
    };
    if (err.isNotEmpty) return setState(() => _err = err);
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => Theme(
        data: supplierTheme(),
        child: AlertDialog(
          content: Text(l.t('Записать корректирующую операцию? Исходные записи останутся в истории.')),
          actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: Text(l.t('Отмена'))), FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(l.t('Записать корректировку')))],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final api = context.read<ApiClient>();
    final data = context.read<SupplierData>();
    final nav = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() {
      _busy = true;
      _err = {};
    });
    try {
      await api.post('/supplier/shops/${widget.shopId}/corrections', {'amount': a, 'reason': _reason.text.trim()}, _key);
      unawaited(data.shop(widget.shopId));
      nav.pop();
      messenger.showSnackBar(SnackBar(content: Text(l.t('Корректировка записана'))));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = {for (final f in e.fields.entries) if (f.value.isNotEmpty) f.key: l.srv(f.value.first), if (e.fields.isEmpty) '': l.srv(e.message)});
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _sheetTitle(l.t('Корректировка'), l.t('Исправление ошибок: исходные операции не меняются.')),
      TextField(
        controller: _amount,
        keyboardType: const TextInputType.numberWithOptions(signed: true, decimal: true),
        decoration: InputDecoration(labelText: l.t('Сумма (+ увеличивает долг)'), hintText: '+200', errorText: _err['amount']),
      ),
      const SizedBox(height: 12),
      TextField(controller: _reason, decoration: InputDecoration(labelText: l.t('Основание'), errorText: _err['reason'])),
      if (_err[''] != null) Padding(padding: const EdgeInsets.only(top: 10), child: Note.error(_err['']!)),
      const SizedBox(height: 16),
      BusyButton(label: l.t('Записать корректировку'), busy: _busy, onPressed: _submit),
    ]);
  }
}

/// Работа в долг: разрешить, лимит, отсрочка. Нужна связь.
class _CreditSheet extends StatefulWidget {
  const _CreditSheet({required this.shopId, required this.account});
  final String shopId;
  final J account;
  @override
  State<_CreditSheet> createState() => _CreditSheetState();
}

class _CreditSheetState extends State<_CreditSheet> {
  late bool _allowed = widget.account['creditAllowed'] == true;
  late final _limit = TextEditingController(text: widget.account['creditLimit'] == null ? '' : money(widget.account['creditLimit'] as num));
  late final _days = TextEditingController(text: '${widget.account['paymentTermDays'] ?? ''}');
  bool _busy = false;
  Map<String, String> _err = {};

  Future<void> _submit() async {
    final l = context.read<Lang>();
    final limit = _limit.text.trim().isEmpty ? null : _num(_limit.text);
    final days = _days.text.trim().isEmpty ? null : int.tryParse(_days.text.trim());
    final err = <String, String>{
      if (_limit.text.trim().isNotEmpty && (limit == null || limit < 0)) 'creditLimit': l.t('Укажите сумму числом'),
      if (_days.text.trim().isNotEmpty && (days == null || days < 1 || days > 365)) 'paymentTermDays': l.t('От 1 до 365 дней'),
    };
    if (err.isNotEmpty) return setState(() => _err = err);
    final api = context.read<ApiClient>();
    final data = context.read<SupplierData>();
    final nav = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() {
      _busy = true;
      _err = {};
    });
    try {
      await api.put('/supplier/shops/${widget.shopId}/credit', {'creditAllowed': _allowed, 'creditLimit': limit, 'paymentTermDays': days});
      unawaited(data.shop(widget.shopId));
      nav.pop();
      messenger.showSnackBar(SnackBar(content: Text(l.t('Сохранено'))));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = {for (final f in e.fields.entries) if (f.value.isNotEmpty) f.key: l.srv(f.value.first), if (e.fields.isEmpty) '': l.srv(e.message)});
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _sheetTitle(l.t('Работа в долг')),
      CheckboxListTile(
        value: _allowed,
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        onChanged: (v) => setState(() => _allowed = v == true),
        title: Text(l.t('Разрешить работу в долг'), style: const TextStyle(fontSize: 15)),
      ),
      const SizedBox(height: 8),
      TextField(
        controller: _limit,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(labelText: l.t('Лимит задолженности, сум'), helperText: l.t('Пусто — без лимита'), errorText: _err['creditLimit']),
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _days,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(labelText: l.t('Отсрочка оплаты, дней'), helperText: l.t('Пусто — без срока. При просрочке новые заказы только с полной оплатой'), helperMaxLines: 3, errorText: _err['paymentTermDays']),
      ),
      if (_err[''] != null) Padding(padding: const EdgeInsets.only(top: 10), child: Note.error(_err['']!)),
      const SizedBox(height: 16),
      BusyButton(label: l.t('Сохранить'), busy: _busy, onPressed: _submit),
    ]);
  }
}
