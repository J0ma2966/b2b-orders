import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/format.dart';
import 'supplier_data.dart';
import 'supplier_shell.dart';
import 'ui.dart';

num? _num(String s) => num.tryParse(s.replaceAll(RegExp(r'\s'), '').replaceAll(',', '.'));

/// Склад: остатки и цены. Список хранится на телефоне; приход, списание и цена без связи
/// встают в очередь (приход — с ключом повтора, дважды не проведётся).
class StockTab extends StatefulWidget {
  const StockTab({super.key});
  @override
  State<StockTab> createState() => _StockTabState();
}

class _StockTabState extends State<StockTab> {
  String _filter = 'all';
  final _q = TextEditingController();

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final q = _q.text.trim().toLowerCase();
    final rows = <(J, J, J?)>[];
    for (final p in data.productList) {
      if (q.isNotEmpty && !'${p['name']}'.toLowerCase().contains(q) && !'${p['sku'] ?? ''}'.toLowerCase().contains(q)) continue;
      final units = ((p['units'] as List?) ?? []).cast<Map>().map((u) => u.cast<String, dynamic>()).toList();
      for (final u in units) {
        final avail = ((u['available'] as num?) ?? 0) + data.pendingStock(u['id'] as String);
        final thr = u['lowStockThreshold'] as num?;
        if (_filter == 'low' && !(thr != null && thr > 0 && avail <= thr)) continue;
        if (_filter == 'out' && avail > 0) continue;
        rows.add((p, u, units.where((x) => x['id'] == u['baseUnitId']).firstOrNull));
      }
    }
    final b = OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: G.g200));
    return RefreshIndicator(
      color: V.violet,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
        VTitle(l.t('Остатки'), sub: l.t('Доступный остаток = физический − зарезервированный')),
        VSearch(controller: _q, hint: l.t('Товар'), onChanged: (_) => setState(() {})),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          child: DropdownButtonFormField<String>(
            initialValue: _filter,
            isExpanded: true,
            icon: const Icon(LucideIcons.chevronDown, size: 18, color: G.g700),
            style: const TextStyle(fontSize: 16, color: G.g900, fontFamily: sans),
            decoration: InputDecoration(contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), border: b, enabledBorder: b, focusedBorder: b),
            items: [
              DropdownMenuItem(value: 'all', child: Text(l.t('Все'))),
              DropdownMenuItem(value: 'low', child: Text(l.t('Мало на складе'))),
              DropdownMenuItem(value: 'out', child: Text(l.t('Нет в наличии'))),
            ],
            onChanged: (v) => setState(() => _filter = v ?? 'all'),
          ),
        ),
        if (rows.isEmpty)
          EmptyNote(LucideIcons.boxes, data.products.isEmpty ? l.t('Товаров пока нет') : l.t('Ничего не найдено'), text: data.products.isEmpty ? l.t('Добавьте товары на сайте — они появятся здесь.') : null)
        else
          VList(children: [for (final (p, u, base) in rows) _row(context, data, l, p, u, base)]),
      ]),
    );
  }

  Widget _row(BuildContext context, SupplierData data, Lang l, J p, J u, J? base) {
    final pend = data.pendingStock(u['id'] as String);
    final waiting = pend != 0 || data.pendingPrice(u['id'] as String) != null;
    final avail = ((u['available'] as num?) ?? 0) + pend;
    final thr = u['lowStockThreshold'] as num?;
    final hasThr = thr != null && thr > 0 && u['baseUnitId'] == null;
    final low = avail <= 0 || (hasThr && avail <= thr);
    const sub = TextStyle(color: G.g500, fontSize: 12, height: 1.4);
    return InkWell(
      onTap: () => showUnitSheet(context, p, u),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text.rich(
                TextSpan(children: [
                  TextSpan(text: '${p['name']}'),
                  TextSpan(text: ' · ${u['label']}', style: const TextStyle(color: G.g500, fontWeight: FontWeight.w400)),
                ]),
                style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14, height: 1.45, color: G.g900),
              ),
              Text(
                u['baseUnitId'] != null
                    ? '1 = ${qty((u['baseQty'] as num?) ?? 1)} ${base?['label'] ?? ''}'
                    : l.t('Физический {0} · Резерв {1}', [qty(((u['physical'] as num?) ?? 0) + pend), qty((u['reserved'] as num?) ?? 0)]),
                style: sub,
              ),
              if (hasThr)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(99),
                    child: LinearProgressIndicator(value: (avail / (thr * 2)).clamp(0.04, 1).toDouble(), minHeight: 6, backgroundColor: G.g100, color: low ? const Color(0xFFDC2626) : V.violet2),
                  ),
                ),
            ]),
          ),
          const SizedBox(width: 12),
          if (waiting) const Padding(padding: EdgeInsets.only(right: 8), child: Icon(LucideIcons.clockArrowUp, size: 16, color: V.amber)),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(qty(avail), style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: low ? const Color(0xFFDC2626) : G.g900)),
            const SizedBox(height: 2),
            Text(hasThr ? l.t('порог {0}', [qty(thr)]) : l.t('Доступно'), style: const TextStyle(color: G.g400, fontSize: 11)),
          ]),
        ]),
      ),
    );
  }
}

/// Действия с единицей товара: приход, списание, цена.
void showUnitSheet(BuildContext context, J product, J unit) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: Colors.white,
    builder: (_) => Theme(data: supplierTheme(), child: _UnitSheet(product: product, unit: unit)),
  );
}

class _UnitSheet extends StatefulWidget {
  const _UnitSheet({required this.product, required this.unit});
  final J product, unit;
  @override
  State<_UnitSheet> createState() => _UnitSheetState();
}

class _UnitSheetState extends State<_UnitSheet> {
  String _mode = 'INCOME'; // INCOME | WRITE_OFF | PRICE
  final _value = TextEditingController();
  final _reason = TextEditingController();
  String? _err;

  Future<void> _submit() async {
    final l = context.read<Lang>();
    final data = context.read<SupplierData>();
    final u = widget.unit;
    final v = _num(_value.text);
    final name = '${widget.product['name']}';
    if (v == null || v <= 0) return setState(() => _err = _mode == 'PRICE' ? l.t('Укажите цену') : l.t('Число больше нуля'));
    if (_mode == 'WRITE_OFF' && _reason.text.trim().isEmpty) return setState(() => _err = l.t('Укажите основание'));
    final avail = ((u['available'] as num?) ?? 0) + data.pendingStock(u['id'] as String);
    if (_mode == 'WRITE_OFF' && v > avail) return setState(() => _err = l.t('Свободно только {0}', [qty(avail)]));
    final online = context.read<ConnectionMonitor>().online;
    final messenger = ScaffoldMessenger.of(context);
    final nav = Navigator.of(context);
    if (_mode == 'PRICE') {
      await data.setPrice(u['id'] as String, v, label: l.t('Цена: {0} — {1} сум', [name, money(v)]));
    } else {
      await data.stock(u['id'] as String, _mode, v,
          reason: _reason.text.trim(), label: _mode == 'INCOME' ? l.t('Приход: {0} — {1} {2}', [name, qty(v), u['label']]) : l.t('Списание: {0} — {1} {2}', [name, qty(v), u['label']]));
    }
    nav.pop();
    messenger.showSnackBar(SnackBar(content: Text(online ? l.t('Сохранено') : l.t('Нет связи. Сохранено на телефоне и уйдёт, когда появится связь'))));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final data = context.watch<SupplierData>();
    final u = widget.unit;
    final pend = data.pendingStock(u['id'] as String);
    final derived = u['baseUnitId'] != null;
    final price = data.pendingPrice(u['id'] as String) ?? u['price'] as num?;
    final oldPrice = u['price'] as num?;
    final newPrice = _num(_value.text);
    final bigDrop = _mode == 'PRICE' && oldPrice != null && oldPrice > 0 && newPrice != null && newPrice <= oldPrice * 0.7;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Text('${widget.product['name']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, height: 1.25)),
          Text('${u['label']}', style: const TextStyle(color: V.muted, fontSize: 13)),
          const SizedBox(height: 12),
          Row(children: [
            _stat(l.t('В наличии'), qty(((u['available'] as num?) ?? 0) + pend)),
            const SizedBox(width: 8),
            _stat(l.t('В заказах'), qty((u['reserved'] as num?) ?? 0)),
            const SizedBox(width: 8),
            _stat(l.t('Цена'), price == null ? '—' : money(price)),
          ]),
          if (pend != 0 || data.pendingPrice(u['id'] as String) != null) Padding(padding: const EdgeInsets.only(top: 8), child: Note.waiting(l.t('Есть изменения, которые ждут отправки'))),
          const SizedBox(height: 12),
          Segments(
            index: const ['INCOME', 'WRITE_OFF', 'PRICE'].indexOf(_mode),
            onTap: (i) => setState(() {
              _mode = const ['INCOME', 'WRITE_OFF', 'PRICE'][i];
              _value.clear();
              _err = null;
            }),
            items: [(l.t('Приход'), 0), (l.t('Списание'), 0), (l.t('Цена'), 0)],
          ),
          const SizedBox(height: 12),
          if (derived && _mode != 'PRICE')
            Note(l.t('Остаток этой единицы считается от основной. Приход и списание делайте в основной единице.'))
          else ...[
            TextField(
              controller: _value,
              autofocus: true,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
              decoration: InputDecoration(
                labelText: _mode == 'PRICE' ? l.t('Новая цена') : (_mode == 'INCOME' ? l.t('Сколько пришло') : l.t('Сколько списать')),
                suffixText: _mode == 'PRICE' ? l.t('сум') : '${u['label']}',
                fillColor: V.page,
              ),
              onChanged: (_) => setState(() => _err = null),
            ),
            if (_mode == 'WRITE_OFF') ...[
              const SizedBox(height: 8),
              TextField(controller: _reason, decoration: InputDecoration(labelText: l.t('Основание: бой, срок годности…'), fillColor: V.page), onChanged: (_) => setState(() => _err = null)),
            ],
            if (bigDrop) Padding(padding: const EdgeInsets.only(top: 8), child: Note(l.t('Цена ниже прежней на 30% и больше: её проверит администратор платформы.'), fg: V.amber, bg: V.amberSoft)),
            if (_err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Note.error(_err!)),
            const SizedBox(height: 14),
            FilledButton(onPressed: _submit, child: Text(_mode == 'PRICE' ? l.t('Сохранить цену') : (_mode == 'INCOME' ? l.t('Записать приход') : l.t('Списать')))),
          ],
        ]),
      ),
    );
  }

  Widget _stat(String k, String v) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: V.page, borderRadius: BorderRadius.circular(12)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(k, style: const TextStyle(color: V.muted, fontSize: 11.5)),
            FittedBox(fit: BoxFit.scaleDown, child: Text(v, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16))),
          ]),
        ),
      );
}
