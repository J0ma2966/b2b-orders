import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../ui/format.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'scan_screen.dart';
import 'ui.dart';

num? parseNum(String s) => num.tryParse(s.replaceAll(RegExp(r'\s'), '').replaceAll(',', '.'));

/// Приёмка у магазина: сколько принято по каждой позиции, сколько денег получено и QR магазина.
/// Всё сохраняется на телефоне сразу; без связи приёмка уходит позже и проводится один раз.
class AcceptForm extends StatefulWidget {
  const AcceptForm({super.key, required this.id});
  final String id;
  @override
  State<AcceptForm> createState() => _AcceptFormState();
}

class _AcceptFormState extends State<AcceptForm> {
  final Map<String, num> _accepted = {};
  final Map<String, num> _delivered = {};
  final Map<String, TextEditingController> _ca = {}, _cd = {};
  final _money = TextEditingController();
  final _code = TextEditingController();
  String _method = 'CASH';
  String? _qr;
  String? _err;
  bool _moneyTouched = false;
  bool _busy = false;
  late DeliveryView _v;

  @override
  void initState() {
    super.initState();
    _v = context.read<CourierData>().find(widget.id)!;
    for (final i in _v.items) {
      final id = i['id'] as String;
      _accepted[id] = i['qty'] as num;
      _delivered[id] = i['qty'] as num;
      _ca[id] = TextEditingController(text: qty(i['qty'] as num));
      _cd[id] = TextEditingController(text: qty(i['qty'] as num));
    }
    _method = '${_v.d['paymentMethod'] ?? 'CASH'}';
    _money.text = money(_total).replaceAll(RegExp(r'\s'), '');
  }

  num get _total => acceptedTotal(_v.items, _accepted);

  void _edit(J item, {required bool accepted, required String text}) {
    final id = item['id'] as String;
    final max = item['qty'] as num;
    var v = parseNum(text) ?? 0;
    if (item['fraction'] != true) v = v.truncate();
    if (v < 0) v = 0;
    setState(() {
      if (accepted) {
        _accepted[id] = v > _delivered[id]! ? _delivered[id]! : v;
      } else {
        _delivered[id] = v > max ? max : v;
        if (_accepted[id]! > _delivered[id]!) {
          _accepted[id] = _delivered[id]!;
          _ca[id]!.text = qty(_accepted[id]!);
        }
      }
      if (!_moneyTouched) _money.text = money(_total).replaceAll(RegExp(r'\s'), '');
      _err = null;
    });
  }

  Future<void> _scan() async {
    final r = await Navigator.of(context).push(MaterialPageRoute<String>(builder: (_) => const ScanScreen()));
    if (r != null && r.isNotEmpty) {
      HapticFeedback.mediumImpact();
      setState(() {
        _qr = r;
        _code.clear();
        _err = null;
      });
    }
  }

  Future<void> _submit() async {
    final l = context.read<Lang>();
    final received = parseNum(_money.text);
    final qr = _qr ?? _code.text.trim();
    String? err;
    if (received == null || received < 0) {
      err = l.t('Укажите, сколько денег получено');
    } else if (qr.isEmpty) {
      err = l.t('Отсканируйте QR магазина или введите код под ним');
    } else {
      final c = creditProblem(_v.account, _total, received);
      if (c != null) err = l.t(c);
    }
    if (err != null) return setState(() => _err = err);
    setState(() => _busy = true);
    final data = context.read<CourierData>();
    final online = context.read<ConnectionMonitor>().online;
    final nav = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    await data.confirm(
      widget.id,
      items: [for (final i in _v.items) {'id': i['id'], 'delivered': _delivered[i['id']], 'accepted': _accepted[i['id']]}],
      received: received!,
      method: _method,
      qr: qr,
      label: l.t('Приёмка: заказ № {0}, {1} сум', [_v.d['number'], money(received)]),
    );
    if (!mounted) return;
    CourierShell.home(nav.context);
    messenger.showSnackBar(SnackBar(content: Text(online ? l.t('Приёмка отправлена') : l.t('Нет связи. Приёмка сохранена и уйдёт, когда появится связь'))));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final total = _total;
    final received = parseNum(_money.text) ?? 0;
    final acc = _v.account;
    final before = (acc?['balance'] as num?) ?? 0;
    final diff = total - received;
    final refusedAll = _accepted.values.every((q) => q == 0);
    final noCredit = acc != null && (acc['creditAllowed'] != true || acc['overdue'] == true);
    final minPay = noCredit ? total : 0;
    final creditText = acc == null
        ? null
        : acc['overdue'] == true
            ? l.t('У магазина просрочен долг: в долг отдавать нельзя')
            : acc['creditAllowed'] != true
                ? l.t('Магазину в долг отдавать нельзя')
                : null;

    Widget step(int n, String title, String? hint, List<Widget> children) => Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: KCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Container(width: 28, height: 28, alignment: Alignment.center, decoration: const BoxDecoration(color: K.yellow, shape: BoxShape.circle), child: Text('$n', style: const TextStyle(color: K.page, fontWeight: FontWeight.w700, fontSize: 14))),
                const SizedBox(width: 10),
                Expanded(child: Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18, color: K.ink))),
              ]),
              if (hint != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(hint, style: const TextStyle(color: K.muted, fontSize: 14, height: 1.35))),
              const SizedBox(height: 12),
              ...children,
            ]),
          ),
        );
    Widget kv(String k, String v) => Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Row(children: [Expanded(child: Text(k, style: const TextStyle(color: K.muted, fontSize: 14))), Text(v, style: const TextStyle(color: K.ink, fontWeight: FontWeight.w700, fontSize: 14))]),
        );

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      step(1, l.t('Проверьте товар'), l.t('Если магазин принял не всё, исправьте количество в поле «Принято».'), [
        for (final i in _v.items) _item(l, i),
        if (refusedAll) Padding(padding: const EdgeInsets.only(top: 4), child: RedNote(l.t('Магазин отказался от всего товара: заказ будет отмечен как не доставленный'))),
      ]),
      step(2, l.t('Получите оплату'), null, [
        kv(l.t('Сумма по принятому'), '${money(total)} ${l.t('сум')}'),
        if (before != 0) kv(before > 0 ? l.t('Прежний долг магазина') : l.t('Переплата магазина'), '${money(before.abs())} ${l.t('сум')}'),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: K.yellowSoft, borderRadius: BorderRadius.circular(12)),
          child: Row(children: [
            Expanded(child: Text(l.t('Всего к получению'), style: const TextStyle(color: K.ink, fontSize: 15, fontWeight: FontWeight.w500))),
            const SizedBox(width: 10),
            Flexible(child: Text('${money(total + (before > 0 ? before : 0))} ${l.t('сум')}', textAlign: TextAlign.right, style: const TextStyle(color: K.yellow, fontSize: 24, fontWeight: FontWeight.w700, height: 1.2))),
          ]),
        ),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(color: K.surface2, borderRadius: BorderRadius.circular(10)),
          child: Row(children: [Expanded(child: Text(l.t('Получить не меньше'), style: const TextStyle(color: K.ink, fontSize: 14))), Text('${money(minPay)} ${l.t('сум')}', style: const TextStyle(color: K.ink, fontWeight: FontWeight.w700, fontSize: 14))]),
        ),
        if (creditText != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(creditText, style: const TextStyle(color: K.red, fontSize: 13, height: 1.35))),
        const SizedBox(height: 12),
        Text(l.t('Получено, сум'), style: const TextStyle(color: K.ink, fontSize: 14, fontWeight: FontWeight.w500)),
        const SizedBox(height: 6),
        TextField(
          controller: _money,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          style: const TextStyle(color: K.ink, fontSize: 20, fontWeight: FontWeight.w600),
          decoration: const InputDecoration(contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 12)),
          onChanged: (_) => setState(() {
            _moneyTouched = true;
            _err = null;
          }),
        ),
        if (diff > 0 && !noCredit)
          Padding(padding: const EdgeInsets.only(top: 8), child: Text(l.t('Останется в долг: {0} сум', [money(diff)]), style: const TextStyle(color: K.redInk, fontWeight: FontWeight.w600, fontSize: 13)))
        else if (diff < 0)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(before > 0 ? l.t('Сверх заказа: {0} сум — пойдёт в погашение прежнего долга', [money(-diff)]) : l.t('Сверх заказа: {0} сум — останется переплатой магазина', [money(-diff)]), style: const TextStyle(color: K.green, fontWeight: FontWeight.w600, fontSize: 13)),
          ),
        const SizedBox(height: 12),
        Text(l.t('Способ оплаты'), style: const TextStyle(color: K.ink, fontSize: 14, fontWeight: FontWeight.w500)),
        const SizedBox(height: 6),
        Row(children: [
          for (final (n, m) in const ['CASH', 'CARD', 'TRANSFER'].indexed) ...[
            if (n > 0) const SizedBox(width: 8),
            Expanded(
              child: GestureDetector(
                onTap: () => setState(() => _method = m),
                child: Container(
                  height: 48,
                  alignment: Alignment.center,
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  decoration: BoxDecoration(color: _method == m ? K.yellow : K.surface2, borderRadius: BorderRadius.circular(12)),
                  child: Text(
                    switch (m) { 'CARD' => l.t('Банковская карта'), 'TRANSFER' => l.t('Безналичный'), _ => l.t('Наличные') },
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13, height: 1.15, color: _method == m ? K.page : K.ink),
                  ),
                ),
              ),
            ),
          ],
        ]),
      ]),
      step(3, l.t('Отсканируйте QR магазина'), l.t('Магазин нажимает «Подтвердить получение» и показывает QR'), [
        if (_qr != null)
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: K.greenSoft, borderRadius: BorderRadius.circular(14)),
            child: Row(children: [
              const Icon(LucideIcons.badgeCheck, color: K.green),
              const SizedBox(width: 10),
              Expanded(child: Text(l.t('QR считан'), style: const TextStyle(color: K.green, fontWeight: FontWeight.w700))),
              TextButton(onPressed: _scan, child: Text(l.t('Ещё раз'))),
            ]),
          )
        else ...[
          OutlinedButton(onPressed: _scan, style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)), child: Text('📷 ${l.t('Сканировать QR')}')),
          const SizedBox(height: 12),
          Text(l.t('QR магазина'), style: const TextStyle(color: K.ink, fontSize: 14, fontWeight: FontWeight.w500)),
          const SizedBox(height: 6),
          TextField(
            controller: _code,
            textAlign: TextAlign.center,
            textCapitalization: TextCapitalization.characters,
            style: const TextStyle(color: K.ink, fontSize: 18, fontFamily: 'monospace', letterSpacing: 3),
            decoration: InputDecoration(hintText: l.t('КОД ПОД QR'), contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12)),
            onChanged: (_) => setState(() => _err = null),
          ),
          const SizedBox(height: 4),
          Text(l.t('Или введите код, который написан под QR'), style: const TextStyle(color: K.muted, fontSize: 12)),
        ],
      ]),
      if (_err != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: RedNote(_err!)),
      FilledButton(onPressed: _busy ? null : _submit, style: FilledButton.styleFrom(textStyle: const TextStyle(fontFamily: kFont, fontSize: 15, fontWeight: FontWeight.w600)), child: Text(l.t('Подтвердить получение'))),
    ]);
  }

  Widget _item(Lang l, J i) {
    final id = i['id'] as String;
    Widget field(String label, TextEditingController c, bool accepted) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: const TextStyle(color: K.ink, fontSize: 14, fontWeight: FontWeight.w500)),
            const SizedBox(height: 6),
            TextField(
              controller: c,
              keyboardType: TextInputType.numberWithOptions(decimal: i['fraction'] == true),
              style: const TextStyle(color: K.ink, fontSize: 18, fontWeight: FontWeight.w600),
              decoration: const InputDecoration(fillColor: K.surface, contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10)),
              onChanged: (t) => _edit(i, accepted: accepted, text: t),
            ),
          ]),
        );
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: K.surface2, borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${i['name']}', style: const TextStyle(color: K.ink, fontSize: 16, fontWeight: FontWeight.w500, height: 1.25)),
        Text('${l.t('заказано {0}', ['${qty(i['qty'] as num)} ${i['unitLabel']}'])}${i['kind'] == 'BONUS' ? ' · ${l.t('Подарок, бесплатно')}' : ''}', style: const TextStyle(color: K.muted, fontSize: 14)),
        const SizedBox(height: 8),
        Row(children: [field(l.t('Доставлено'), _cd[id]!, false), const SizedBox(width: 8), field(l.t('Принято'), _ca[id]!, true)]),
      ]),
    );
  }
}
