import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/local_store.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../theme.dart';
import 'common.dart';
import 'format.dart';
import 'offline_bar.dart';

/// Накладная или чек по полученному заказу, как на сайте (/documents/orders/…).
/// Данные одни и те же: что заказано, передано и принято, цены, оплата. Документ
/// сохраняется на телефоне и открывается без связи.
class InvoiceScreen extends StatefulWidget {
  const InvoiceScreen({super.key, required this.orderId, required this.role, this.receipt = false});
  final String orderId;

  /// 'shop' или 'supplier' — от этого зависит адрес API.
  final String role;
  final bool receipt;
  @override
  State<InvoiceScreen> createState() => _InvoiceScreenState();
}

class _InvoiceScreenState extends State<InvoiceScreen> {
  Map<String, dynamic>? _inv;
  String? _error;
  bool _loading = true;

  String get _key => 'invoice.${widget.orderId}';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = context.read<LocalStore>();
    final api = context.read<ApiClient>();
    final cached = await store.read(_key);
    if (cached != null && mounted) setState(() => _inv = cached);
    try {
      final r = await api.get('/${widget.role}/orders/${widget.orderId}/invoice');
      final inv = (r['invoice'] as Map).cast<String, dynamic>();
      await store.write(_key, inv);
      if (mounted) setState(() => _inv = inv);
    } catch (e) {
      if (mounted && _inv == null) setState(() => _error = errorText(context, e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final inv = _inv;
    final title = widget.receipt ? l.t('Чек') : l.t('Накладная');
    const muted = TextStyle(color: C.muted, fontSize: 13);
    Widget party(String label, Map? p) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: muted),
            const SizedBox(height: 2),
            Text('${p?['displayName'] ?? p?['name'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700)),
            if (p?['displayName'] != null && p?['name'] != null) Text('${p!['name']}', style: muted),
            if (p?['inn'] != null) Text('${l.t('ИНН')} ${p!['inn']}', style: muted),
            if (p?['address'] != null) Text('${p!['address']}', style: muted),
            if (p?['phone'] != null) Text(formatPhone('${p!['phone']}'), style: muted),
          ]),
        );
    final pay = (inv?['payment'] as Map?) ?? {};
    final method = switch (pay['receivedMethod']) { 'CASH' => l.t('Наличные'), 'CARD' => l.t('Банковская карта'), 'TRANSFER' => l.t('Безналичный расчёт'), _ => null };
    return AppPage(
      background: Colors.white,
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 8, 16, 0),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded)),
            Expanded(child: Text(inv == null ? title : l.t('{0} № {1}', [title, inv['number']]), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700))),
          ]),
        ),
        Expanded(
          child: inv == null
              ? Center(
                  child: _loading
                      ? const CircularProgressIndicator()
                      : Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(mainAxisSize: MainAxisSize.min, children: [
                            Text(_error ?? '', textAlign: TextAlign.center),
                            const SizedBox(height: 12),
                            OutlinedButton(onPressed: () {
                              setState(() => _loading = true);
                              _load();
                            }, child: Text(l.t('Повторить'))),
                          ]),
                        ),
                )
              : ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
                  Text(dateTime(inv['date'] as String?), style: muted),
                  const SizedBox(height: 14),
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    party(l.t('Поставщик'), inv['supplier'] as Map?),
                    const SizedBox(width: 12),
                    party(widget.receipt ? l.t('Магазин') : l.t('Получатель'), inv['recipient'] as Map?),
                  ]),
                  const SizedBox(height: 16),
                  const Divider(height: 1),
                  for (final line in ((inv['lines'] as List?) ?? []).cast<Map>()) ...[
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Expanded(child: Text('${line['n']}. ${line['name']}', style: const TextStyle(fontWeight: FontWeight.w600, height: 1.3))),
                          const SizedBox(width: 8),
                          Text('${money((line['sum'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        ]),
                        if (line['kindText'] != null) Text(l.srv(line['kindText']), style: const TextStyle(color: Color(0xFF7C3AED), fontSize: 12, fontWeight: FontWeight.w600)),
                        const SizedBox(height: 2),
                        Text(
                          [
                            '${l.t('Заказано')} ${qty((line['ordered'] as num?) ?? 0)} ${l.srv(line['unitLabel'])}',
                            '${l.t('Принято')} ${qty((line['accepted'] as num?) ?? 0)}',
                            if (((line['notAccepted'] as num?) ?? 0) > 0) '${l.t('Не принято')} ${qty(line['notAccepted'] as num)}',
                            '× ${money((line['price'] as num?) ?? 0)}',
                          ].join(' · '),
                          style: muted,
                        ),
                      ]),
                    ),
                    const Divider(height: 1),
                  ],
                  const SizedBox(height: 12),
                  _row(l.t('Итого'), '${money((inv['total'] as num?) ?? 0)} ${l.t('сум')}', bold: true),
                  if (pay['receivedAmount'] != null) _row('${l.t('Получено')}${method == null ? '' : ' · $method'}', '${money(pay['receivedAmount'] as num)} ${l.t('сум')}'),
                  if (((pay['orderDebt'] as num?) ?? 0) > 0) _row(l.t('В долг'), '${money(pay['orderDebt'] as num)} ${l.t('сум')}', color: const Color(0xFFB45309)),
                  if (((pay['correctionTotal'] as num?) ?? 0) != 0) _row(l.t('Корректировки'), '${money(pay['correctionTotal'] as num)} ${l.t('сум')}'),
                  const SizedBox(height: 16),
                  if (inv['handedBy'] != null) Text('${l.t('Передал')}: ${inv['handedBy']}', style: muted),
                  if (inv['acceptedBy'] != null) Text('${l.t('Принял')}: ${inv['acceptedBy']}', style: muted),
                  const SizedBox(height: 12),
                  Text(l.t('Платформа фиксирует оплату, но не проводит платежи.'), style: muted),
                ]),
        ),
      ]),
    );
  }

  Widget _row(String a, String b, {bool bold = false, Color? color}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Expanded(child: Text(a, style: TextStyle(fontSize: bold ? 17 : 15, fontWeight: bold ? FontWeight.w700 : FontWeight.w400, color: color))),
          Text(b, style: TextStyle(fontSize: bold ? 17 : 15, fontWeight: FontWeight.w700, color: color)),
        ]),
      );
}
