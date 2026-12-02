import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/format.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'scan_screen.dart';
import 'ui.dart';

num? parseNum(String s) => num.tryParse(s.replaceAll(RegExp(r'\s'), '').replaceAll(',', '.'));

/// Приёмка у магазина: сколько принято по каждой позиции, сколько денег получено и QR магазина.
/// Всё сохраняется на телефоне сразу; без связи приёмка уходит позже и проводится один раз.
class AcceptScreen extends StatefulWidget {
  const AcceptScreen({super.key, required this.id});
  final String id;
  @override
  State<AcceptScreen> createState() => _AcceptScreenState();
}

class _AcceptScreenState extends State<AcceptScreen> {
  final Map<String, num> _accepted = {};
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
      _accepted[i['id'] as String] = i['qty'] as num;
    }
    _method = '${_v.d['paymentMethod'] ?? 'CASH'}';
    _money.text = money(_total);
  }

  num get _total => acceptedTotal(_v.items, _accepted);

  void _set(J item, num value) {
    final max = item['qty'] as num;
    setState(() {
      _accepted[item['id'] as String] = value < 0 ? 0 : (value > max ? max : value);
      if (!_moneyTouched) _money.text = money(_total);
      _err = null;
    });
  }

  Future<void> _type(J item) async {
    final l = context.read<Lang>();
    final c = TextEditingController(text: qty(_accepted[item['id']]!));
    final r = await showDialog<num>(
      context: context,
      builder: (ctx) => Theme(
        data: courierTheme(),
        child: AlertDialog(
          title: Text('${item['name']}', style: const TextStyle(fontSize: 16, color: K.ink)),
          content: TextField(
            controller: c,
            autofocus: true,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            style: const TextStyle(color: K.ink, fontSize: 20, fontWeight: FontWeight.w700),
            decoration: InputDecoration(labelText: l.t('Принято, {0}', [item['unitLabel']]), helperText: l.t('Заказано: {0}', [qty(item['qty'] as num)])),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l.t('Назад'))),
            TextButton(onPressed: () => Navigator.pop(ctx, parseNum(c.text)), child: Text(l.t('Готово'))),
          ],
        ),
      ),
    );
    if (r != null) _set(item, item['fraction'] == true ? r : r.truncate());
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
      items: [for (final i in _v.items) {'id': i['id'], 'delivered': i['qty'], 'accepted': _accepted[i['id']]}],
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

    return CourierPage(
      bottom: Theme(
        data: courierTheme(),
        child: Container(
          color: K.surface,
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: FilledButton(onPressed: _busy ? null : _submit, child: Text(l.t('Подтвердить приёмку'))),
            ),
          ),
        ),
      ),
      child: Column(children: [
        KHeader(l.t('Приёмка № {0}', [_v.d['number']])),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(12, 4, 12, 16), children: [
            KCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.t('Сколько принял магазин'), style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 16, color: K.ink)),
                Text('${_v.shop['name']}', style: const TextStyle(color: K.muted, fontSize: 13)),
                const SizedBox(height: 8),
                for (final i in _v.items) _item(l, i),
                if (refusedAll) Padding(padding: const EdgeInsets.only(top: 8), child: RedNote(l.t('Магазин отказался от всего товара: заказ будет отмечен как не доставленный'))),
              ]),
            ),
            const SizedBox(height: 10),
            KCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(l.t('Сумма по принятому'), style: const TextStyle(color: K.muted, fontSize: 14))),
                  Text('${money(total)} ${l.t('сум')}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: K.yellow)),
                ]),
                const SizedBox(height: 14),
                TextField(
                  controller: _money,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  style: const TextStyle(color: K.ink, fontSize: 22, fontWeight: FontWeight.w800),
                  decoration: InputDecoration(labelText: l.t('Получено денег'), suffixText: l.t('сум'), suffixStyle: const TextStyle(color: K.muted)),
                  onChanged: (_) => setState(() {
                    _moneyTouched = true;
                    _err = null;
                  }),
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(color: K.surface2, borderRadius: BorderRadius.circular(14)),
                  child: Row(children: [
                    for (final m in const ['CASH', 'CARD', 'TRANSFER'])
                      Expanded(
                        child: GestureDetector(
                          onTap: () => setState(() => _method = m),
                          child: Container(
                            height: 42,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(color: _method == m ? K.yellow : Colors.transparent, borderRadius: BorderRadius.circular(11)),
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 6),
                                child: Text(
                                  switch (m) { 'CARD' => l.t('Карта'), 'TRANSFER' => l.t('Перечисление'), _ => l.t('Наличные') },
                                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: _method == m ? K.page : K.ink),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ]),
                ),
                if (diff > 0)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(l.t('Останется в долг: {0} сум', [money(diff)]), style: const TextStyle(color: K.redInk, fontWeight: FontWeight.w600, fontSize: 13)),
                  )
                else if (diff < 0)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(
                      before > 0 ? l.t('Сверх заказа: {0} сум — пойдёт в погашение прежнего долга', [money(-diff)]) : l.t('Сверх заказа: {0} сум — останется переплатой магазина', [money(-diff)]),
                      style: const TextStyle(color: K.green, fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                  ),
              ]),
            ),
            const SizedBox(height: 10),
            KCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.t('QR магазина'), style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w600, fontSize: 16, color: K.ink)),
                const SizedBox(height: 4),
                Text(l.t('Магазин показывает QR заказа на своём телефоне. Он открывается и без интернета.'), style: const TextStyle(color: K.muted, fontSize: 13, height: 1.35)),
                const SizedBox(height: 12),
                if (_qr != null)
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: K.greenSoft, borderRadius: BorderRadius.circular(14)),
                    child: Row(children: [
                      const Icon(Icons.verified_rounded, color: K.green),
                      const SizedBox(width: 10),
                      Expanded(child: Text(l.t('QR считан'), style: const TextStyle(color: K.green, fontWeight: FontWeight.w700))),
                      TextButton(onPressed: _scan, child: Text(l.t('Ещё раз'))),
                    ]),
                  )
                else ...[
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(foregroundColor: K.yellow, side: const BorderSide(color: K.yellow, width: 1.5)),
                    onPressed: _scan,
                    icon: const Icon(Icons.qr_code_scanner_rounded),
                    label: Text(l.t('Сканировать QR')),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _code,
                    textCapitalization: TextCapitalization.characters,
                    style: const TextStyle(color: K.ink, fontSize: 18, fontWeight: FontWeight.w700, letterSpacing: 2),
                    decoration: InputDecoration(labelText: l.t('или код под QR')),
                    onChanged: (_) => setState(() => _err = null),
                  ),
                ],
              ]),
            ),
            if (_err != null) Padding(padding: const EdgeInsets.only(top: 10), child: RedNote(_err!)),
          ]),
        ),
      ]),
    );
  }

  Widget _item(Lang l, J i) {
    final id = i['id'] as String;
    final a = _accepted[id]!;
    final max = i['qty'] as num;
    final partial = a < max;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${i['name']}', style: const TextStyle(color: K.ink, fontSize: 15, height: 1.25)),
            Text(
              i['kind'] == 'BONUS' ? '${l.t('Заказано: {0}', [qty(max)])} ${i['unitLabel']} · ${l.t('Подарок, бесплатно')}' : '${l.t('Заказано: {0}', [qty(max)])} ${i['unitLabel']} · ${money(i['price'] as num)}',
              style: TextStyle(color: partial ? K.redInk : K.muted, fontSize: 12),
            ),
          ]),
        ),
        const SizedBox(width: 8),
        Container(
          height: 44,
          decoration: BoxDecoration(color: partial ? K.redSoft : K.surface2, borderRadius: BorderRadius.circular(99)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            _btn(Icons.remove_rounded, a > 0 ? () => _set(i, a - 1 < 0 ? 0 : a - 1) : null, l.t('Меньше')),
            InkWell(
              onTap: () => _type(i),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minWidth: 40),
                child: Text(qty(a), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17, color: K.ink)),
              ),
            ),
            _btn(Icons.add_rounded, a < max ? () => _set(i, a + 1) : null, l.t('Больше')),
          ]),
        ),
      ]),
    );
  }

  Widget _btn(IconData icon, VoidCallback? f, String label) => IconButton(
        onPressed: f == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                f();
              },
        tooltip: label,
        icon: Icon(icon, size: 22, color: f == null ? K.line : K.yellow),
      );
}
