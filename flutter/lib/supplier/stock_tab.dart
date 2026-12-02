import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../i18n.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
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
  int _seg = 0;
  final _q = TextEditingController();

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final low = data.lowStock;
    final q = _q.text.trim().toLowerCase();
    bool match(J p) => q.isEmpty || '${p['name']}'.toLowerCase().contains(q) || '${p['sku'] ?? ''}'.toLowerCase().contains(q);
    final all = data.productList.where(match).toList();
    return RefreshIndicator(
      color: V.violet,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
        VTitle(l.t('Склад'), sub: l.t('Товаров: {0} · на исходе {1}', [data.products.length, low.length])),
        Segments(index: _seg, onTap: (i) => setState(() => _seg = i), items: [(l.t('На исходе'), low.length), (l.t('Все товары'), 0)]),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
          child: TextField(
            controller: _q,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(hintText: l.t('Название товара'), prefixIcon: const Icon(Icons.search_rounded, color: V.muted), isDense: true),
          ),
        ),
        if (_seg == 0) ...[
          if (low.where((e) => match(e.$1)).isEmpty) EmptyNote(Icons.task_alt_rounded, l.t('Всё в наличии'), text: l.t('Товар появится здесь, когда остаток опустится до порога «мало на складе».')),
          for (final (p, u) in low.where((e) => match(e.$1))) Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: _lowRow(context, data, l, p, u)),
        ] else ...[
          if (all.isEmpty) EmptyNote(Icons.inventory_2_outlined, data.products.isEmpty ? l.t('Товаров пока нет') : l.t('Ничего не найдено'), text: data.products.isEmpty ? l.t('Добавьте товары на сайте — они появятся здесь.') : null),
          for (final p in all) Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: _product(context, data, l, p)),
        ],
      ]),
    );
  }

  Widget _lowRow(BuildContext context, SupplierData data, Lang l, J p, J u) {
    final pend = data.pendingStock(u['id'] as String);
    final left = ((u['available'] as num?) ?? 0) + pend;
    final thr = (u['lowStockThreshold'] as num?) ?? 1;
    return VCard(
      onTap: () => showUnitSheet(context, p, u),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${p['name']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, height: 1.25)),
              Text('${u['label']}', style: const TextStyle(color: V.muted, fontSize: 12.5)),
            ]),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(qty(left), style: const TextStyle(color: V.red, fontWeight: FontWeight.w800, fontSize: 18)),
            Text(l.t('осталось'), style: const TextStyle(color: V.muted, fontSize: 11)),
          ]),
        ]),
        const SizedBox(height: 8),
        ClipRRect(borderRadius: BorderRadius.circular(99), child: LinearProgressIndicator(value: (left / (thr * 2)).clamp(0.03, 1).toDouble(), minHeight: 5, backgroundColor: V.line, color: V.red)),
        if (pend != 0) Padding(padding: const EdgeInsets.only(top: 8), child: Note.waiting(l.t('Ждёт отправки. Отправим, когда появится связь'))),
      ]),
    );
  }

  Widget _product(BuildContext context, SupplierData data, Lang l, J p) {
    final units = ((p['units'] as List?) ?? []).cast<Map>().map((u) => u.cast<String, dynamic>()).toList();
    return VCard(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Photo(((p['photos'] as List?) ?? []).firstOrNull as String?, size: 44, radius: 10, color: V.page),
          const SizedBox(width: 12),
          Expanded(child: Text('${p['name']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, height: 1.25))),
          if (p['isAvailable'] == false)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(color: V.page, borderRadius: BorderRadius.circular(6)),
              child: Text(l.t('скрыт'), style: const TextStyle(color: V.muted, fontSize: 11, fontWeight: FontWeight.w700)),
            ),
        ]),
        const SizedBox(height: 4),
        for (final u in units)
          InkWell(
            onTap: () => showUnitSheet(context, p, u),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Builder(builder: (_) {
                final pend = data.pendingStock(u['id'] as String);
                final price = data.pendingPrice(u['id'] as String);
                final waiting = pend != 0 || price != null;
                final avail = ((u['available'] as num?) ?? 0) + pend;
                return Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${u['label']}', style: const TextStyle(color: V.muted, fontSize: 12.5)),
                      Text(
                        (price ?? u['price']) == null ? l.t('цена не задана') : '${money((price ?? u['price']) as num)} ${l.t('сум')}',
                        style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5, color: (price ?? u['price']) == null ? V.red : V.ink),
                      ),
                    ]),
                  ),
                  if (waiting) const Padding(padding: EdgeInsets.only(right: 8), child: Icon(Icons.schedule_send_rounded, size: 16, color: V.amber)),
                  Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text(qty(avail), style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: u['low'] == true && pend <= 0 ? V.red : V.ink)),
                    Text(((u['reserved'] as num?) ?? 0) > 0 ? l.t('в заказах {0}', [qty(u['reserved'] as num)]) : l.t('в наличии'), style: const TextStyle(color: V.muted, fontSize: 11)),
                  ]),
                  const Icon(Icons.chevron_right_rounded, color: V.muted),
                ]);
              }),
            ),
          ),
      ]),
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
