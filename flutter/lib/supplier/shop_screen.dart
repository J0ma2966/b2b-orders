import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../ui/format.dart';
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
    return SupplierPage(
      child: Column(children: [
        VHeader(
          '${s['name']}',
          trailing: '${s['phone'] ?? ''}'.isEmpty
              ? null
              : IconButton.filledTonal(
                  style: IconButton.styleFrom(backgroundColor: Colors.white, foregroundColor: V.violet),
                  onPressed: () => launchUrl(Uri.parse('tel:${s['phone']}')),
                  tooltip: l.t('Позвонить'),
                  icon: const Icon(Icons.call_rounded, size: 20),
                ),
        ),
        Expanded(
          child: RefreshIndicator(
            color: V.violet,
            onRefresh: () => data.shop(widget.id),
            child: ListView(padding: const EdgeInsets.fromLTRB(12, 4, 12, 24), children: [
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight), borderRadius: BorderRadius.circular(22)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(balance < 0 ? l.t('Переплата · на счёту магазина') : l.t('Долг магазина'), style: const TextStyle(color: Colors.white70, fontSize: 13)),
                  const SizedBox(height: 2),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text.rich(TextSpan(children: [
                      TextSpan(text: money(balance.abs()), style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800)),
                      TextSpan(text: ' ${l.t('сум')}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                    ]), style: const TextStyle(color: Colors.white)),
                  ),
                  const SizedBox(height: 10),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(10)),
                    child: Text(hint, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                  ),
                ]),
              ),
              if (pending > 0) Padding(padding: const EdgeInsets.only(top: 8), child: Note.waiting(l.t('Оплата {0} сум ждёт отправки. Отправим, когда появится связь', [money(pending)]))),
              const SizedBox(height: 10),
              FilledButton.icon(onPressed: () => showPaymentSheet(context, widget.id, '${s['name']}', balance), icon: const Icon(Icons.payments_outlined), label: Text(l.t('Принять оплату'))),
              const SizedBox(height: 10),
              VCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(l.t('Работа в долг'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
                    Text(acc['creditAllowed'] != true ? l.t('не разрешена') : (limit == null ? l.t('без лимита') : l.t('Лимит {0} сум', [money(limit)])), style: const TextStyle(color: V.muted, fontSize: 13)),
                  ]),
                  if (acc['creditAllowed'] == true && limit != null && limit > 0) ...[
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: LinearProgressIndicator(value: (balance / limit).clamp(0, 1).toDouble(), minHeight: 7, backgroundColor: V.line, color: toneColors(tone == 'none' ? 'prepay' : tone).$1),
                    ),
                    const SizedBox(height: 6),
                    Text(l.t('Использовано {0}%', [(balance / limit * 100).clamp(0, 999).round()]), style: const TextStyle(color: V.muted, fontSize: 12.5)),
                  ],
                  if (acc['paymentTermDays'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(l.t('Срок оплаты: {0} дн.', [acc['paymentTermDays']]), style: const TextStyle(color: V.muted, fontSize: 12.5))),
                ]),
              ),
              SectionLabel(l.t('История расчётов')),
              if (full == null)
                Note(l.t('История загрузится, когда появится связь'))
              else if (entries.isEmpty)
                VCard(child: Text(l.t('Операций пока нет'), style: const TextStyle(color: V.muted)))
              else
                VCard(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                  child: Column(children: [
                    for (final e in entries.take(40))
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(children: [
                          Container(
                            width: 34,
                            height: 34,
                            decoration: BoxDecoration(color: ((e['amount'] as num?) ?? 0) < 0 ? V.greenSoft : V.violetSoft, borderRadius: BorderRadius.circular(10)),
                            child: Icon(((e['amount'] as num?) ?? 0) < 0 ? Icons.south_west_rounded : Icons.inventory_2_outlined, size: 17, color: ((e['amount'] as num?) ?? 0) < 0 ? V.green : V.violet),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(_entryTitle(l, e), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                              Text(date(e['occurredAt'] as String?), style: const TextStyle(color: V.muted, fontSize: 12)),
                            ]),
                          ),
                          Text('${((e['amount'] as num?) ?? 0) > 0 ? '+' : ''}${money((e['amount'] as num?) ?? 0)}',
                              style: TextStyle(fontWeight: FontWeight.w800, color: ((e['amount'] as num?) ?? 0) < 0 ? V.green : V.ink)),
                        ]),
                      ),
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
        _ => '${e['comment'] ?? l.t('Корректировка')}',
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
            for (final (m, icon, label) in [('CASH', Icons.payments_outlined, l.t('Наличные')), ('CARD', Icons.credit_card_rounded, l.t('Карта')), ('TRANSFER', Icons.swap_horiz_rounded, l.t('Перечисление'))])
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
