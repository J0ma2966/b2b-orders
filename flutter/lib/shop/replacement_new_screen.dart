import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/offline_bar.dart';

/// Заявка на замену по полученному заказу, как /shop/replacements/new на сайте:
/// товар, количество, причина, комментарий и до 4 фото. Нужна связь.
class NewReplacementScreen extends StatefulWidget {
  const NewReplacementScreen({super.key, required this.orderId});
  final String orderId;
  @override
  State<NewReplacementScreen> createState() => _NewReplacementScreenState();
}

class _NewReplacementScreenState extends State<NewReplacementScreen> {
  Map<String, dynamic>? _data;
  String? _loadError;
  String? _item;
  String? _reason;
  final _qty = TextEditingController(text: '1');
  final _comment = TextEditingController();
  final _photos = <XFile>[];
  final _key = const Uuid().v4();
  bool _busy = false;
  Map<String, String> _err = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loadError = null);
    try {
      final r = await context.read<ApiClient>().get('/shop/orders/${widget.orderId}/replaceable');
      if (mounted) setState(() => _data = r);
    } catch (e) {
      if (mounted) setState(() => _loadError = errorText(context, e));
    }
  }

  List<Map> get _items => ((_data?['items'] as List?) ?? []).cast<Map>();
  List<Map> get _reasons => ((_data?['reasons'] as List?) ?? []).cast<Map>();
  Map? get _selected => _items.where((i) => i['orderItemId'] == _item).firstOrNull;

  Future<void> _save() async {
    final l = context.read<Lang>();
    final q = num.tryParse(_qty.text.trim().replaceAll(',', '.'));
    final max = (_selected?['maxQty'] as num?) ?? 0;
    final needsComment = _reasons.where((r) => r['value'] == _reason).firstOrNull?['needsComment'] == true;
    final err = <String, String>{
      if (_item == null) 'orderItemId': l.t('Выберите товар'),
      if (q == null || q <= 0) 'qty': l.t('Укажите количество'),
      if (q != null && _item != null && q > max) 'qty': l.t('Не больше {0}', [qty(max)]),
      if (_reason == null) 'reason': l.t('Выберите причину'),
      if (needsComment && _comment.text.trim().isEmpty) 'comment': l.t('Опишите причину'),
    };
    setState(() => _err = err);
    if (err.isNotEmpty) return;
    final api = context.read<ApiClient>();
    final nav = Navigator.of(context);
    setState(() => _busy = true);
    try {
      final fields = {'orderId': widget.orderId, 'orderItemId': _item!, 'qty': '$q', 'reason': _reason!, if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim()};
      final files = [for (final f in _photos) (name: f.name, bytes: await f.readAsBytes(), mime: f.mimeType)];
      await api.sendFiles('POST', '/shop/replacements', fields: fields, files: files, idempotencyKey: _key);
      if (!mounted) return;
      toast(context, l.t('Заявка отправлена поставщику'));
      nav.pop(true);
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
    final sel = _selected;
    return AppPage(
      bottom: _data == null || _items.isEmpty
          ? null
          : Padding(padding: EdgeInsets.fromLTRB(16, 8, 16, 12 + MediaQuery.paddingOf(context).bottom), child: BusyButton(label: l.t('Отправить заявку'), busy: _busy, onPressed: _save)),
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 8, 16, 0),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded)),
            Expanded(child: Headline(l.t('Заявка на замену'), size: 22)),
          ]),
        ),
        Expanded(
          child: _data == null
              ? Center(
                  child: _loadError == null
                      ? const CircularProgressIndicator()
                      : Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(mainAxisSize: MainAxisSize.min, children: [
                            Text(_loadError!, textAlign: TextAlign.center),
                            const SizedBox(height: 12),
                            OutlinedButton(onPressed: _load, child: Text(l.t('Повторить'))),
                          ]),
                        ),
                )
              : ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
                  Text(l.t('Заказ №{0}', [_data!['orderNumber']]), style: const TextStyle(color: C.muted)),
                  const SizedBox(height: 12),
                  if (_items.isEmpty)
                    Text(l.t('В этом заказе нечего заменить'), style: const TextStyle(color: C.muted))
                  else
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        DropdownButtonFormField<String>(
                          initialValue: _item,
                          isExpanded: true,
                          decoration: InputDecoration(labelText: l.t('Товар'), errorText: _err['orderItemId']),
                          items: [for (final i in _items) DropdownMenuItem(value: '${i['orderItemId']}', child: Text('${i['productName']} · ${l.srv(i['unitLabel'])}', maxLines: 1, overflow: TextOverflow.ellipsis))],
                          onChanged: (v) => setState(() => _item = v),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _qty,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.,]'))],
                          decoration: InputDecoration(
                            labelText: l.t('Количество'),
                            helperText: sel == null ? null : l.t('Не больше {0}', ['${qty((sel['maxQty'] as num?) ?? 0)} ${l.srv(sel['unitLabel'])}']),
                            errorText: _err['qty'],
                          ),
                        ),
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: _reason,
                          isExpanded: true,
                          decoration: InputDecoration(labelText: l.t('Причина'), errorText: _err['reason']),
                          items: [for (final r in _reasons) DropdownMenuItem(value: '${r['value']}', child: Text(l.srv(r['label'])))],
                          onChanged: (v) => setState(() => _reason = v),
                        ),
                        const SizedBox(height: 12),
                        TextField(controller: _comment, minLines: 2, maxLines: 5, decoration: InputDecoration(labelText: l.t('Комментарий'), errorText: _err['comment'])),
                        const SizedBox(height: 14),
                        Text(l.t('Фото (до 4)'), style: const TextStyle(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 8),
                        Wrap(spacing: 8, runSpacing: 8, children: [
                          for (final f in _photos)
                            Stack(children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(12),
                                child: FutureBuilder<Uint8List>(future: f.readAsBytes(), builder: (_, s) => s.hasData ? Image.memory(s.data!, width: 76, height: 76, fit: BoxFit.cover) : const SizedBox(width: 76, height: 76)),
                              ),
                              Positioned(
                                top: 2,
                                right: 2,
                                child: GestureDetector(
                                  onTap: () => setState(() => _photos.remove(f)),
                                  child: const CircleAvatar(radius: 11, backgroundColor: Colors.black54, child: Icon(Icons.close, size: 14, color: Colors.white)),
                                ),
                              ),
                            ]),
                          if (_photos.length < 4)
                            InkWell(
                              onTap: () async {
                                final files = await ImagePicker().pickMultiImage(maxWidth: 1600, maxHeight: 1600, imageQuality: 82, limit: 4 - _photos.length);
                                if (files.isNotEmpty) setState(() => _photos.addAll(files.take(4 - _photos.length)));
                              },
                              borderRadius: BorderRadius.circular(12),
                              child: Container(
                                width: 76,
                                height: 76,
                                decoration: BoxDecoration(color: C.page, borderRadius: BorderRadius.circular(12), border: Border.all(color: C.line)),
                                child: const Icon(Icons.add_a_photo_outlined, color: C.muted),
                              ),
                            ),
                        ]),
                        if (_err['photos'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_err['photos']!, style: const TextStyle(color: Color(0xFFDC2626), fontSize: 12))),
                        if (_err[''] != null) Padding(padding: const EdgeInsets.only(top: 12), child: ErrorNote(_err['']!)),
                      ]),
                    ),
                ]),
        ),
      ]),
    );
  }
}
