import 'dart:async';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../i18n.dart';
import '../ui/common.dart';
import '../ui/files.dart';
import '../ui/format.dart';
import '../ui/register_screen.dart' show MapPicker, DeliveryTerritoriesScreen;
import '../ui/widgets.dart' show Photo;
import 'order_screen.dart';
import 'shop_screen.dart';
import 'supplier_data.dart';
import 'ui.dart';

part 'office_more.dart';
part 'office_more2.dart';

/// Разделы «Ещё» поставщика, которые работают только со связью: бонусы, отчёты, сотрудники.
/// Каждый экран грузит свои данные с сервера и показывает понятную ошибку, если связи нет.

List<J> _list(Object? v) => ((v as List?) ?? const []).cast<Map>().map((m) => m.cast<String, dynamic>()).toList();
num? _num(String s) => num.tryParse(s.replaceAll(RegExp(r'\s'), '').replaceAll(',', '.'));

/// Каркас экрана: шапка, заголовок с кнопкой назад, загрузка, ошибка и «потяните, чтобы обновить».
class _OfficePage extends StatelessWidget {
  const _OfficePage({required this.title, this.sub, required this.loading, required this.error, required this.onRefresh, required this.children, this.trailing, this.bottom});
  final String title;
  final String? sub;
  final bool loading;
  final String? error;
  final Future<void> Function() onRefresh;
  final List<Widget> children;
  final Widget? trailing;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return SupplierPage(
      bottom: bottom,
      child: Column(children: [
        const SupplierHeader(),
        Expanded(
          child: RefreshIndicator(
            color: V.violet,
            onRefresh: onRefresh,
            child: ListView(padding: const EdgeInsets.only(bottom: 28), children: [
              VBackTitle(title, sub: sub, trailing: trailing),
              if (loading) const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator(color: V.violet))),
              if (!loading && error != null)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: VCard(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(error!, style: const TextStyle(color: G.g700, height: 1.4)),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(onPressed: onRefresh, icon: const Icon(LucideIcons.refreshCw, size: 16), label: Text(l.t('Повторить'))),
                    ]),
                  ),
                ),
              if (!loading && error == null) ...children,
            ]),
          ),
        ),
      ]),
    );
  }
}

Widget _label(String t) => Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 8),
      child: Text(t, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: G.g900)),
    );

Widget _pill(String text, Color fg, Color bg) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
      child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: fg)),
    );

/// Диалог в фиолетовой теме поставщика (иначе он берёт общую тему приложения).
Future<T?> _dialog<T>({required BuildContext context, required WidgetBuilder builder}) =>
    showDialog<T>(context: context, builder: (c) => Theme(data: supplierTheme(), child: Builder(builder: builder)));

mixin _Loader<T extends StatefulWidget> on State<T> {
  bool loading = true;
  String? error;
  Future<void> fetch();

  Future<void> reload() async {
    try {
      await fetch();
      if (mounted) setState(() => error = null);
    } catch (e) {
      if (mounted) setState(() => error = e is NetworkException ? context.read<Lang>().t('Нет связи. Этот раздел открывается только с интернетом.') : errorText(context, e));
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => reload());
  }
}

// ───────────── Бонусы ─────────────

class BonusesScreen extends StatefulWidget {
  const BonusesScreen({super.key});
  @override
  State<BonusesScreen> createState() => _BonusesScreenState();
}

class _BonusesScreenState extends State<BonusesScreen> with _Loader {
  List<J> _promos = [];
  final _busy = <String>{};

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/promotions');
    if (mounted) setState(() => _promos = _list(r['promotions']));
  }

  Future<void> _toggle(J p) async {
    final api = context.read<ApiClient>();
    setState(() => _busy.add('${p['id']}'));
    try {
      final r = await api.put('/supplier/promotions/${p['id']}', {'isActive': p['isActive'] != true});
      if (mounted) setState(() => _promos = _list(r['promotions']));
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy.remove('${p['id']}'));
    }
  }

  Future<void> _create() async {
    final r = await Navigator.of(context).push<List<J>>(MaterialPageRoute(builder: (_) => const _NewBonusScreen()));
    if (r != null && mounted) {
      setState(() => _promos = r);
      toast(context, context.read<Lang>().t('Акция создана'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    return _OfficePage(
      title: l.t('Бонусы'),
      sub: l.t('Подарок добавляется в заказ автоматически, бесплатно для магазина и только из доступного остатка'),
      loading: loading,
      error: error,
      onRefresh: reload,
      bottom: loading || error != null
          ? null
          : Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 12), child: FilledButton.icon(onPressed: _create, icon: const Icon(LucideIcons.plus, size: 20), label: Text(l.t('Новая акция')))),
      children: [
        if (_promos.isEmpty) EmptyNote(LucideIcons.gift, l.t('Акций пока нет')),
        for (final p in _promos)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: VCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text('${p['name']}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: G.g900))),
                  const SizedBox(width: 8),
                  p['running'] == true
                      ? _pill(l.t('Действует'), V.green, V.greenSoft)
                      : _pill(p['isActive'] == true ? l.t('Не в сроке') : l.t('Выключена'), G.g600, G.g100),
                ]),
                const SizedBox(height: 6),
                Text(
                  l.t(p['repeatable'] == true ? 'За каждые {0} {1} «{2}» — {3} {4} «{5}» в подарок' : 'При покупке от {0} {1} «{2}» — {3} {4} «{5}» в подарок',
                      [qty(p['triggerQty'] as num), p['triggerUnitLabel'], p['triggerName'], qty(p['giftQty'] as num), p['giftUnitLabel'], p['giftName']]),
                  style: const TextStyle(color: G.g700, fontSize: 14, height: 1.4),
                ),
                const SizedBox(height: 4),
                Text('${date(p['startsAt'] as String?)} — ${date(p['endsAt'] as String?)}', style: const TextStyle(color: G.g500, fontSize: 13)),
                const SizedBox(height: 10),
                SizedBox(
                  height: 40,
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40), foregroundColor: p['isActive'] == true ? V.red : V.violet),
                    onPressed: _busy.contains('${p['id']}') ? null : () => _toggle(p),
                    child: Text(p['isActive'] == true ? l.t('Выключить') : l.t('Включить')),
                  ),
                ),
              ]),
            ),
          ),
      ],
    );
  }
}

/// Новая акция «купи N — получи подарок»: товар, количество, подарок, сроки.
class _NewBonusScreen extends StatefulWidget {
  const _NewBonusScreen();
  @override
  State<_NewBonusScreen> createState() => _NewBonusScreenState();
}

class _NewBonusScreenState extends State<_NewBonusScreen> {
  final _name = TextEditingController();
  final _tq = TextEditingController(text: '10');
  final _gq = TextEditingController(text: '1');
  String? _trigger, _gift;
  bool _repeatable = true;
  late DateTime _from = DateUtils.dateOnly(DateTime.now());
  late DateTime _to = _from.add(const Duration(days: 30));
  final _key = const Uuid().v4();
  bool _busy = false;
  Map<String, String> _err = {};

  String _day(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  Future<void> _save() async {
    final l = context.read<Lang>();
    final tq = _num(_tq.text), gq = _num(_gq.text);
    final err = <String, String>{
      if (_name.text.trim().isEmpty) 'name': l.t('Введите название акции'),
      if (_trigger == null) 'triggerUnitId': l.t('Выберите основной товар'),
      if (tq == null || tq <= 0) 'triggerQty': l.t('Укажите количество'),
      if (_gift == null) 'giftUnitId': l.t('Выберите подарок'),
      if (gq == null || gq <= 0) 'giftQty': l.t('Укажите количество'),
      if (_to.isBefore(_from)) 'endsAt': l.t('Окончание раньше начала'),
    };
    setState(() => _err = err);
    if (err.isNotEmpty) return;
    setState(() => _busy = true);
    try {
      final r = await context.read<ApiClient>().post(
        '/supplier/promotions',
        {'name': _name.text.trim(), 'triggerUnitId': _trigger, 'triggerQty': tq, 'giftUnitId': _gift, 'giftQty': gq, 'repeatable': _repeatable, 'startsAt': _day(_from), 'endsAt': _day(_to)},
        _key,
      );
      if (mounted) Navigator.of(context).pop(_list(r['promotions']));
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = {for (final f in e.fields.entries) if (f.value.isNotEmpty) f.key: l.srv(f.value.first), if (e.fields.isEmpty) '': e.message});
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pick(bool from) async {
    final d = await showDatePicker(context: context, initialDate: from ? _from : _to, firstDate: DateTime(2024), lastDate: DateTime(2035));
    if (d != null) setState(() => from ? _from = d : _to = d);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final data = context.watch<SupplierData>();
    final units = [
      for (final p in data.productList)
        if (p['archived'] != true)
          for (final u in _list(p['units'])) (id: '${u['id']}', label: '${p['name']} — ${u['label']}'),
    ];
    Widget unitField(String key, String label, String? value, ValueChanged<String?> set) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: DropdownButtonFormField<String>(
            initialValue: value,
            isExpanded: true,
            decoration: InputDecoration(labelText: label, errorText: _err[key]),
            items: [for (final u in units) DropdownMenuItem(value: u.id, child: Text(u.label, maxLines: 1, overflow: TextOverflow.ellipsis))],
            onChanged: set,
          ),
        );
    Widget qtyField(String key, String label, TextEditingController c) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(
            controller: c,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.,]'))],
            decoration: InputDecoration(labelText: label, errorText: _err[key]),
          ),
        );
    Widget dateBox(String label, DateTime d, bool from) => Expanded(
          child: InkWell(
            onTap: () => _pick(from),
            borderRadius: BorderRadius.circular(14),
            child: InputDecorator(
              decoration: InputDecoration(labelText: label, errorText: from ? null : _err['endsAt'], suffixIcon: const Icon(LucideIcons.calendar, size: 18)),
              child: Text(date(d.toIso8601String())),
            ),
          ),
        );
    return SupplierPage(
      bottom: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: FilledButton(onPressed: _busy ? null : _save, child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white)) : Text(l.t('Создать акцию'))),
      ),
      child: Column(children: [
        const SupplierHeader(),
        Expanded(
          child: ListView(padding: const EdgeInsets.only(bottom: 28), children: [
            VBackTitle(l.t('Новая акция')),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: VCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: TextField(controller: _name, decoration: InputDecoration(labelText: l.t('Название'), hintText: l.t('Например: 10 коробок + 1 в подарок'), errorText: _err['name'])),
                  ),
                  unitField('triggerUnitId', l.t('Что покупают'), _trigger, (v) => setState(() => _trigger = v)),
                  qtyField('triggerQty', l.t('Сколько купить'), _tq),
                  unitField('giftUnitId', l.t('Что дарим'), _gift, (v) => setState(() => _gift = v)),
                  qtyField('giftQty', l.t('Сколько в подарок'), _gq),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    activeThumbColor: V.violet,
                    value: _repeatable,
                    onChanged: (v) => setState(() => _repeatable = v),
                    title: Text(l.t('За каждые N штук'), style: const TextStyle(fontSize: 15)),
                    subtitle: Text(_repeatable ? l.t('Купили 20 — получат 2 подарка') : l.t('Подарок один раз на заказ'), style: const TextStyle(fontSize: 13, color: G.g500)),
                  ),
                  const SizedBox(height: 8),
                  Row(children: [dateBox(l.t('С'), _from, true), const SizedBox(width: 10), dateBox(l.t('По'), _to, false)]),
                  if (_err[''] != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_err['']!, style: const TextStyle(color: V.red))),
                ]),
              ),
            ),
          ]),
        ),
      ]),
    );
  }
}

// ───────────── Отчёты ─────────────

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});
  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> with _Loader {
  String _period = 'month';
  J? _r;

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/reports', query: {'period': _period});
    if (mounted) setState(() => _r = r);
  }

  void _set(String p) {
    setState(() {
      _period = p;
      loading = true;
    });
    reload();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final r = _r;
    final sales = (r?['sales'] as Map?)?.cast<String, dynamic>() ?? {};
    final fin = (r?['finance'] as Map?)?.cast<String, dynamic>() ?? {};
    final prod = (r?['products'] as Map?)?.cast<String, dynamic>() ?? {};
    final log = (r?['logistics'] as Map?)?.cast<String, dynamic>() ?? {};
    final rep = (r?['replacements'] as Map?)?.cast<String, dynamic>() ?? {};
    num n(Object? v) => (v as num?) ?? 0;
    String sum(Object? v) => '${money(n(v))} ${l.t('сум')}';
    final orders = n(sales['orders']);
    String? range;
    if (r?['from'] != null && r?['to'] != null) {
      final to = DateTime.parse('${r!['to']}').subtract(const Duration(milliseconds: 1));
      range = '${date('${r['from']}')} — ${date(to.toIso8601String())}';
    }

    Widget tiles(List<(String, String, Color?)> items) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.9,
            children: [
              for (final (label, value, color) in items)
                VCard(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
                    FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: color ?? G.g900))),
                    const SizedBox(height: 2),
                    Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: G.g500, height: 1.25)),
                  ]),
                ),
            ],
          ),
        );

    Widget group(String title, List<J> rows, {bool showMoney = true, bool showQty = true, String? count, String Function(String)? key}) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
          child: VCard(
            padding: EdgeInsets.zero,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 6), child: Text(title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14))),
              if (rows.isEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), child: Text(l.t('Нет данных'), style: const TextStyle(color: G.g500, fontSize: 14))),
              for (final (i, g) in rows.take(10).indexed) ...[
                if (i > 0) const Divider(height: 1, color: G.g100),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                  child: Row(children: [
                    Expanded(child: Text(key != null ? key('${g['key']}') : l.srv(g['key']), style: const TextStyle(fontSize: 14, color: G.g900))),
                    if (count != null) Padding(padding: const EdgeInsets.only(left: 8), child: Text('${g['count']} ${l.t(count)}', style: const TextStyle(fontSize: 13, color: G.g500))),
                    if (showQty) Padding(padding: const EdgeInsets.only(left: 8), child: Text(qty(n(g['qty'])), style: const TextStyle(fontSize: 13, color: G.g500))),
                    if (showMoney) Padding(padding: const EdgeInsets.only(left: 10), child: Text(sum(g['amount']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600))),
                  ]),
                ),
              ],
              const SizedBox(height: 4),
            ]),
          ),
        );

    const statusRu = {'NEW': 'На рассмотрении', 'APPROVED': 'Согласована', 'REJECTED': 'Отклонена', 'ASSIGNED': 'Передана доставщику', 'DONE': 'Выполнена', 'CREDITED': 'Зачтена в баланс', 'CANCELLED': 'Отменена'};
    return _OfficePage(
      title: l.t('Отчёты'),
      sub: range,
      loading: loading,
      error: error,
      onRefresh: reload,
      trailing: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(children: [
          for (final (p, label) in [('day', 'День'), ('week', 'Неделя'), ('month', 'Месяц'), ('quarter', 'Квартал'), ('year', 'Год')])
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ChoiceChip(
                label: Text(l.t(label)),
                selected: _period == p,
                showCheckmark: false,
                selectedColor: V.violet,
                backgroundColor: Colors.white,
                side: BorderSide(color: _period == p ? V.violet : G.g200),
                labelStyle: TextStyle(color: _period == p ? Colors.white : G.g700, fontWeight: FontWeight.w500),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
                onSelected: (_) => _set(p),
              ),
            ),
        ]),
      ),
      children: r == null
          ? []
          : [
              _label(l.t('Продажи')),
              tiles([
                (l.t('Оборот'), sum(sales['turnover']), V.violet),
                (l.t('Получено заказов'), '${n(sales['orders'])}', null),
                (l.t('Оформлено заказов'), '${n(sales['placed'])}', null),
                (l.t('Средний заказ'), sum(orders > 0 ? n(sales['turnover']) / orders : 0), null),
              ]),
              const SizedBox(height: 10),
              group(l.t('Самые продаваемые'), _list(prod['top'])),
              group(l.t('Продажи по магазинам'), _list(sales['byShop']), showQty: false, count: 'зак.'),
              group(l.t('Продажи по категориям'), _list(sales['byCategory'])),
              _label(l.t('Деньги')),
              tiles([
                (l.t('Оплачено'), sum(fin['paid']), V.green),
                (l.t('Погашено'), sum(fin['repaid']), null),
                (l.t('Образовалось долга'), sum(fin['debtFormed']), V.amber),
                (l.t('Текущий долг магазинов'), sum(fin['currentDebt']), n(fin['currentDebt']) > 0 ? V.red : null),
                (l.t('Корректировки'), sum(fin['corrections']), null),
                (l.t('Расчётная комиссия платформы'), sum(fin['commission']), null),
              ]),
              const SizedBox(height: 10),
              group(l.t('Должники'), [for (final d in _list(fin['debtors'])) {'key': d['shop'], 'amount': d['balance']}], showQty: false),
              _label(l.t('Доставка')),
              tiles([
                (l.t('Доставки'), '${n(log['deliveries'])}', null),
                (l.t('Завершены полностью'), '${n(log['completed'])}', V.green),
                (l.t('Частично приняты'), '${n(log['partial'])}', V.amber),
                (l.t('Не доставлены'), '${n(log['notDelivered'])}', n(log['notDelivered']) > 0 ? V.red : null),
              ]),
              const SizedBox(height: 10),
              if (_list(log['couriers']).isNotEmpty)
                VList(children: [
                  for (final c in _list(log['couriers']))
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text('${c['name']}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
                          Text(sum(c['collected']), style: const TextStyle(fontWeight: FontWeight.w600)),
                        ]),
                        Text(l.t('доставлено {0} · частично {1} · не доставлено {2}', [n(c['delivered']), n(c['partial']), n(c['notDelivered'])]), style: const TextStyle(color: G.g500, fontSize: 13)),
                      ]),
                    ),
                ]),
              _label('${l.t('Замены')} · ${n(rep['count'])}'),
              group(l.t('По причинам'), _list(rep['byReason']), showMoney: false, count: 'заяв.'),
              group(l.t('По статусам'), _list(rep['byStatus']), showMoney: false, count: 'заяв.', key: (k) => l.t(statusRu[k] ?? k)),
              group(l.t('Наименее продаваемые'), _list(prod['least'])),
            ],
    );
  }
}

// ───────────── Сотрудники ─────────────

class TeamScreen extends StatefulWidget {
  const TeamScreen({super.key});
  @override
  State<TeamScreen> createState() => _TeamScreenState();
}

class _TeamScreenState extends State<TeamScreen> with _Loader {
  List<J> _team = [];
  final _busy = <String>{};

  @override
  Future<void> fetch() async {
    final r = await context.read<ApiClient>().get('/supplier/team');
    if (mounted) setState(() => _team = _list(r['team']));
  }

  Future<void> _put(J m, Map<String, Object> body) async {
    final api = context.read<ApiClient>();
    setState(() => _busy.add('${m['id']}'));
    try {
      final r = await api.put('/supplier/team/${m['id']}', body);
      if (mounted) setState(() => _team = _list(r['team']));
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy.remove('${m['id']}'));
    }
  }

  Future<void> _toggle(J m) async {
    final l = context.read<Lang>();
    if (m['isActive'] == true) {
      final ok = await _dialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(l.t('Отключить {0}?', [m['name']])),
          content: Text(l.t('Сотрудник сразу потеряет доступ, его доставки освободятся.')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: Text(l.t('Отмена'))),
            TextButton(onPressed: () => Navigator.pop(c, true), style: TextButton.styleFrom(foregroundColor: V.red), child: Text(l.t('Отключить'))),
          ],
        ),
      );
      if (ok != true) return;
    }
    await _put(m, {'isActive': m['isActive'] != true});
  }

  Future<void> _reset(J m) async {
    final l = context.read<Lang>();
    final ok = await _dialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(l.t('Новый пароль для {0}?', [m['name']])),
        content: Text(l.t('Старый пароль перестанет работать, сотрудник выйдет со всех устройств.')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: Text(l.t('Отмена'))),
          TextButton(onPressed: () => Navigator.pop(c, true), child: Text(l.t('Выдать пароль'))),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    final api = context.read<ApiClient>();
    setState(() => _busy.add('${m['id']}'));
    try {
      final r = await api.post('/supplier/team/${m['id']}/reset-password');
      if (mounted) await _showPassword('${m['name']}', '${m['phone']}', '${r['tempPassword']}');
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy.remove('${m['id']}'));
    }
  }

  Future<void> _showPassword(String name, String phone, String password) => _dialog<void>(
        context: context,
        builder: (c) {
          final l = c.read<Lang>();
          return AlertDialog(
            title: Text(l.t('Временный пароль')),
            content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('$name · ${formatPhone(phone)}', style: const TextStyle(color: G.g600)),
              const SizedBox(height: 12),
              SelectableText(password, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: 1.5)),
              const SizedBox(height: 10),
              Text(l.t('Передайте пароль сотруднику. Он показывается один раз, при первом входе сотрудник задаст свой.'), style: const TextStyle(color: G.g500, fontSize: 13, height: 1.4)),
            ]),
            actions: [
              TextButton(
                onPressed: () {
                  Clipboard.setData(ClipboardData(text: password));
                  toast(context, l.t('Скопировано'));
                },
                child: Text(l.t('Скопировать')),
              ),
              TextButton(onPressed: () => Navigator.pop(c), child: Text(l.t('Готово'))),
            ],
          );
        },
      );

  Future<void> _add() async {
    final r = await showModalBottomSheet<J>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (_) => Theme(data: supplierTheme(), child: _AddMemberSheet(canAddAdmin: _team.any((m) => m['me'] == true && m['role'] == 'OWNER'))),
    );
    if (r == null || !mounted) return;
    setState(() => _team = _list(r['team']));
    await _showPassword('${r['name']}', '${r['phone']}', '${r['tempPassword']}');
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    const roleRu = {'OWNER': 'Владелец', 'ADMIN': 'Администратор', 'COURIER': 'Доставщик'};
    final me = _team.where((m) => m['me'] == true).firstOrNull;
    final canAdd = me != null && me['role'] != 'COURIER';
    return _OfficePage(
      title: l.t('Сотрудники и доставщики'),
      loading: loading,
      error: error,
      onRefresh: reload,
      bottom: loading || error != null || !canAdd
          ? null
          : Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 12), child: FilledButton.icon(onPressed: _add, icon: const Icon(LucideIcons.userPlus, size: 20), label: Text(l.t('Добавить сотрудника')))),
      children: [
        for (final m in _team)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
            child: Opacity(
              opacity: m['isActive'] == true ? 1 : 0.6,
              child: VCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    VInitials(shopInitials('${m['name']}')),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${m['name']}${m['me'] == true ? ' (${l.t('вы')})' : ''}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15, color: G.g900)),
                        Text(formatPhone('${m['phone']}'), style: const TextStyle(color: G.g500, fontSize: 13)),
                      ]),
                    ),
                  ]),
                  const SizedBox(height: 8),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    m['role'] == 'COURIER' ? _pill(l.t('Доставщик'), V.blue, V.blueSoft) : _pill(l.t(roleRu['${m['role']}'] ?? '${m['role']}'), G.g700, G.g100),
                    if (m['delivers'] == true && m['role'] != 'COURIER') _pill(l.t('Развозит сам'), V.blue, V.blueSoft),
                    if (m['isActive'] != true) _pill(l.t('Отключён'), V.red, V.redSoft),
                  ]),
                  if (m['isActive'] == true && (m['can'] as Map?)?['setDelivers'] == true && m['role'] != 'COURIER')
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      activeThumbColor: V.violet,
                      value: m['delivers'] == true,
                      onChanged: _busy.contains('${m['id']}') ? null : (v) => _put(m, {'delivers': v}),
                      title: Text(l.t('Сам развожу заказы'), style: const TextStyle(fontSize: 14)),
                    ),
                  if ((m['can'] as Map?)?['manage'] == true) ...[
                    const SizedBox(height: 8),
                    Row(children: [
                      Expanded(
                        child: SizedBox(
                          height: 40,
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 8)),
                            onPressed: _busy.contains('${m['id']}') || m['isActive'] != true ? null : () => _reset(m),
                            child: FittedBox(child: Text(l.t('Новый пароль'))),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: SizedBox(
                          height: 40,
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40), padding: const EdgeInsets.symmetric(horizontal: 8), foregroundColor: m['isActive'] == true ? V.red : V.violet),
                            onPressed: _busy.contains('${m['id']}') ? null : () => _toggle(m),
                            child: FittedBox(child: Text(m['isActive'] == true ? l.t('Отключить') : l.t('Включить'))),
                          ),
                        ),
                      ),
                    ]),
                  ],
                ]),
              ),
            ),
          ),
      ],
    );
  }
}

class _AddMemberSheet extends StatefulWidget {
  const _AddMemberSheet({required this.canAddAdmin});
  final bool canAddAdmin;
  @override
  State<_AddMemberSheet> createState() => _AddMemberSheetState();
}

class _AddMemberSheetState extends State<_AddMemberSheet> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  String _role = 'COURIER';
  bool _busy = false;
  Map<String, String> _err = {};

  Future<void> _save() async {
    final l = context.read<Lang>();
    final phone = normalizePhone(_phone.text);
    final err = <String, String>{
      if (_name.text.trim().isEmpty) 'fullName': l.t('Обязательное поле'),
      if (phone == null) 'phone': l.t('Неверный номер телефона'),
    };
    setState(() => _err = err);
    if (err.isNotEmpty) return;
    setState(() => _busy = true);
    try {
      final r = await context.read<ApiClient>().post('/supplier/team', {'fullName': _name.text.trim(), 'phone': phone, 'role': _role});
      if (mounted) Navigator.of(context).pop({...r, 'name': _name.text.trim(), 'phone': phone});
    } on ApiException catch (e) {
      if (mounted) setState(() => _err = {for (final f in e.fields.entries) if (f.value.isNotEmpty) f.key: l.srv(f.value.first), if (e.fields.isEmpty) '': e.message});
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    Widget role(String r, String label, String hint) => Expanded(
          child: GestureDetector(
            onTap: () => setState(() => _role = r),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: _role == r ? V.violetBg : Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: _role == r ? V.violet : V.line, width: 1.4)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: TextStyle(fontWeight: FontWeight.w700, color: _role == r ? V.violet : V.ink)),
                const SizedBox(height: 2),
                Text(hint, style: const TextStyle(fontSize: 12, color: G.g500, height: 1.3)),
              ]),
            ),
          ),
        );
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text(l.t('Добавить сотрудника'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          const SizedBox(height: 14),
          Row(children: [
            role('COURIER', l.t('Доставщик'), l.t('Развозит заказы')),
            if (widget.canAddAdmin) ...[const SizedBox(width: 8), role('ADMIN', l.t('Администратор'), l.t('Заказы, товары, магазины'))],
          ]),
          const SizedBox(height: 12),
          TextField(controller: _name, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: l.t('Имя и фамилия'), errorText: _err['fullName'])),
          const SizedBox(height: 12),
          PhoneField(controller: _phone, errorText: _err['phone']),
          if (_err[''] != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_err['']!, style: const TextStyle(color: V.red))),
          const SizedBox(height: 14),
          FilledButton(onPressed: _busy ? null : _save, child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white)) : Text(l.t('Добавить'))),
        ]),
      ),
    );
  }
}
