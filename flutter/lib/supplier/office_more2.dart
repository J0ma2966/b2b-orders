part of 'office_screens.dart';

// Загрузка каталога из Excel, лист сборки и режим доставки — как страницы сайта
// /supplier/catalog/import, /documents/supplier/picking и /supplier/delivery.

// ───────────── Загрузка каталога из Excel ─────────────

class CatalogImportScreen extends StatefulWidget {
  const CatalogImportScreen({super.key});
  @override
  State<CatalogImportScreen> createState() => _CatalogImportScreenState();
}

class _CatalogImportScreenState extends State<CatalogImportScreen> {
  J? _check;
  J? _done;
  String? _busy;
  String? _err;
  List<String> _rowErrors = [];
  String _key = const Uuid().v4();

  Future<void> _pick() async {
    final api = context.read<ApiClient>();
    final l = context.read<Lang>();
    final f = (await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['xlsx'])).firstOrNull;
    if (f == null) return;
    final bytes = await f.readAsBytes();
    setState(() {
      _busy = 'check';
      _err = null;
      _check = null;
      _done = null;
      _rowErrors = [];
      _key = const Uuid().v4();
    });
    try {
      final r = await api.sendFiles('POST', '/supplier/catalog/import',
          files: [(name: f.name, bytes: bytes, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')], fileField: 'file');
      if (!mounted) return;
      setState(() {
        _check = r;
        _rowErrors = ((r['rowErrors'] as List?) ?? []).map((e) => l.srv(e)).toList();
      });
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _err = l.srv(e.fields.values.expand((v) => v).firstOrNull ?? e.message);
          _rowErrors = ((e.data['rowErrors'] as List?) ?? []).map((x) => l.srv(x)).toList();
        });
      }
    } catch (e) {
      if (mounted) setState(() => _err = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _apply() async {
    final api = context.read<ApiClient>();
    final data = context.read<SupplierData>();
    final l = context.read<Lang>();
    setState(() {
      _busy = 'apply';
      _err = null;
    });
    try {
      final r = await api.post('/supplier/catalog/import/apply', {'payload': _check!['payload'], 'fileName': _check!['fileName']}, _key);
      if (!mounted) return;
      setState(() => _done = r);
      unawaited(data.sync());
      toast(context, l.t('Каталог обновлён'));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = l.srv(e.fields.values.expand((v) => v).firstOrNull ?? e.message));
    } catch (e) {
      if (mounted) setState(() => _err = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Widget _section(String title, List<String> items) {
    final l = context.read<Lang>();
    if (items.isEmpty) return const SizedBox.shrink();
    const show = 20;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${l.t(title)} · ${items.length}', style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900)),
        const SizedBox(height: 4),
        for (final i in items.take(show)) Text('• $i', style: const TextStyle(fontSize: 13, color: G.g700, height: 1.4)),
        if (items.length > show) Text(l.tn('и ещё {n}', {'n': items.length - show}), style: const TextStyle(fontSize: 13, color: G.g500)),
      ]),
    );
  }

  Widget _plan(J p) {
    final l = context.read<Lang>();
    String sum(Object? v) => v == null ? l.t('без цены') : '${money(v as num)} ${l.t('сум')}';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _section('Новые товары', ((p['newProducts'] as List?) ?? []).map((e) => '$e').toList()),
      _section('Новые единицы у существующих товаров', ((p['newUnits'] as List?) ?? []).map((e) => '$e').toList()),
      _section('Изменение цены', [
        for (final x in _list(p['prices'])) '${x['label']}: ${sum(x['old'])} → ${sum(x['new'])}${x['drop'] == true ? ' ⚠ ${l.t('снижение на 30% и больше — уйдёт на проверку администратору')}' : ''}',
      ]),
      _section('Приход на склад', [for (final x in _list(p['incomes'])) '${x['label']}: +${qty((x['qty'] as num?) ?? 0)}']),
      if (((p['unchanged'] as num?) ?? 0) > 0) Text(l.tn('Без изменений: {n}', {'n': p['unchanged']}), style: const TextStyle(color: G.g500, fontSize: 13)),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final c = _check;
    return _OfficePage(
      title: l.t('Загрузка из Excel'),
      loading: false,
      error: null,
      onRefresh: () async {},
      children: [
        _pad(VCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _cardTitle(l.t('Как заполнить')),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('1. '),
              Expanded(
                child: Wrap(children: [
                  InkWell(onTap: () => shareExport(context, '/supplier/export/catalog'), child: Text(l.t('Скачайте текущий каталог'), style: const TextStyle(color: V.violet, fontWeight: FontWeight.w600))),
                  Text(' ${l.t('— это и есть шаблон.')}'),
                ]),
              ),
            ]),
            const SizedBox(height: 4),
            Text('2. ${l.t('Поменяйте цены, допишите новые товары, в столбце «Приход» укажите, сколько поступило на склад.')}', style: const TextStyle(height: 1.4)),
            const SizedBox(height: 4),
            Text('3. ${l.t('Загрузите файл: сначала покажем, что изменится, и только после подтверждения применим.')}', style: const TextStyle(height: 1.4)),
            const SizedBox(height: 8),
            Text(l.t('Товар находится по артикулу, а без артикула — по названию. Единица: шт., коробка, блок, кг, упаковка, л или своё название. Пустая цена не меняет текущую. Новые категории создаются сами.'), style: const TextStyle(color: G.g500, fontSize: 13, height: 1.4)),
          ]),
        )),
        _pad(VCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (_err != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Note.error(_err!)),
            if (_done != null) ...[
              Note.ok(l.tn('Файл «{name}» загружен.', {'name': c?['fileName'] ?? ''})),
              const SizedBox(height: 10),
              _plan((_done!['plan'] as Map).cast<String, dynamic>()),
            ] else if (c != null) ...[
              Text(l.tn('Проверьте, что изменится после загрузки «{name}»:', {'name': c['fileName']}), style: const TextStyle(height: 1.4)),
              const SizedBox(height: 10),
              _plan((c['plan'] as Map).cast<String, dynamic>()),
            ],
            if (_rowErrors.isNotEmpty) ...[
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: V.amberSoft, borderRadius: BorderRadius.circular(12)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('Эти строки будут пропущены:'), style: const TextStyle(fontWeight: FontWeight.w600, color: V.amber)),
                  for (final e in _rowErrors.take(20)) Text('• $e', style: const TextStyle(fontSize: 13, height: 1.4)),
                  if (_rowErrors.length > 20) Text(l.tn('и ещё {n}', {'n': _rowErrors.length - 20}), style: const TextStyle(fontSize: 13)),
                ]),
              ),
            ],
            const SizedBox(height: 12),
            if (c != null && _done == null) ...[
              BusyButton(label: l.t('Применить'), busy: _busy == 'apply', onPressed: _apply),
              const SizedBox(height: 8),
            ],
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
              onPressed: _busy != null ? null : _pick,
              icon: _busy == 'check' ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(LucideIcons.fileSpreadsheet, size: 18),
              label: Text(c == null ? l.t('Выбрать файл Excel') : l.t('Выбрать другой файл')),
            ),
          ]),
        )),
      ],
    );
  }
}

// ───────────── Лист сборки ─────────────

class PickingScreen extends StatefulWidget {
  const PickingScreen({super.key, this.ids});
  final List<String>? ids;
  @override
  State<PickingScreen> createState() => _PickingScreenState();
}

class _PickingScreenState extends State<PickingScreen> with _Loader {
  J? _p;

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/documents/picking', query: {'ids': widget.ids?.join(',')});
    if (mounted) setState(() => _p = r);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final p = _p;
    final orders = _list(p?['orders']);
    final lines = _list(p?['lines']);
    return _OfficePage(
      title: l.t('Лист сборки'),
      sub: p == null ? null : l.tn('Заказов: {n}', {'n': orders.length}),
      loading: loading,
      error: error,
      onRefresh: reload,
      children: p == null
          ? []
          : [
              if (lines.isEmpty)
                EmptyNote(LucideIcons.packageCheck, l.t('Нет заказов к сборке'))
              else ...[
                _pad(Text(orders.map((o) => '№${o['number']} ${o['shopName']}').join(' · '), style: const TextStyle(color: G.g500, fontSize: 13, height: 1.4))),
                VList(children: [
                  for (final x in lines)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Expanded(child: Text('${x['name']}', style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900))),
                          const SizedBox(width: 8),
                          Text('${qty((x['total'] as num?) ?? 0)} ${l.srv(x['unitLabel'])}', style: const TextStyle(fontWeight: FontWeight.w700, color: V.violet, fontSize: 16)),
                        ]),
                        const SizedBox(height: 4),
                        for (final b in _list(x['byShop']))
                          Text(
                            '№${b['orderNumber']} ${b['shopName']} — ${qty((b['qty'] as num?) ?? 0)}${((b['bonus'] as num?) ?? 0) > 0 ? ' (+${qty(b['bonus'] as num)} ${l.t('бонус')})' : ''}',
                            style: const TextStyle(color: G.g600, fontSize: 13, height: 1.4),
                          ),
                      ]),
                    ),
                ]),
              ],
            ],
    );
  }
}

// ───────────── Режим доставки ─────────────

class DeliveryModeScreen extends StatefulWidget {
  const DeliveryModeScreen({super.key, required this.onOpenDeliveries});
  final VoidCallback onOpenDeliveries;
  @override
  State<DeliveryModeScreen> createState() => _DeliveryModeScreenState();
}

class _DeliveryModeScreenState extends State<DeliveryModeScreen> with _Loader {
  J? _d;
  bool _busy = false;

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/delivery');
    if (mounted) setState(() => _d = r);
  }

  Future<void> _toggle(bool v) async {
    final api = context.read<ApiClient>();
    final session = context.read<Session>();
    setState(() => _busy = true);
    try {
      await api.put('/supplier/team/${_d!['memberId']}', {'delivers': v});
      await session.refreshMe();
      await fetch();
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final d = _d;
    final mine = d?['mine'] as Map?;
    final team = _list(d?['deliverers']);
    Widget stat(String k, Object? v) => Expanded(
          child: Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: G.g100, borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(k, style: const TextStyle(color: G.g500, fontSize: 12)),
              Text('${v ?? 0}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
            ]),
          ),
        );
    return _OfficePage(
      title: l.t('Доставка'),
      sub: l.t('Развозите заказы сами или поручите доставщикам'),
      loading: loading,
      error: error,
      onRefresh: reload,
      children: d == null
          ? []
          : [
              _pad(VCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Expanded(child: Text(l.t('Сам развожу заказы'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: G.g900))),
                    Switch(value: d['selfDelivery'] == true, onChanged: _busy ? null : _toggle),
                  ]),
                  const SizedBox(height: 6),
                  if (mine != null) ...[
                    Text(l.t('Готовые заказы назначайте на себя, а в дороге работайте в приложении доставки: маршрут дня, звонок магазину, приёмка по QR, частичная приёмка, оплата и работа без сети.'), style: const TextStyle(color: G.g500, fontSize: 13, height: 1.4)),
                    const SizedBox(height: 10),
                    Row(children: [stat(l.t('Назначено мне'), mine['assigned']), const SizedBox(width: 8), stat(l.t('В пути'), mine['inTransit']), const SizedBox(width: 8), stat(l.t('Замены'), mine['replacements'])]),
                    if (((mine['problems'] as num?) ?? 0) > 0) Padding(padding: const EdgeInsets.only(top: 8), child: Note.error(l.tn('Проблем с доставкой: {n}', {'n': mine['problems']}))),
                    const SizedBox(height: 12),
                    BusyButton(label: '🚚 ${l.t('Открыть приложение доставки')}', busy: false, onPressed: widget.onOpenDeliveries),
                  ] else
                    Text(l.t('Нет своих доставщиков? Включите — и вы появитесь в списке, кому назначать доставку, а у вас откроется приложение доставки.'), style: const TextStyle(color: G.g500, fontSize: 13, height: 1.4)),
                ]),
              )),
              if (((d['readyToAssign'] as num?) ?? 0) > 0) _pad(Note(l.tn('Готовы к доставке и ждут назначения: {n}', {'n': d['readyToAssign']}))),
              SectionLabel(l.t('Кто развозит'), trailing: VLink(l.t('Добавить доставщика →'), () => _open(context, const TeamScreen()))),
              if (team.isEmpty)
                _pad(Text(l.t('Пока некому доставлять заказы: включите «Сам развожу заказы» или добавьте доставщика.'), style: const TextStyle(color: G.g500, fontSize: 14, height: 1.4)))
              else
                VList(children: [
                  for (final m in team)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                      child: Row(children: [
                        Expanded(
                          child: Text.rich(TextSpan(children: [
                            TextSpan(text: '${m['name']}', style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900)),
                            TextSpan(text: ' · ${l.srv(m['roleText'])}${m['me'] == true ? ' · ${l.t('вы')}' : ''}', style: const TextStyle(color: G.g500)),
                          ])),
                        ),
                        Text(l.tn('в работе {n}', {'n': m['activeOrders']}), style: const TextStyle(color: G.g500, fontSize: 13)),
                      ]),
                    ),
                ]),
            ],
    );
  }
}
