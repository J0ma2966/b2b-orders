part of 'office_screens.dart';

// Остальные разделы «Ещё» поставщика, как страницы сайта /supplier/...: замены, возвращённые
// товары, комиссия платформы, профиль компании, территория доставки, карта и журнал действий.

(Color, Color) _tone(String c) => switch (c) {
  'blue' => (V.blue, V.blueSoft),
  'yellow' => (V.amber, V.amberSoft),
  'red' => (V.red, V.redSoft),
  'green' => (V.green, V.greenSoft),
  _ => (G.g600, G.g100),
};

Widget _badge(String color, String text) {
  final (fg, bg) = _tone(color);
  return _pill(text, fg, bg);
}

const _replacementColor = {'NEW': 'blue', 'APPROVED': 'yellow', 'REJECTED': 'red', 'ASSIGNED': 'yellow', 'DONE': 'green', 'CREDITED': 'green', 'CANCELLED': 'gray'};
const _replacementLabel = {
  'NEW': 'На рассмотрении',
  'APPROVED': 'Согласована',
  'REJECTED': 'Отклонена',
  'ASSIGNED': 'Передана доставщику',
  'DONE': 'Выполнена',
  'CREDITED': 'Зачтена в баланс',
  'CANCELLED': 'Отменена',
};
const _returnedColor = {'PENDING_CHECK': 'blue', 'CHECKED': 'yellow', 'USABLE': 'green', 'DEFECTIVE': 'red', 'WRITTEN_OFF': 'gray', 'DISPOSED': 'gray', 'BACK_TO_STOCK': 'green'};

/// Строка фильтра по статусу: «Все» и статусы с количеством.
class _StatusChips extends StatelessWidget {
  const _StatusChips({required this.items, required this.value, required this.onChanged});
  final List<(String?, String, int)> items;
  final String? value;
  final ValueChanged<String?> onChanged;
  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    padding: const EdgeInsets.symmetric(horizontal: 16),
    child: Row(
      children: [
        for (final (v, label, n) in items)
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(n > 0 ? '$label · $n' : label),
              selected: value == v,
              showCheckmark: false,
              selectedColor: V.violet,
              backgroundColor: Colors.white,
              side: BorderSide(color: value == v ? V.violet : G.g200),
              labelStyle: TextStyle(color: value == v ? Colors.white : G.g700, fontWeight: FontWeight.w500),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
              onSelected: (_) => onChanged(v),
            ),
          ),
      ],
    ),
  );
}

/// Фото к заявке; нажатие открывает фото на весь экран.
class _Media extends StatelessWidget {
  const _Media(this.photos);
  final List<String> photos;
  @override
  Widget build(BuildContext context) => photos.isEmpty
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final p in photos)
                GestureDetector(
                  onTap: () => showDialog<void>(
                    context: context,
                    builder: (c) => GestureDetector(
                      onTap: () => Navigator.pop(c),
                      child: InteractiveViewer(child: Photo(p, size: null, radius: 0, color: Colors.black)),
                    ),
                  ),
                  child: Photo(p, size: 76, radius: 12, fit: BoxFit.cover),
                ),
            ],
          ),
        );
}

/// Пара «название — значение», как DefinitionList на сайте. Пустые значения не показываются.
Widget _defs(List<(String, Object?)> rows) => Column(
  crossAxisAlignment: CrossAxisAlignment.stretch,
  children: [
    for (final (k, v) in rows)
      if (v != null && '$v'.isNotEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(k, style: const TextStyle(color: G.g500, fontSize: 13)),
              const SizedBox(height: 1),
              v is Widget ? v : Text('$v', style: const TextStyle(color: G.g900, fontSize: 15, height: 1.35)),
            ],
          ),
        ),
  ],
);

Widget _cardTitle(String t, [String? sub]) => Padding(
  padding: const EdgeInsets.only(bottom: 10),
  child: Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        t,
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: G.g900),
      ),
      if (sub != null)
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(sub, style: const TextStyle(color: G.g500, fontSize: 13, height: 1.4)),
        ),
    ],
  ),
);

Widget _pad(Widget w) => Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), child: w);

void _open(BuildContext context, Widget w) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => w));

// ───────────── Замены ─────────────

class ReplacementsScreen extends StatefulWidget {
  const ReplacementsScreen({super.key});
  @override
  State<ReplacementsScreen> createState() => _ReplacementsScreenState();
}

class _ReplacementsScreenState extends State<ReplacementsScreen> with _Loader {
  List<J> _rows = [];
  Map<String, dynamic> _counts = {};
  String? _status;
  final _q = TextEditingController();

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/replacements', query: {'status': _status, 'q': _q.text.trim().isEmpty ? null : _q.text.trim(), 'limit': '100'});
    if (mounted) {
      setState(() {
        _rows = _list(r['replacements']);
        _counts = (r['counts'] as Map?)?.cast<String, dynamic>() ?? {};
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return _OfficePage(
      title: l.t('Замены'),
      loading: loading,
      error: error,
      onRefresh: reload,
      children: [
        VSearch(controller: _q, hint: l.t('Товар или магазин'), icon: true, onChanged: (_) => reload()),
        _StatusChips(
          items: [(null, l.t('Все'), 0), for (final e in _replacementLabel.entries) (e.key, l.t(e.value), ((_counts[e.key] as num?) ?? 0).toInt())],
          value: _status,
          onChanged: (v) {
            setState(() => _status = v);
            reload();
          },
        ),
        const SizedBox(height: 12),
        if (_rows.isEmpty)
          EmptyNote(LucideIcons.repeat2, l.t('Заявок нет'))
        else
          for (final r in _rows)
            _pad(
              VCard(
                onTap: () async {
                  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ReplacementScreen(id: '${r['id']}')));
                  reload();
                },
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Text(
                            '${r['productName']} — ${qty((r['qty'] as num?) ?? 0)} ${l.srv(r['unitLabel'])}',
                            style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                          ),
                        ),
                        const SizedBox(width: 8),
                        _badge(_replacementColor['${r['status']}'] ?? 'gray', l.srv(r['statusText'])),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text('${l.tn('Замена №{n}', {'n': '${r['number']}'})} · ${r['shopName']} · ${l.t('Заказ №{0}', [r['orderNumber']])}', style: const TextStyle(color: G.g500, fontSize: 13)),
                    Text('${l.srv(r['reasonText'])} · ${dateTime(r['createdAt'] as String?)}', style: const TextStyle(color: G.g500, fontSize: 13)),
                  ],
                ),
              ),
            ),
      ],
    );
  }
}

class ReplacementScreen extends StatefulWidget {
  const ReplacementScreen({super.key, required this.id});
  final String id;
  @override
  State<ReplacementScreen> createState() => _ReplacementScreenState();
}

class _ReplacementScreenState extends State<ReplacementScreen> with _Loader {
  J? _r;
  final _comment = TextEditingController();
  final _creditComment = TextEditingController();
  String? _courier;
  String? _order;
  String? _busy;
  String? _err;
  final _creditKey = const Uuid().v4();

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/replacements/${widget.id}');
    if (mounted) setState(() => _r = (r['replacement'] as Map).cast<String, dynamic>());
  }

  Future<void> _do(String what, String path, Map<String, dynamic> body, {String? key, String? done}) async {
    final api = context.read<ApiClient>();
    final l = context.read<Lang>();
    setState(() {
      _busy = what;
      _err = null;
    });
    try {
      final r = await api.post(path, body, key ?? const Uuid().v4());
      if (!mounted) return;
      setState(() => _r = (r['replacement'] as Map).cast<String, dynamic>());
      if (done != null) toast(context, l.t(done));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = l.srv(e.fields.values.expand((v) => v).firstOrNull ?? e.message));
    } catch (e) {
      if (mounted) setState(() => _err = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _credit() async {
    final l = context.read<Lang>();
    final ok = await _dialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        content: Text(l.t('Зачесть стоимость в баланс магазина?')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: Text(l.t('Отмена'))),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(l.t('Зачесть в баланс'))),
        ],
      ),
    );
    if (ok != true) return;
    await _do('credit', '/supplier/replacements/${widget.id}/credit', {if (_creditComment.text.trim().isNotEmpty) 'comment': _creditComment.text.trim()}, key: _creditKey, done: 'Зачтено в баланс');
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final r = _r;
    final couriers = _list(r?['couriers']);
    final orders = _list(r?['orders']);
    final courier = r?['courier'] as Map?;
    final newOrder = r?['newOrder'] as Map?;
    return _OfficePage(
      title: r == null ? l.t('Замены') : l.tn('Замена №{n}', {'n': '${r['number']}'}),
      loading: loading,
      error: error,
      onRefresh: reload,
      trailing: r == null ? null : Align(alignment: Alignment.centerLeft, child: _badge(_replacementColor['${r['status']}'] ?? 'gray', l.srv(r['statusText']))),
      children: r == null
          ? []
          : [
              _pad(
                VCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _defs([
                        (l.t('Товар'), '${r['productName']} — ${qty((r['qty'] as num?) ?? 0)} ${l.srv(r['unitLabel'])}'),
                        (l.t('Магазин'), VLink('${r['shopName']}', () => _open(context, SupplierShopScreen(id: '${r['shopId']}')))),
                        (l.t('Исходный заказ'), VLink('№${r['orderNumber']}', () => _open(context, SupplierOrderScreen(id: '${r['orderId']}')))),
                        (l.t('Причина'), l.srv(r['reasonText'])),
                        (l.t('Комментарий'), r['comment']),
                        (l.t('Создана'), dateTime(r['createdAt'] as String?)),
                        (l.t('Решение'), r['decisionComment']),
                        (l.t('Доставщик'), courier?['name'] ?? (newOrder == null ? null : l.tn('с заказом №{n}', {'n': '${newOrder['number']}'}))),
                        (l.t('Выполнена'), r['completedAt'] == null ? null : dateTime(r['completedAt'] as String?)),
                        (l.t('Зачтено в баланс'), r['creditedAmount'] == null ? null : '${money(r['creditedAmount'] as num)} ${l.t('сум')}'),
                      ]),
                      _Media(((r['photos'] as List?) ?? []).cast<String>()),
                    ],
                  ),
                ),
              ),
              if (_err != null) _pad(Note.error(_err!)),
              if (r['canDecide'] == true)
                _pad(
                  VCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _cardTitle(
                          l.t('Решение'),
                          l.tn('На складе доступно {qty} {unit}. При согласовании новый товар резервируется.', {'qty': qty((r['availableQty'] as num?) ?? 0), 'unit': l.srv(r['unitLabel'])}),
                        ),
                        TextField(
                          controller: _comment,
                          decoration: InputDecoration(labelText: l.t('Комментарий магазину')),
                        ),
                        const SizedBox(height: 12),
                        BusyButton(
                          label: l.t('Согласовать и зарезервировать'),
                          busy: _busy == 'approve',
                          onPressed: () => _do('approve', '/supplier/replacements/${widget.id}/decision', {
                            'approve': true,
                            if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim(),
                          }, done: 'Сохранено'),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: V.red,
                            side: const BorderSide(color: V.red),
                            minimumSize: const Size.fromHeight(48),
                          ),
                          onPressed: _busy != null
                              ? null
                              : () {
                                  if (_comment.text.trim().isEmpty) return setState(() => _err = l.t('Укажите причину отказа'));
                                  _do('reject', '/supplier/replacements/${widget.id}/decision', {'approve': false, 'comment': _comment.text.trim()}, done: 'Сохранено');
                                },
                          child: Text(l.t('Отклонить')),
                        ),
                      ],
                    ),
                  ),
                ),
              if (r['canAssign'] == true)
                _pad(
                  VCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _cardTitle(l.t('Кто выполнит замену')),
                        DropdownButtonFormField<String?>(
                          initialValue: _courier,
                          isExpanded: true,
                          decoration: InputDecoration(labelText: l.t('Отдельным заданием доставщику')),
                          items: [
                            const DropdownMenuItem<String?>(value: null, child: Text('—')),
                            for (final c in couriers) DropdownMenuItem<String?>(value: '${c['id']}', child: Text('${c['name']}')),
                          ],
                          onChanged: (v) => setState(() {
                            _courier = v;
                            if (v != null) _order = null;
                          }),
                        ),
                        if (orders.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          DropdownButtonFormField<String?>(
                            key: ValueKey('o$_courier'),
                            initialValue: _order,
                            isExpanded: true,
                            decoration: InputDecoration(labelText: l.t('или вместе с новым заказом магазина')),
                            items: [
                              const DropdownMenuItem<String?>(value: null, child: Text('—')),
                              for (final o in orders) DropdownMenuItem<String?>(value: '${o['id']}', child: Text(l.tn('Заказ №{n}', {'n': '${o['number']}'}))),
                            ],
                            onChanged: (v) => setState(() {
                              _order = v;
                              if (v != null) _courier = null;
                            }),
                          ),
                        ],
                        const SizedBox(height: 12),
                        BusyButton(
                          label: l.t('Назначить'),
                          busy: _busy == 'assign',
                          onPressed: () {
                            if (_courier == null && _order == null) return setState(() => _err = l.t('Выберите доставщика или заказ'));
                            _do('assign', '/supplier/replacements/${widget.id}/assign', {'courierId': ?_courier, 'orderId': ?_order}, done: 'Сохранено');
                          },
                        ),
                      ],
                    ),
                  ),
                ),
              if (r['canCredit'] == true)
                _pad(
                  VCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _cardTitle(
                          l.t('Или зачесть в баланс'),
                          l.tn('Товар не меняется: долг магазина уменьшится на {sum} по цене из заказа.', {'sum': '${money((r['creditAmount'] as num?) ?? 0)} ${l.t('сум')}'}),
                        ),
                        TextField(
                          controller: _creditComment,
                          decoration: InputDecoration(labelText: l.t('Комментарий магазину')),
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                          onPressed: _busy != null ? null : _credit,
                          child: _busy == 'credit' ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : Text(l.t('Зачесть в баланс')),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
    );
  }
}

// ───────────── Возвращённые товары ─────────────

class ReturnedScreen extends StatefulWidget {
  const ReturnedScreen({super.key});
  @override
  State<ReturnedScreen> createState() => _ReturnedScreenState();
}

class _ReturnedScreenState extends State<ReturnedScreen> with _Loader {
  List<J> _rows = [];
  List<J> _statuses = [];
  Map<String, dynamic> _counts = {};
  String? _status;

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/returned', query: {'status': _status, 'limit': '100'});
    if (mounted) {
      setState(() {
        _rows = _list(r['items']);
        _statuses = _list(r['statuses']);
        _counts = (r['counts'] as Map?)?.cast<String, dynamic>() ?? {};
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return _OfficePage(
      title: l.t('Возвращённые товары'),
      sub: l.t('Забранный при замене товар не возвращается в остаток автоматически'),
      loading: loading,
      error: error,
      onRefresh: reload,
      children: [
        _StatusChips(
          items: [(null, l.t('Все'), 0), for (final s in _statuses) ('${s['value']}', l.srv(s['label']), ((_counts['${s['value']}'] as num?) ?? 0).toInt())],
          value: _status,
          onChanged: (v) {
            setState(() => _status = v);
            reload();
          },
        ),
        const SizedBox(height: 12),
        if (_rows.isEmpty)
          EmptyNote(LucideIcons.undo2, l.t('Возвращённых товаров нет'))
        else
          for (final r in _rows)
            _pad(_ReturnedCard(key: ValueKey('${r['id']}${r['status']}'), item: r, statuses: _statuses, onChanged: (n) => setState(() => _rows = [for (final x in _rows) x['id'] == n['id'] ? n : x]))),
      ],
    );
  }
}

class _ReturnedCard extends StatefulWidget {
  const _ReturnedCard({super.key, required this.item, required this.statuses, required this.onChanged});
  final J item;
  final List<J> statuses;
  final ValueChanged<J> onChanged;
  @override
  State<_ReturnedCard> createState() => _ReturnedCardState();
}

class _ReturnedCardState extends State<_ReturnedCard> {
  late String _status = '${widget.item['status']}';
  final _comment = TextEditingController();
  bool _busy = false;
  String? _err;

  Future<void> _save() async {
    final api = context.read<ApiClient>();
    final l = context.read<Lang>();
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      final r = await api.put('/supplier/returned/${widget.item['id']}', {'status': _status, if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim()});
      if (!mounted) return;
      toast(context, l.t('Сохранено'));
      widget.onChanged((r['item'] as Map).cast<String, dynamic>());
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = l.srv(e.fields.values.expand((v) => v).firstOrNull ?? e.message));
    } catch (e) {
      if (mounted) setState(() => _err = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final r = widget.item;
    final rep = r['replacement'] as Map?;
    return VCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  '${r['productName']} — ${qty((r['qty'] as num?) ?? 0)} ${l.srv(r['unitLabel'])}',
                  style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                ),
              ),
              const SizedBox(width: 8),
              _badge(_returnedColor['${r['status']}'] ?? 'gray', l.srv(r['statusText'])),
            ],
          ),
          const SizedBox(height: 4),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text('${r['shopName']} · ${l.t('заказ')} ', style: const TextStyle(color: G.g500, fontSize: 13)),
              InkWell(
                onTap: () => _open(context, SupplierOrderScreen(id: '${r['orderId']}')),
                child: Text('№${r['orderNumber']}', style: const TextStyle(color: V.violet, fontSize: 13)),
              ),
              if (rep != null) ...[
                const Text(' · ', style: TextStyle(color: G.g500, fontSize: 13)),
                InkWell(
                  onTap: () => _open(context, ReplacementScreen(id: '${rep['id']}')),
                  child: Text(l.tn('замена №{n}', {'n': '${rep['number']}'}), style: const TextStyle(color: V.violet, fontSize: 13)),
                ),
              ],
              Text(
                ' · ${l.srv(r['reasonText'])} · ${dateTime(r['createdAt'] as String?)}${r['courierName'] == null ? '' : ' · ${r['courierName']}'}',
                style: const TextStyle(color: G.g500, fontSize: 13),
              ),
            ],
          ),
          if (r['comment'] != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(l.srv(r['comment']), style: const TextStyle(fontSize: 14)),
            ),
          _Media(((r['photos'] as List?) ?? []).cast<String>()),
          if (r['isFinal'] != true) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _status,
              isExpanded: true,
              decoration: InputDecoration(labelText: l.t('Статус')),
              items: [for (final s in widget.statuses) DropdownMenuItem(value: '${s['value']}', child: Text(l.srv(s['label'])))],
              onChanged: (v) => setState(() => _status = v ?? _status),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _comment,
              decoration: InputDecoration(labelText: l.t('Комментарий')),
            ),
            if (_err != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(_err!, style: const TextStyle(color: V.red, fontSize: 13)),
              ),
            const SizedBox(height: 10),
            OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(44)),
              onPressed: _busy ? null : _save,
              child: _busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : Text(l.t('Сохранить')),
            ),
          ],
        ],
      ),
    );
  }
}

// ───────────── Комиссия платформы ─────────────

const _months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

class CommissionScreen extends StatefulWidget {
  const CommissionScreen({super.key});
  @override
  State<CommissionScreen> createState() => _CommissionScreenState();
}

class _CommissionScreenState extends State<CommissionScreen> with _Loader {
  J? _c;

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/commission');
    if (mounted) setState(() => _c = r);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final c = _c;
    String sum(Object? v) => '${money((v as num?) ?? 0)} ${l.t('сум')}';
    String period(String? p) {
      final d = DateTime.tryParse(p ?? '');
      return d == null ? '' : '${l.t(_months[d.month - 1])} ${d.year}';
    }

    final month = (c?['currentMonth'] as Map?) ?? {};
    final invoices = _list(c?['invoices']);
    return _OfficePage(
      title: l.t('Комиссия платформы'),
      sub: c == null ? null : '${l.tn('К оплате: {sum}', {'sum': sum(c['toPay'])})} · ${l.tn('ставка {rate}%', {'rate': qty((c['rate'] as num?) ?? 0)})}',
      loading: loading,
      error: error,
      onRefresh: reload,
      children: c == null
          ? []
          : [
              _pad(
                Text(
                  l.t('Счёт выставляется 1-го числа за прошлый месяц по полученным заказам. Оплата — вне платформы, администратор отмечает её здесь.'),
                  style: const TextStyle(color: G.g500, fontSize: 14, height: 1.4),
                ),
              ),
              if (((c['overdue'] as num?) ?? 0) > 0) _pad(Note.error('${l.t('Просрочено')}: ${sum(c['overdue'])}')),
              _pad(
                VCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${period(month['period'] as String?)} · ${l.t('начислено, счёт придёт 1-го числа')}', style: const TextStyle(color: G.g500, fontSize: 13)),
                      const SizedBox(height: 4),
                      Text(
                        sum(month['amount']),
                        style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: V.violet),
                      ),
                      Text('${l.t('Оборот')} ${sum(month['turnover'])} · ${l.tn('заказов: {n}', {'n': '${month['orders'] ?? 0}'})}', style: const TextStyle(color: G.g500, fontSize: 13)),
                    ],
                  ),
                ),
              ),
              if (invoices.isEmpty)
                EmptyNote(LucideIcons.percent, l.t('Счетов пока нет'))
              else
                VList(
                  children: [
                    for (final i in invoices)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '№${i['number']} · ${sum(i['amount'])}',
                                    style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                                  ),
                                  Text(
                                    '${period(i['period'] as String?)} · ${l.tn('заказов: {n}', {'n': '${i['orders']}'})} · ${l.t('Оборот')} ${sum(i['turnover'])}',
                                    style: const TextStyle(color: G.g500, fontSize: 13),
                                  ),
                                  Text(
                                    '${l.t('Оплатить до')} ${date(i['dueDate'] as String?)}',
                                    style: TextStyle(color: i['isOverdue'] == true ? V.red : G.g500, fontSize: 13, fontWeight: i['isOverdue'] == true ? FontWeight.w600 : FontWeight.w400),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                i['isOverdue'] == true
                                    ? _badge('red', l.t('Просрочен'))
                                    : _badge(switch ('${i['status']}') {
                                        'PAID' => 'green',
                                        'ISSUED' => 'yellow',
                                        _ => 'gray',
                                      }, l.srv(i['statusText'])),
                                if (i['paidAt'] != null) Text(date(i['paidAt'] as String?), style: const TextStyle(color: G.g500, fontSize: 12)),
                              ],
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
            ],
    );
  }
}

// ───────────── Профиль компании ─────────────

class CompanyProfileScreen extends StatefulWidget {
  const CompanyProfileScreen({super.key});
  @override
  State<CompanyProfileScreen> createState() => _CompanyProfileScreenState();
}

class _CompanyProfileScreenState extends State<CompanyProfileScreen> with _Loader {
  J? _p;
  List<J> _territories = [];
  final _c = <String, TextEditingController>{
    for (final k in ['legalName', 'displayName', 'legalAddress', 'phone', 'extraPhones', 'email', 'website', 'contactPerson', 'description', 'officeAddress', 'minOrderTotal', 'orderCutoffHour'])
      k: TextEditingController(),
  };
  String? _office;
  LatLng? _point;
  bool _block = false;
  bool _skip = false;
  String? _busy;
  Map<String, String> _err = {};

  @override
  Future<void> fetch() async {
    final api = context.read<ApiClient>();
    final r = await Future.wait([api.get('/supplier/profile'), if (_territories.isEmpty) api.get('/territories')]);
    if (!mounted) return;
    setState(() {
      if (r.length > 1) _territories = _list(r[1]['territories']);
      _fill((r[0]['profile'] as Map).cast<String, dynamic>());
    });
  }

  void _fill(J p) {
    _p = p;
    for (final k in ['legalName', 'displayName', 'legalAddress', 'email', 'website', 'contactPerson', 'description', 'officeAddress']) {
      _c[k]!.text = '${p[k] ?? ''}';
    }
    _c['phone']!.text = p['phone'] == null ? '' : formatPhone('${p['phone']}');
    _c['extraPhones']!.text = ((p['extraPhones'] as List?) ?? []).map((x) => formatPhone('$x')).join(', ');
    final t = (p['terms'] as Map?) ?? {};
    _c['minOrderTotal']!.text = t['minOrderTotal'] == null ? '' : money(t['minOrderTotal'] as num);
    _c['orderCutoffHour']!.text = '${t['orderCutoffHour'] ?? ''}';
    _block = t['creditOverLimitBlock'] == true;
    _skip = t['skipAssembly'] == true;
    _office = p['officeTerritoryId'] as String?;
    _point = p['officeLat'] == null || p['officeLng'] == null ? null : LatLng((p['officeLat'] as num).toDouble(), (p['officeLng'] as num).toDouble());
  }

  J? _byId(String? id) => id == null ? null : _territories.where((t) => t['id'] == id).firstOrNull;
  List<J> _children(String? parent) {
    final pid = parent ?? _territories.where((t) => t['parentId'] == null).map((t) => t['id']).firstOrNull;
    return _territories.where((t) => t['parentId'] == pid).toList()..sort((a, b) => '${a['name']}'.compareTo('${b['name']}'));
  }

  List<String> _chain(String? id) {
    final out = <String>[];
    var t = _byId(id);
    while (t != null && t['parentId'] != null) {
      out.insert(0, '${t['id']}');
      t = _byId(t['parentId'] as String?);
    }
    return out;
  }

  Widget _officePicker(Lang l) {
    final chain = _chain(_office);
    final levels = <Widget>[];
    String? parent;
    for (var i = 0; i <= chain.length; i++) {
      final options = _children(parent);
      if (options.isEmpty) break;
      final value = i < chain.length ? chain[i] : null;
      levels.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: DropdownButtonFormField<String?>(
            key: ValueKey('office-$i-${parent ?? ''}'),
            initialValue: value,
            isExpanded: true,
            decoration: InputDecoration(labelText: i == 0 ? l.t('Регион офиса') : l.t('Город или район (необязательно)'), errorText: i == 0 ? _err['officeTerritoryId'] : null),
            items: [
              if (i > 0) DropdownMenuItem<String?>(value: null, child: Text(l.t('Весь {0}', [l.srv(_byId(parent)?['name'] ?? '')]))),
              for (final t in options) DropdownMenuItem<String?>(value: '${t['id']}', child: Text(l.srv(t['name']))),
            ],
            onChanged: (v) => setState(() => _office = v ?? parent),
          ),
        ),
      );
      if (value == null) break;
      parent = value;
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: levels);
  }

  Future<void> _put(String what, Map<String, dynamic> body) async {
    final api = context.read<ApiClient>();
    final l = context.read<Lang>();
    setState(() {
      _busy = what;
      _err = {};
    });
    try {
      final r = await api.put('/supplier/profile', body);
      if (!mounted) return;
      setState(() => _fill((r['profile'] as Map).cast<String, dynamic>()));
      toast(context, l.t(r['changed'] == false ? 'Изменений нет' : 'Сохранено'));
    } on ApiException catch (e) {
      if (mounted) {
        setState(
          () => _err = {
            for (final f in e.fields.entries)
              if (f.value.isNotEmpty) f.key: l.srv(f.value.first),
            if (e.fields.isEmpty) '': l.srv(e.message),
          },
        );
      }
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  void _saveProfile() {
    final l = context.read<Lang>();
    final phone = normalizePhone(_c['phone']!.text);
    final extra = _c['extraPhones']!.text.split(RegExp(r'[,;\n]')).map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
    final err = <String, String>{
      if (phone == null) 'phone': l.t('Телефон в формате +998 90 123-45-67'),
      if (extra.any((e) => normalizePhone(e) == null)) 'extraPhones': l.t('Телефон в формате +998 90 123-45-67'),
      if (_office == null) 'officeTerritoryId': l.t('Выберите регион и город офиса'),
      if (_point == null) 'officeLat': l.t('Отметьте офис на карте'),
    };
    if (err.isNotEmpty) return setState(() => _err = err);
    String? opt(String k) => _c[k]!.text.trim().isEmpty ? null : _c[k]!.text.trim();
    _put('profile', {
      'displayName': _c['displayName']!.text.trim(),
      'legalName': _c['legalName']!.text.trim(),
      'legalAddress': _c['legalAddress']!.text.trim(),
      'phone': phone,
      'extraPhones': [for (final e in extra) normalizePhone(e)],
      'email': _c['email']!.text.trim(),
      'website': opt('website'),
      'contactPerson': _c['contactPerson']!.text.trim(),
      'description': opt('description'),
      'officeTerritoryId': _office,
      'officeAddress': _c['officeAddress']!.text.trim(),
      'officeLat': _point!.latitude,
      'officeLng': _point!.longitude,
    });
  }

  void _saveTerms() {
    final l = context.read<Lang>();
    final min = _c['minOrderTotal']!.text.trim();
    final hour = _c['orderCutoffHour']!.text.trim();
    final minN = min.isEmpty ? null : _num(min);
    final hourN = hour.isEmpty ? null : int.tryParse(hour);
    final err = <String, String>{
      if (min.isNotEmpty && minN == null) 'minOrderTotal': l.t('Укажите сумму числом'),
      if (hour.isNotEmpty && (hourN == null || hourN < 1 || hourN > 23)) 'orderCutoffHour': l.t('Час от 1 до 23'),
    };
    if (err.isNotEmpty) return setState(() => _err = err);
    _put('terms', {'minOrderTotal': minN, 'orderCutoffHour': hourN, 'creditOverLimitBlock': _block, 'skipAssembly': _skip});
  }

  Future<void> _logo() async {
    final api = context.read<ApiClient>();
    final l = context.read<Lang>();
    final f = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1024, maxHeight: 1024, imageQuality: 85);
    if (f == null) return;
    setState(() => _busy = 'logo');
    try {
      final r = await api.sendFiles('PUT', '/supplier/profile/logo', files: [(name: f.name, bytes: await f.readAsBytes(), mime: f.mimeType)], fileField: 'logo');
      if (!mounted) return;
      setState(() => _fill((r['profile'] as Map).cast<String, dynamic>()));
      toast(context, l.t('Логотип обновлён'));
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Widget _field(String key, String label, {String? hint, int lines = 1, TextInputType? type, String? errKey}) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: TextField(
      controller: _c[key],
      minLines: lines,
      maxLines: lines == 1 ? 1 : lines + 2,
      keyboardType: type,
      decoration: InputDecoration(labelText: label, helperText: hint, helperMaxLines: 3, errorText: _err[errKey ?? key]),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final p = _p;
    final delivery = (p?['delivery'] as Map?) ?? {};
    return _OfficePage(
      title: l.t('Профиль компании'),
      sub: p == null ? null : '${l.t('ИНН')} ${p['inn']} · ${l.t('изменить ИНН может только администратор платформы')}',
      loading: loading,
      error: error,
      onRefresh: reload,
      children: p == null
          ? []
          : [
              if (_err[''] != null) _pad(Note.error(_err['']!)),
              _pad(
                VCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Photo(p['logo'] as String?, size: 72, radius: 14, fit: BoxFit.cover),
                          const SizedBox(width: 14),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _busy != null ? null : _logo,
                              icon: _busy == 'logo' ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(LucideIcons.imagePlus, size: 16),
                              label: Text(l.t('Сменить логотип')),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      _field('displayName', l.t('Название для магазинов')),
                      _field('legalName', l.t('Юридическое название')),
                      _field('legalAddress', l.t('Юридический адрес')),
                      _field('phone', l.t('Телефон компании'), type: TextInputType.phone),
                      _field('extraPhones', l.t('Дополнительные телефоны'), hint: l.t('Через запятую, до 5'), type: TextInputType.phone),
                      _field('email', 'Email', type: TextInputType.emailAddress),
                      _field('website', l.t('Сайт')),
                      _field('contactPerson', l.t('Контактное лицо')),
                      _field('description', l.t('Описание'), lines: 3),
                      const SizedBox(height: 4),
                      Text(
                        l.t('Главный офис'),
                        style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                      ),
                      const SizedBox(height: 10),
                      _officePicker(l),
                      _field('officeAddress', l.t('Адрес офиса')),
                      Text(l.t('Нажмите на карту, чтобы отметить офис'), style: TextStyle(color: _err['officeLat'] != null ? V.red : G.g500, fontSize: 13)),
                      const SizedBox(height: 8),
                      MapPicker(point: _point, onPick: (x) => setState(() => _point = x)),
                      const SizedBox(height: 16),
                      BusyButton(label: l.t('Сохранить'), busy: _busy == 'profile', onPressed: _saveProfile),
                    ],
                  ),
                ),
              ),
              _pad(
                VCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _cardTitle(l.t('Условия заказа'), l.t('Дни доставки задаются по районам на странице «Территория доставки».')),
                      _field('minOrderTotal', l.t('Минимальная сумма заказа, сум'), hint: l.t('Пусто — без минимума'), type: TextInputType.number),
                      _field(
                        'orderCutoffHour',
                        l.t('Приём заказов до, час'),
                        hint: l.t('Например 16: заказ до 16:00 — доставка завтра, позже — послезавтра. Пусто — можно на сегодня'),
                        type: TextInputType.number,
                      ),
                      CheckboxListTile(
                        value: _block,
                        contentPadding: EdgeInsets.zero,
                        controlAffinity: ListTileControlAffinity.leading,
                        onChanged: (v) => setState(() => _block = v == true),
                        title: Text(l.t('Не принимать заказы сверх кредитного лимита'), style: const TextStyle(fontSize: 15)),
                        subtitle: Text(l.t('Без галочки заказ оформляется, а вы видите пометку «выше лимита» и сумму, которую нужно получить'), style: const TextStyle(fontSize: 12)),
                      ),
                      CheckboxListTile(
                        value: _skip,
                        contentPadding: EdgeInsets.zero,
                        controlAffinity: ListTileControlAffinity.leading,
                        onChanged: (v) => setState(() => _skip = v == true),
                        title: Text(l.t('Пропускать сборку'), style: const TextStyle(fontSize: 15)),
                        subtitle: Text(l.t('В принятом заказе сразу доступна кнопка «Готов и назначить доставщика»'), style: const TextStyle(fontSize: 12)),
                      ),
                      const SizedBox(height: 8),
                      BusyButton(label: l.t('Сохранить'), busy: _busy == 'terms', onPressed: _saveTerms),
                    ],
                  ),
                ),
              ),
              if (delivery['memberId'] != null)
                _pad(
                  VCard(
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l.t('Развожу сам'),
                                style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                              ),
                              Text(l.tn('Доставщиков в команде: {n}', {'n': '${delivery['deliverers'] ?? 0}'}), style: const TextStyle(color: G.g500, fontSize: 13)),
                            ],
                          ),
                        ),
                        Switch(
                          value: delivery['selfDelivery'] == true,
                          onChanged: _busy != null
                              ? null
                              : (v) async {
                                  final api = context.read<ApiClient>();
                                  setState(() => _busy = 'delivers');
                                  try {
                                    await api.put('/supplier/team/${delivery['memberId']}', {'delivers': v});
                                    await fetch();
                                  } catch (e) {
                                    if (context.mounted) toast(context, errorText(context, e));
                                  } finally {
                                    if (mounted) setState(() => _busy = null);
                                  }
                                },
                        ),
                      ],
                    ),
                  ),
                ),
            ],
    );
  }
}

// ───────────── Территория доставки ─────────────

const _weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

class TerritoryScreen extends StatefulWidget {
  const TerritoryScreen({super.key});
  @override
  State<TerritoryScreen> createState() => _TerritoryScreenState();
}

class _TerritoryScreenState extends State<TerritoryScreen> with _Loader {
  J? _v;
  List<J> _all = [];
  final _days = <String, Set<int>>{};
  final _courier = <String, String?>{};
  String? _busy;
  String? _err;

  @override
  Future<void> fetch() async {
    final api = context.read<ApiClient>();
    final r = await Future.wait([api.get('/supplier/territory'), if (_all.isEmpty) api.get('/territories')]);
    if (!mounted) return;
    setState(() {
      if (r.length > 1) _all = _list(r[1]['territories']);
      _fill(r[0]);
    });
  }

  void _fill(J v) {
    _v = v;
    _days.clear();
    _courier.clear();
    for (final t in _list(v['territories'])) {
      _days['${t['territoryId']}'] = {for (final d in (t['weekdays'] as List?) ?? []) (d as num).toInt()};
      _courier['${t['territoryId']}'] = t['courierId'] as String?;
    }
  }

  Future<void> _put(String what, String path, Map<String, dynamic> body) async {
    final api = context.read<ApiClient>();
    final l = context.read<Lang>();
    setState(() {
      _busy = what;
      _err = null;
    });
    try {
      final r = await api.put(path, body);
      if (!mounted) return;
      setState(() => _fill(r));
      toast(context, l.t(r['changed'] == false ? 'Изменений нет' : 'Сохранено'));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = l.srv(e.fields.values.expand((v) => v).firstOrNull ?? e.message));
    } catch (e) {
      if (mounted) setState(() => _err = errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _edit() async {
    final current = {for (final t in _list(_v?['territories'])) '${t['territoryId']}'};
    final picked = await Navigator.of(context).push<Set<String>>(
      MaterialPageRoute(
        builder: (_) => DeliveryTerritoriesScreen(territories: _all, selected: current),
      ),
    );
    if (picked == null || !mounted) return;
    if (picked.isEmpty) return setState(() => _err = context.read<Lang>().t('Выберите хотя бы одну территорию доставки'));
    await _put('list', '/supplier/territory', {'territoryIds': picked.toList()});
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final v = _v;
    final rows = _list(v?['territories']);
    final couriers = _list(v?['couriers']);
    return _OfficePage(
      title: l.t('Территория доставки'),
      sub: v == null ? null : l.t('Магазинов на этой территории: {0}', ['${v['shopsCovered']}']),
      loading: loading,
      error: error,
      onRefresh: reload,
      children: v == null
          ? []
          : [
              if (_err != null) _pad(Note.error(_err!)),
              _pad(
                VCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _cardTitle(l.t('Территория доставки'), l.t('Магазины из отмеченных регионов, городов и районов увидят ваш каталог.')),
                      if (rows.isEmpty) Text(l.t('не задана'), style: const TextStyle(color: G.g500)),
                      for (final t in rows)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 3),
                          child: Text('• ${l.srv(t['label'])}', style: const TextStyle(fontSize: 15, color: G.g900)),
                        ),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                        onPressed: _busy != null || _all.isEmpty ? null : _edit,
                        icon: _busy == 'list' ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(LucideIcons.pencil, size: 16),
                        label: Text(l.t('Изменить территорию')),
                      ),
                    ],
                  ),
                ),
              ),
              if (rows.isNotEmpty)
                _pad(
                  VCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _cardTitle(
                          l.t('Дни доставки и доставщики'),
                          l.t('Отметьте дни, когда возите в каждый район. Ничего не отмечено — доставка каждый день. Закреплённый доставщик предлагается первым, когда заказ готов.'),
                        ),
                        for (final (i, t) in rows.indexed) ...[
                          if (i > 0) const Divider(height: 20, color: G.g100),
                          Text(
                            l.srv(t['label']),
                            style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (var d = 1; d <= 7; d++)
                                FilterChip(
                                  label: Text(l.t(_weekdays[d - 1])),
                                  selected: _days['${t['territoryId']}']?.contains(d) ?? false,
                                  showCheckmark: false,
                                  selectedColor: V.violetSoft,
                                  backgroundColor: Colors.white,
                                  side: BorderSide(color: (_days['${t['territoryId']}']?.contains(d) ?? false) ? V.violet : G.g200),
                                  visualDensity: VisualDensity.compact,
                                  onSelected: (on) => setState(() {
                                    final s = _days.putIfAbsent('${t['territoryId']}', () => {});
                                    on ? s.add(d) : s.remove(d);
                                  }),
                                ),
                            ],
                          ),
                          if (couriers.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            DropdownButtonFormField<String?>(
                              initialValue: _courier['${t['territoryId']}'],
                              isExpanded: true,
                              decoration: InputDecoration(labelText: l.t('Доставщик')),
                              items: [
                                DropdownMenuItem<String?>(value: null, child: Text(l.t('Доставщик не закреплён'))),
                                for (final c in couriers) DropdownMenuItem<String?>(value: '${c['id']}', child: Text('${c['name']}')),
                              ],
                              onChanged: (x) => setState(() => _courier['${t['territoryId']}'] = x),
                            ),
                          ],
                        ],
                        const SizedBox(height: 14),
                        BusyButton(
                          label: l.t('Сохранить'),
                          busy: _busy == 'terms',
                          onPressed: () => _put('terms', '/supplier/territory/terms', {
                            'territories': [
                              for (final t in rows) {'territoryId': t['territoryId'], 'weekdays': (_days['${t['territoryId']}']?.toList() ?? [])..sort(), 'courierId': _courier['${t['territoryId']}']},
                            ],
                          }),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
    );
  }
}

// ───────────── Карта ─────────────

class SupplierMapScreen extends StatefulWidget {
  const SupplierMapScreen({super.key});
  @override
  State<SupplierMapScreen> createState() => _SupplierMapScreenState();
}

class _SupplierMapScreenState extends State<SupplierMapScreen> with _Loader {
  J? _m;
  J? _picked;

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/map');
    if (mounted) setState(() => _m = r);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final m = _m;
    const office = Color(0xFF1F5AD6), shop = Color(0xFF16A34A), debt = Color(0xFFDC2626), trip = Color(0xFFF59E0B);
    final markers = <Marker>[];
    final points = <LatLng>[];
    Marker dot(LatLng p, Color c, double size, J info) {
      points.add(p);
      return Marker(
        point: p,
        width: size * 2 + 8,
        height: size * 2 + 8,
        child: GestureDetector(
          onTap: () => setState(() => _picked = info),
          child: Center(
            child: Container(
              width: size * 2,
              height: size * 2,
              decoration: BoxDecoration(
                color: c,
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white, width: 2),
                boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 3)],
              ),
            ),
          ),
        ),
      );
    }

    if (m != null) {
      final o = m['office'] as Map?;
      if (o != null) markers.add(dot(LatLng((o['lat'] as num).toDouble(), (o['lng'] as num).toDouble()), office, 11, {'title': l.t('Главный офис'), 'note': o['address']}));
      for (final s in _list(m['shops'])) {
        if (s['lat'] == null || s['lng'] == null) continue;
        final b = (s['balance'] as num?) ?? 0;
        markers.add(
          dot(LatLng((s['lat'] as num).toDouble(), (s['lng'] as num).toDouble()), b > 0 ? debt : shop, 8, {
            'title': s['name'],
            'note': b > 0 ? '${l.t('Долг')} ${money(b)} ${l.t('сум')}' : s['address'],
            'shopId': s['id'],
          }),
        );
      }
      for (final d in _list(m['deliveries'])) {
        if (d['lat'] == null || d['lng'] == null) continue;
        final c = d['courier'] as Map?;
        markers.add(
          dot(LatLng((d['lat'] as num).toDouble(), (d['lng'] as num).toDouble()), trip, 6, {
            'title': l.t('Доставка №{0}', ['${d['number']}']),
            'note': '${d['shopName']}${c == null ? '' : ', ${c['name']}'}',
            'orderId': d['id'],
          }),
        );
      }
    }
    final terr = _list(m?['territories']).map((t) => l.srv(t['label'])).join('; ');
    final p = _picked;
    return _OfficePage(
      title: l.t('Карта'),
      loading: loading,
      error: error,
      onRefresh: reload,
      children: m == null
          ? []
          : [
              _pad(
                ClipRRect(
                  borderRadius: BorderRadius.circular(20),
                  child: SizedBox(
                    height: 420,
                    child: FlutterMap(
                      options: MapOptions(
                        initialCameraFit: points.length > 1 ? CameraFit.coordinates(coordinates: points, padding: const EdgeInsets.all(36), maxZoom: 15) : null,
                        initialCenter: points.isEmpty ? const LatLng(41.3111, 69.2797) : points.first,
                        initialZoom: 12,
                        interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
                        onTap: (_, _) => setState(() => _picked = null),
                      ),
                      children: [
                        TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'uz.b2borders.app'),
                        MarkerLayer(markers: markers),
                        const Align(
                          alignment: Alignment.bottomRight,
                          child: ColoredBox(
                            color: Color(0xCCFFFFFF),
                            child: Padding(
                              padding: EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              child: Text('© OpenStreetMap', style: TextStyle(fontSize: 11)),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (p != null)
                _pad(
                  VCard(
                    onTap: p['shopId'] != null
                        ? () => _open(context, SupplierShopScreen(id: '${p['shopId']}'))
                        : p['orderId'] != null
                        ? () => _open(context, SupplierOrderScreen(id: '${p['orderId']}'))
                        : null,
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${p['title']}',
                                style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                              ),
                              if (p['note'] != null) Text('${p['note']}', style: const TextStyle(color: G.g500, fontSize: 13)),
                            ],
                          ),
                        ),
                        if (p['shopId'] != null || p['orderId'] != null) const Icon(LucideIcons.chevronRight, color: G.g400),
                      ],
                    ),
                  ),
                ),
              _pad(
                Wrap(
                  spacing: 14,
                  runSpacing: 6,
                  children: [
                    for (final (c, t) in [(office, 'Офис'), (shop, 'Магазины'), (debt, 'Магазины с долгом'), (trip, 'Текущие доставки')])
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 12,
                            height: 12,
                            decoration: BoxDecoration(color: c, shape: BoxShape.circle),
                          ),
                          const SizedBox(width: 6),
                          Text(l.t(t), style: const TextStyle(fontSize: 13, color: G.g700)),
                        ],
                      ),
                  ],
                ),
              ),
              _pad(
                VCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _cardTitle(l.t('Территория доставки')),
                      Text(terr.isEmpty ? l.t('не задана') : terr, style: const TextStyle(color: G.g700, fontSize: 14, height: 1.4)),
                    ],
                  ),
                ),
              ),
            ],
    );
  }
}

// ───────────── Журнал действий ─────────────

class AuditScreen extends StatefulWidget {
  const AuditScreen({super.key});
  @override
  State<AuditScreen> createState() => _AuditScreenState();
}

class _AuditScreenState extends State<AuditScreen> with _Loader {
  List<J> _rows = [];
  List<J> _sections = [];
  String? _entity;
  int _page = 1;
  int _pages = 1;
  bool _more = false;
  final _q = TextEditingController();

  Future<J> _get(int page) => context.read<ApiClient>().get('/supplier/audit', query: {'entity': _entity, 'q': _q.text.trim().isEmpty ? null : _q.text.trim(), 'page': '$page', 'limit': '50'});

  @override
  Future<void> fetch() async {
    final r = await _get(1);
    if (!mounted) return;
    setState(() {
      _rows = _list(r['entries']);
      _sections = _list(r['sections']);
      _page = 1;
      _pages = (r['pages'] as num?)?.toInt() ?? 1;
    });
  }

  Future<void> _next() async {
    setState(() => _more = true);
    try {
      final r = await _get(_page + 1);
      if (!mounted) return;
      setState(() {
        _rows = [..._rows, ..._list(r['entries'])];
        _page++;
        _pages = (r['pages'] as num?)?.toInt() ?? _pages;
      });
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _more = false);
    }
  }

  String _show(Object? v) => v == null ? 'null' : (v is String ? '"$v"' : '$v');

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return _OfficePage(
      title: l.t('Журнал действий'),
      sub: l.t('Кто и что менял в вашей компании'),
      loading: loading,
      error: error,
      onRefresh: reload,
      children: [
        VSearch(controller: _q, hint: l.t('ID объекта или действие'), icon: true, onChanged: (_) => reload()),
        _StatusChips(
          items: [(null, l.t('Все разделы'), 0), for (final s in _sections) ('${s['value']}', l.srv(s['label']), 0)],
          value: _entity,
          onChanged: (v) {
            setState(() => _entity = v);
            reload();
          },
        ),
        const SizedBox(height: 12),
        if (_rows.isEmpty)
          EmptyNote(LucideIcons.receiptText, l.t('Записей нет'))
        else
          VList(
            children: [
              for (final r in _rows)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${l.srv(r['entityText'])} · ${r['action']}',
                              style: const TextStyle(fontWeight: FontWeight.w600, color: G.g900),
                            ),
                          ),
                          Text(dateTime(r['createdAt'] as String?), style: const TextStyle(color: G.g500, fontSize: 12)),
                        ],
                      ),
                      const SizedBox(height: 2),
                      Text(r['actorName'] == null ? l.t('Система') : '${r['actorName']}', style: const TextStyle(color: G.g700, fontSize: 13)),
                      if (r['onBehalfOfName'] != null) Text(l.tn('от имени {name}', {'name': '${r['onBehalfOfName']}'}), style: const TextStyle(color: V.amber, fontSize: 12)),
                      if (r['comment'] != null) Text(l.srv(r['comment']), style: const TextStyle(color: G.g500, fontSize: 13)),
                      for (final c in _list(r['changes']))
                        Text(
                          '${c['field']}: ${_show(c['old'])} → ${_show(c['new'])}',
                          style: const TextStyle(color: G.g600, fontSize: 12, fontFamily: 'monospace'),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        if (_page < _pages)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
              onPressed: _more ? null : _next,
              child: _more ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : Text(l.t('Показать ещё')),
            ),
          ),
      ],
    );
  }
}
