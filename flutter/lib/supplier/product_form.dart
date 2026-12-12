import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../i18n.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'supplier_data.dart';
import 'ui.dart';

/// Товар поставщика: новый или изменение существующего. Работает только со связью:
/// сервер присваивает артикул и сохраняет фото.

const unitKinds = ['PIECE', 'BOX', 'BLOCK', 'KG', 'PACK', 'LITER', 'OTHER'];
const unitKindRu = {'PIECE': 'шт.', 'BOX': 'коробка', 'BLOCK': 'блок', 'KG': 'кг', 'PACK': 'упаковка', 'LITER': 'л', 'OTHER': 'другая'};
const _maxPhotos = 8;

num? _num(String s) {
  final t = s.replaceAll(RegExp(r'\s'), '').replaceAll(',', '.');
  return t.isEmpty ? null : num.tryParse(t);
}

String _numText(Object? v) => v == null ? '' : money(v as num).replaceAll(',', '.');

final _numInput = [FilteringTextInputFormatter.allow(RegExp(r'[\d\s.,]'))];

class _UnitRow {
  _UnitRow(this.kind);
  String kind;
  final name = TextEditingController();
  final price = TextEditingController();
  final qty = TextEditingController();
}

class ProductFormScreen extends StatefulWidget {
  const ProductFormScreen({super.key, this.product});

  /// null — новый товар
  final J? product;
  @override
  State<ProductFormScreen> createState() => _ProductFormScreenState();
}

class _ProductFormScreenState extends State<ProductFormScreen> {
  late final J? _p = widget.product;
  late final _name = TextEditingController(text: '${_p?['name'] ?? ''}');
  late final _brand = TextEditingController(text: '${_p?['brand'] ?? ''}');
  late final _desc = TextEditingController(text: '${_p?['description'] ?? ''}');
  late final _weight = TextEditingController(text: _p?['weightKg'] == null ? '' : '${_p!['weightKg']}'.replaceAll('.', ','));
  late final _attrs = TextEditingController(text: [for (final a in ((_p?['attributes'] as List?) ?? []).cast<Map>()) '${a['name']}: ${a['value']}'].join('\n'));
  late String? _category = _p?['categoryId'] as String?;
  late bool _available = _p?['isAvailable'] != false;
  late bool _replace = _p?['allowReplacement'] != false;
  late final List<String> _photos = [...((_p?['photos'] as List?) ?? []).cast<String>()];
  final _removed = <String>[];
  final _newPhotos = <XFile>[];
  final _units = [_UnitRow('PIECE')];
  final _key = const Uuid().v4();
  bool _busy = false;
  Map<String, String> _err = {};

  bool get _isNew => _p == null;

  List<Map<String, String>>? _parseAttrs() {
    final rows = <Map<String, String>>[];
    for (final line in _attrs.text.split('\n')) {
      if (line.trim().isEmpty) continue;
      final i = line.indexOf(':');
      if (i <= 0) return null;
      rows.add({'name': line.substring(0, i).trim(), 'value': line.substring(i + 1).trim()});
    }
    return rows;
  }

  Future<void> _pick() async {
    final left = _maxPhotos - _photos.length - _newPhotos.length;
    if (left <= 0) return;
    try {
      final files = await ImagePicker().pickMultiImage(maxWidth: 1600, maxHeight: 1600, imageQuality: 82, limit: left);
      if (files.isNotEmpty) setState(() => _newPhotos.addAll(files.take(left)));
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    }
  }

  Future<void> _save() async {
    final l = context.read<Lang>();
    final err = <String, String>{};
    if (_name.text.trim().isEmpty) err['name'] = l.t('Введите название');
    final weight = _num(_weight.text);
    if (_weight.text.trim().isNotEmpty && weight == null) err['weightKg'] = l.t('Неверное число');
    final attrs = _parseAttrs();
    if (attrs == null) err['attributes'] = l.t('Каждая с новой строки: «Объём: 1 л»');
    final units = <Map<String, Object?>>[];
    if (_isNew) {
      for (final (i, u) in _units.indexed) {
        final price = _num(u.price.text), q = _num(u.qty.text);
        if (u.kind == 'OTHER' && u.name.text.trim().isEmpty) err['unit$i'] = l.t('Укажите название для единицы «другая»');
        if ((u.price.text.trim().isNotEmpty && price == null) || (u.qty.text.trim().isNotEmpty && q == null)) err['unit$i'] = l.t('Неверное число');
        units.add({'kind': u.kind, 'customName': u.kind == 'OTHER' ? u.name.text.trim() : '', 'price': price, 'qty': q ?? 0});
      }
      final kinds = units.map((u) => '${u['kind']}:${u['customName']}').toList();
      if (kinds.toSet().length != kinds.length) err['units'] = l.t('Одна и та же единица указана дважды');
    }
    setState(() => _err = err);
    if (err.isNotEmpty) return;

    final data = <String, Object?>{
      'name': _name.text.trim(),
      'brand': _brand.text.trim().isEmpty ? null : _brand.text.trim(),
      'description': _desc.text.trim().isEmpty ? null : _desc.text.trim(),
      'categoryId': _category,
      'weightKg': weight,
      'attributes': attrs,
      'isAvailable': _available,
      'allowReplacement': _replace,
      if (_isNew) 'units': units,
      if (!_isNew) 'removePhotos': _removed,
    };
    final api = context.read<ApiClient>();
    final store = context.read<SupplierData>();
    setState(() => _busy = true);
    try {
      final files = [for (final f in _newPhotos) (name: f.name, bytes: await f.readAsBytes(), mime: f.mimeType)];
      final path = _isNew ? '/supplier/products' : '/supplier/products/${_p!['id']}';
      final method = _isNew ? 'POST' : 'PUT';
      final key = _isNew ? _key : null;
      final r = files.isEmpty ? await api.send(method, path, body: data, idempotencyKey: key) : await api.sendFiles(method, path, data: data, files: files, idempotencyKey: key);
      final product = (r['product'] as Map).cast<String, dynamic>();
      await store.acceptProduct(product);
      if (!mounted) return;
      toast(context, _isNew ? l.t('Товар создан') : l.t('Сохранено'));
      Navigator.of(context).pop(product);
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
    final data = context.watch<SupplierData>();
    final live = _isNew ? null : data.products['${_p!['id']}'];
    Widget gap() => const SizedBox(height: 12);
    Widget section(String title, List<Widget> children) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          child: VCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: G.g900)),
              const SizedBox(height: 12),
              ...children,
            ]),
          ),
        );
    final photoCount = _photos.length + _newPhotos.length;
    return SupplierPage(
      bottom: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: FilledButton(
          onPressed: _busy ? null : _save,
          child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white)) : Text(_isNew ? l.t('Создать товар') : l.t('Сохранить')),
        ),
      ),
      child: Column(children: [
        const SupplierHeader(),
        Expanded(
          child: ListView(padding: const EdgeInsets.only(bottom: 28), children: [
            VBackTitle(_isNew ? l.t('Новый товар') : '${_p!['name']}', sub: _isNew ? l.t('Артикул присвоится автоматически') : '${l.t('Артикул')}: ${_p!['sku'] ?? '—'}'),
            if (_err[''] != null) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), child: Note(_err['']!)),
            section(l.t('Фотографии'), [
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final ph in _photos)
                  _Thumb(child: Photo(ph, size: 76, radius: 12, color: G.g100), onRemove: () => setState(() {
                        _photos.remove(ph);
                        _removed.add(ph);
                      })),
                for (final f in _newPhotos) _Thumb(child: _LocalImage(f), onRemove: () => setState(() => _newPhotos.remove(f))),
                if (photoCount < _maxPhotos)
                  InkWell(
                    onTap: _pick,
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      width: 76,
                      height: 76,
                      decoration: BoxDecoration(color: V.violetBg, borderRadius: BorderRadius.circular(12), border: Border.all(color: V.violetSoft)),
                      child: const Icon(LucideIcons.imagePlus, color: V.violet),
                    ),
                  ),
              ]),
              const SizedBox(height: 6),
              Text(l.t('До 8 фото'), style: const TextStyle(color: G.g500, fontSize: 12)),
              if (_err['photos'] != null) Text(_err['photos']!, style: const TextStyle(color: V.red, fontSize: 12)),
            ]),
            section(l.t('О товаре'), [
              TextField(controller: _name, textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(labelText: l.t('Название'), errorText: _err['name'])),
              gap(),
              DropdownButtonFormField<String?>(
                initialValue: data.categories.any((c) => c['id'] == _category) ? _category : null,
                isExpanded: true,
                decoration: InputDecoration(labelText: l.t('Категория'), errorText: _err['categoryId']),
                items: [DropdownMenuItem(value: null, child: Text(l.t('Без категории'))), for (final c in data.categories) DropdownMenuItem(value: '${c['id']}', child: Text('${c['name']}'))],
                onChanged: (v) => setState(() => _category = v),
              ),
              gap(),
              TextField(controller: _brand, decoration: InputDecoration(labelText: l.t('Бренд'), errorText: _err['brand'])),
              gap(),
              TextField(controller: _weight, keyboardType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _numInput, decoration: InputDecoration(labelText: l.t('Вес, кг'), errorText: _err['weightKg'])),
              gap(),
              TextField(controller: _desc, minLines: 2, maxLines: 6, decoration: InputDecoration(labelText: l.t('Описание'), errorText: _err['description'])),
              gap(),
              TextField(
                controller: _attrs,
                minLines: 2,
                maxLines: 8,
                decoration: InputDecoration(labelText: l.t('Характеристики'), helperText: l.t('Каждая с новой строки: «Объём: 1 л»'), errorText: _err['attributes']),
              ),
              SwitchListTile(contentPadding: EdgeInsets.zero, activeThumbColor: V.violet, value: _available, onChanged: (v) => setState(() => _available = v), title: Text(l.t('Доступен для заказа'), style: const TextStyle(fontSize: 15))),
              SwitchListTile(contentPadding: EdgeInsets.zero, activeThumbColor: V.violet, value: _replace, onChanged: (v) => setState(() => _replace = v), title: Text(l.t('Можно заменить по заявке'), style: const TextStyle(fontSize: 15))),
            ]),
            if (_isNew)
              section(l.t('Единицы продажи и цены'), [
                for (final (i, u) in _units.indexed) ...[
                  if (i > 0) const Divider(height: 24, color: G.g100),
                  Row(children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: u.kind,
                        decoration: InputDecoration(labelText: l.t('Единица')),
                        items: [for (final k in unitKinds) DropdownMenuItem(value: k, child: Text(l.t(unitKindRu[k]!)))],
                        onChanged: (v) => setState(() => u.kind = v ?? 'PIECE'),
                      ),
                    ),
                    if (_units.length > 1)
                      IconButton(onPressed: () => setState(() => _units.removeAt(i)), icon: const Icon(LucideIcons.x, size: 20, color: G.g500), tooltip: l.t('Убрать единицу')),
                  ]),
                  if (u.kind == 'OTHER') ...[gap(), TextField(controller: u.name, decoration: InputDecoration(labelText: l.t('Название единицы')))],
                  gap(),
                  Row(children: [
                    Expanded(child: TextField(controller: u.price, keyboardType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _numInput, decoration: InputDecoration(labelText: l.t('Цена, сум')))),
                    const SizedBox(width: 10),
                    Expanded(child: TextField(controller: u.qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _numInput, decoration: InputDecoration(labelText: l.t('Начальный остаток')))),
                  ]),
                  if (_err['unit$i'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_err['unit$i']!, style: const TextStyle(color: V.red, fontSize: 12))),
                ],
                if (_err['units'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_err['units']!, style: const TextStyle(color: V.red, fontSize: 13))),
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(onPressed: _units.length >= 10 ? null : () => setState(() => _units.add(_UnitRow('BOX'))), icon: const Icon(LucideIcons.plus, size: 18), label: Text(l.t('+ Единица').replaceFirst('+ ', ''))),
                ),
                Text(l.t('Без цены заказ в этой единице невозможен.'), style: const TextStyle(color: G.g500, fontSize: 12, height: 1.4)),
              ]),
            if (!_isNew && live != null)
              section(l.t('Единицы продажи и цены'), [
                for (final (i, u) in ((live['units'] as List?) ?? []).cast<Map>().indexed) ...[
                  if (i > 0) const Divider(height: 1, color: G.g100),
                  _UnitLine(unit: u.cast<String, dynamic>()),
                ],
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(onPressed: () => _addUnit(live), icon: const Icon(LucideIcons.plus, size: 18), label: Text(l.t('Добавить единицу'))),
                ),
              ]),
            if (!_isNew)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(foregroundColor: V.red),
                  onPressed: _busy ? null : _archive,
                  icon: const Icon(LucideIcons.archive, size: 18),
                  label: Text(l.t('Убрать из каталога')),
                ),
              ),
          ]),
        ),
      ]),
    );
  }

  Future<void> _archive() async {
    final l = context.read<Lang>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => Theme(
        data: supplierTheme(),
        child: AlertDialog(
          title: Text(l.t('Убрать товар из каталога?')),
          content: Text(l.t('Магазины перестанут его видеть. История заказов сохранится, вернуть товар можно на сайте.')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: Text(l.t('Отмена'))),
            TextButton(onPressed: () => Navigator.pop(c, true), style: TextButton.styleFrom(foregroundColor: V.red), child: Text(l.t('Убрать'))),
          ],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final api = context.read<ApiClient>();
    final store = context.read<SupplierData>();
    setState(() => _busy = true);
    try {
      final r = await api.put('/supplier/products/${_p!['id']}', {'archived': true});
      await store.acceptProduct((r['product'] as Map).cast<String, dynamic>());
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addUnit(J product) async {
    final r = await showModalBottomSheet<J>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (_) => Theme(data: supplierTheme(), child: _NewUnitSheet(productId: '${product['id']}')),
    );
    if (r != null && mounted) await context.read<SupplierData>().acceptProduct(r);
  }
}

class _Thumb extends StatelessWidget {
  const _Thumb({required this.child, required this.onRemove});
  final Widget child;
  final VoidCallback onRemove;
  @override
  Widget build(BuildContext context) => SizedBox(
        width: 76,
        height: 76,
        child: Stack(children: [
          Positioned.fill(child: ClipRRect(borderRadius: BorderRadius.circular(12), child: child)),
          Positioned(
            top: 2,
            right: 2,
            child: Material(
              color: Colors.black54,
              shape: const CircleBorder(),
              child: InkWell(customBorder: const CircleBorder(), onTap: onRemove, child: const Padding(padding: EdgeInsets.all(4), child: Icon(LucideIcons.x, size: 14, color: Colors.white))),
            ),
          ),
        ]),
      );
}

class _LocalImage extends StatelessWidget {
  const _LocalImage(this.file);
  final XFile file;
  @override
  Widget build(BuildContext context) => FutureBuilder<Uint8List>(
        future: file.readAsBytes(),
        builder: (_, s) => s.hasData ? Image.memory(s.data!, fit: BoxFit.cover, width: 76, height: 76) : Container(color: G.g100),
      );
}

/// Единица существующего товара: цена, минимум в заказе, продаётся ли. Сохраняется сразу.
class _UnitLine extends StatefulWidget {
  const _UnitLine({required this.unit});
  final J unit;
  @override
  State<_UnitLine> createState() => _UnitLineState();
}

class _UnitLineState extends State<_UnitLine> {
  late final _price = TextEditingController(text: _numText(widget.unit['price']));
  late final _min = TextEditingController(text: ((widget.unit['minOrderQty'] as num?) ?? 0) > 0 ? _numText(widget.unit['minOrderQty']) : '');
  bool _busy = false;
  String? _err;

  Future<void> _put(Map<String, Object?> body) async {
    final l = context.read<Lang>();
    final api = context.read<ApiClient>();
    final store = context.read<SupplierData>();
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      final r = await api.put('/supplier/units/${widget.unit['id']}', body);
      await store.acceptProduct((r['product'] as Map).cast<String, dynamic>());
      if (mounted) toast(context, r['priceReview'] == true ? l.t('Цена снижена на 30% и больше: изменение проверит администратор') : l.t('Сохранено'));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = e.fields.values.firstOrNull?.firstOrNull != null ? l.srv(e.fields.values.first.first) : l.srv(e.message));
    } catch (e) {
      if (mounted) setState(() => _err = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _save() {
    final l = context.read<Lang>();
    final price = _num(_price.text), min = _num(_min.text);
    if ((_price.text.trim().isNotEmpty && price == null) || (_min.text.trim().isNotEmpty && min == null)) return setState(() => _err = l.t('Неверное число'));
    _put({'price': price, 'minOrderQty': min ?? 0});
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final u = widget.unit;
    final active = u['isActive'] != false;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(l.srv(u['label']), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
          Text(l.t('доступно {0}', [qty((u['available'] as num?) ?? 0)]), style: const TextStyle(color: G.g500, fontSize: 13)),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: TextField(controller: _price, enabled: !_busy, keyboardType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _numInput, decoration: InputDecoration(labelText: l.t('Цена, сум')))),
          const SizedBox(width: 10),
          Expanded(child: TextField(controller: _min, enabled: !_busy, keyboardType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _numInput, decoration: InputDecoration(labelText: l.t('Минимум в заказе')))),
        ]),
        if (_err != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_err!, style: const TextStyle(color: V.red, fontSize: 12))),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(
            child: SizedBox(
              height: 40,
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40), foregroundColor: active ? G.g700 : V.violet),
                onPressed: _busy ? null : () => _put({'isActive': !active}),
                child: FittedBox(child: Text(active ? l.t('Снять с продажи') : l.t('Вернуть в продажу'))),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: SizedBox(
              height: 40,
              child: FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 40)), onPressed: _busy ? null : _save, child: FittedBox(child: Text(l.t('Сохранить')))),
            ),
          ),
        ]),
      ]),
    );
  }
}

class _NewUnitSheet extends StatefulWidget {
  const _NewUnitSheet({required this.productId});
  final String productId;
  @override
  State<_NewUnitSheet> createState() => _NewUnitSheetState();
}

class _NewUnitSheetState extends State<_NewUnitSheet> {
  final _row = _UnitRow('BOX');
  final _key = const Uuid().v4();
  bool _busy = false;
  String? _err;

  Future<void> _save() async {
    final l = context.read<Lang>();
    final price = _num(_row.price.text), q = _num(_row.qty.text);
    if (_row.kind == 'OTHER' && _row.name.text.trim().isEmpty) return setState(() => _err = l.t('Укажите название для единицы «другая»'));
    if ((_row.price.text.trim().isNotEmpty && price == null) || (_row.qty.text.trim().isNotEmpty && q == null)) return setState(() => _err = l.t('Неверное число'));
    setState(() => _busy = true);
    try {
      final r = await context.read<ApiClient>().post('/supplier/products/${widget.productId}/units', {'kind': _row.kind, 'customName': _row.kind == 'OTHER' ? _row.name.text.trim() : '', 'price': price, 'qty': q ?? 0}, _key);
      if (mounted) Navigator.of(context).pop((r['product'] as Map).cast<String, dynamic>());
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = e.fields.values.firstOrNull?.firstOrNull != null ? l.srv(e.fields.values.first.first) : l.srv(e.message));
    } catch (e) {
      if (mounted) setState(() => _err = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text(l.t('Добавить единицу'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          const SizedBox(height: 14),
          DropdownButtonFormField<String>(
            initialValue: _row.kind,
            decoration: InputDecoration(labelText: l.t('Единица')),
            items: [for (final k in unitKinds) DropdownMenuItem(value: k, child: Text(l.t(unitKindRu[k]!)))],
            onChanged: (v) => setState(() => _row.kind = v ?? 'BOX'),
          ),
          if (_row.kind == 'OTHER') ...[const SizedBox(height: 12), TextField(controller: _row.name, decoration: InputDecoration(labelText: l.t('Название единицы')))],
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextField(controller: _row.price, keyboardType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _numInput, decoration: InputDecoration(labelText: l.t('Цена, сум')))),
            const SizedBox(width: 10),
            Expanded(child: TextField(controller: _row.qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), inputFormatters: _numInput, decoration: InputDecoration(labelText: l.t('Начальный остаток')))),
          ]),
          if (_err != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_err!, style: const TextStyle(color: V.red))),
          const SizedBox(height: 14),
          FilledButton(onPressed: _busy ? null : _save, child: Text(l.t('Добавить'))),
        ]),
      ),
    );
  }
}
