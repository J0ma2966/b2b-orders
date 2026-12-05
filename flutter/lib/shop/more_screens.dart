import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/invoice_screen.dart';
import '../ui/offline_bar.dart';
import 'shop_data.dart';

// Страницы из профиля магазина, как на сайте: точки, замены, сотрудники, документы, мой профиль.

const _g500 = Color(0xFF6B7280);
const _g900 = Color(0xFF111827);
const _line = Color(0xFFF3F4F6);

/// Общая рамка страницы: стрелка назад, крупный заголовок и пояснение.
class _SubPage extends StatelessWidget {
  const _SubPage({required this.title, this.subtitle, required this.children, this.onRefresh});
  final String title;
  final String? subtitle;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  @override
  Widget build(BuildContext context) {
    final list = ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
      Align(
        alignment: Alignment.centerLeft,
        child: Material(
          color: Colors.white,
          shape: const CircleBorder(side: BorderSide(color: Color(0x1A000000))),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => Navigator.pop(context),
            child: Semantics(button: true, label: context.t('Назад'), child: const SizedBox(width: 40, height: 40, child: Icon(LucideIcons.chevronLeft, size: 20, color: C.night))),
          ),
        ),
      ),
      const SizedBox(height: 12),
      Headline(title, size: 22),
      if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(subtitle!, style: const TextStyle(color: _g500, fontSize: 14, height: 1.45))),
      const SizedBox(height: 16),
      ...children,
    ]);
    return AppPage(child: onRefresh == null ? list : RefreshIndicator(color: C.night, onRefresh: onRefresh!, child: list));
  }
}

Widget _card({required Widget child, EdgeInsets padding = const EdgeInsets.all(16)}) =>
    Container(width: double.infinity, padding: padding, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)), child: child);

Widget _empty(String text) => Container(
      padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 16),
      alignment: Alignment.center,
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFD1D5DB))),
      child: Text(text, textAlign: TextAlign.center, style: const TextStyle(color: _g500, fontSize: 14)),
    );

Widget _badge(String text, {Color bg = const Color(0xFFF3F4F6), Color fg = const Color(0xFF374151)}) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
      child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: fg)),
    );

Widget _limeButton(String text, VoidCallback? onTap) => FilledButton(
      style: FilledButton.styleFrom(
        backgroundColor: C.lime,
        foregroundColor: C.night,
        minimumSize: const Size(0, 44),
        padding: const EdgeInsets.symmetric(horizontal: 16),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontFamily: sans, fontSize: 14, fontWeight: FontWeight.w500),
      ),
      onPressed: onTap,
      child: Text(text),
    );

Widget _ghost(String text, VoidCallback onTap, {Color color = const Color(0xFF374151)}) =>
    InkWell(onTap: onTap, child: Padding(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6), child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: color))));

InputDecoration _input({String? error}) {
  final b = OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFD1D5DB)));
  return InputDecoration(isDense: true, filled: true, fillColor: Colors.white, contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12), border: b, enabledBorder: b, focusedBorder: b.copyWith(borderSide: const BorderSide(color: C.night, width: 1.5)), errorText: error);
}

Widget _field(String label, TextEditingController c, {String? hint, String? error, bool password = false, TextInputType? type}) => Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Color(0xFF374151))),
        const SizedBox(height: 4),
        TextField(controller: c, obscureText: password, keyboardType: type, decoration: _input(error: error)),
        if (hint != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(hint, style: const TextStyle(color: _g500, fontSize: 12))),
      ]),
    );

Widget _def(String k, String v, {bool last = false}) => Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(border: last ? null : const Border(bottom: BorderSide(color: _line))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(k, style: const TextStyle(color: _g500, fontSize: 14, height: 1.5)),
        Text(v.isEmpty ? '—' : v, style: const TextStyle(color: _g900, fontSize: 14, height: 1.6)),
      ]),
    );

void _openSite(BuildContext context, String path) => launchUrl(Uri.parse('${context.read<ApiClient>().baseUrl}$path'), mode: LaunchMode.externalApplication);

/// «Мои торговые точки»: список магазинов владельца, переключение текущей точки.
class PointsScreen extends StatelessWidget {
  const PointsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final l = context.watch<Lang>();
    final me = s.me!;
    final active = me.activeShop?['id'];
    return _SubPage(
      title: l.t('Мои торговые точки'),
      subtitle: l.t('Каждая точка ведёт свои заказы и задолженность отдельно'),
      children: [
        Align(alignment: Alignment.centerLeft, child: _limeButton('+ ${l.t('Добавить точку')}', () => _openSite(context, '/shop/points'))),
        const SizedBox(height: 12),
        for (final p in me.shops)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _card(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${p['name']}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 16, color: _g900)),
                if ('${p['address'] ?? ''}'.isNotEmpty) Text('${p['address']}', style: const TextStyle(color: _g500, fontSize: 12, height: 1.5)),
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  p['status'] == 'VERIFIED' ? _badge(l.t('Проверенный'), bg: const Color(0xFFDCFCE7), fg: const Color(0xFF166534)) : _badge(l.t('Новый')),
                  if (p['id'] == active)
                    _badge(l.t('Текущая'), bg: const Color(0xFFE9F7B5), fg: const Color(0xFF3F6212))
                  else
                    _ghost(l.t('Перейти в эту точку'), () async {
                      try {
                        await s.setContext(shopId: p['id'] as String);
                        if (!context.mounted) return;
                        final data = context.read<ShopData>();
                        await data.clear();
                        await data.syncAll();
                      } catch (e) {
                        if (context.mounted) toast(context, errorText(context, e));
                      }
                    }),
                ]),
              ]),
            ),
          ),
      ],
    );
  }
}

/// Загрузка одного ответа сервера для простой страницы.
mixin _Load<T extends StatefulWidget> on State<T> {
  Map<String, dynamic>? data;
  String? error;
  String get path;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final r = await context.read<ApiClient>().get(path);
      if (mounted) {
        setState(() {
          data = r;
          error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(context, e));
    }
  }

  List<Widget> state(Lang l) => [
        if (data == null && error == null) const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator(color: C.night))),
        if (data == null && error != null) _empty(error!),
      ];
}

/// «Замены»: заявки магазина на замену товара.
class ReplacementsScreen extends StatefulWidget {
  const ReplacementsScreen({super.key});
  @override
  State<ReplacementsScreen> createState() => _ReplacementsScreenState();
}

class _ReplacementsScreenState extends State<ReplacementsScreen> with _Load {
  @override
  String get path => '/shop/replacements';

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final rows = ((data?['replacements'] as List?) ?? []).cast<Map>();
    return _SubPage(
      title: l.t('Замены'),
      subtitle: l.t('Заявку на замену можно создать из полученного заказа'),
      onRefresh: load,
      children: [
        ...state(l),
        if (data != null && rows.isEmpty) _empty(l.t('Заявок на замену нет')),
        if (rows.isNotEmpty)
          _card(
            padding: EdgeInsets.zero,
            child: Column(children: [
              for (final (i, r) in rows.indexed)
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: _line))),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Expanded(child: Text('№${r['number']} · ${r['productName']}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15, color: _g900))),
                      const SizedBox(width: 8),
                      _badge(
                        l.srv(r['statusText']),
                        bg: switch ('${r['status']}') { 'NEW' => const Color(0xFFDBEAFE), 'REJECTED' || 'CANCELLED' => const Color(0xFFFEE2E2), 'DONE' || 'CREDITED' => const Color(0xFFDCFCE7), _ => const Color(0xFFFEF9C3) },
                        fg: switch ('${r['status']}') { 'NEW' => const Color(0xFF1E40AF), 'REJECTED' || 'CANCELLED' => const Color(0xFF991B1B), 'DONE' || 'CREDITED' => const Color(0xFF166534), _ => const Color(0xFF854D0E) },
                      ),
                    ]),
                    Text('${qty((r['qty'] as num?) ?? 0)} ${r['unitLabel']} · ${l.srv(r['reasonText'])} · ${l.t('заказ №{0}', [r['orderNumber']])}', style: const TextStyle(color: _g500, fontSize: 12, height: 1.5)),
                    Text('${r['supplierName']} · ${dateShort(r['createdAt'] as String?, l.code)}', style: const TextStyle(color: Color(0xFF4B5563), fontSize: 12, height: 1.5)),
                    if ('${r['decisionComment'] ?? ''}'.isNotEmpty) Text(l.t('Ответ поставщика: {0}', [r['decisionComment']]), style: const TextStyle(color: Color(0xFF4B5563), fontSize: 12, height: 1.5)),
                    if (r['creditedAmount'] != null) Text(l.t('Зачтено в баланс: {0} сум', [money(r['creditedAmount'] as num)]), style: const TextStyle(color: Color(0xFF4B5563), fontSize: 12, height: 1.5)),
                    if (r['canCancel'] == true)
                      InkWell(
                        onTap: () async {
                          final api = context.read<ApiClient>();
                          try {
                            await api.post('/shop/replacements/${r['id']}/cancel');
                            await load();
                          } catch (e) {
                            if (context.mounted) toast(context, errorText(context, e));
                          }
                        },
                        child: Padding(padding: const EdgeInsets.only(top: 4), child: Text(l.t('Отменить заявку'), style: const TextStyle(color: Color(0xFFDC2626), fontSize: 12))),
                      ),
                  ]),
                ),
            ]),
          ),
      ],
    );
  }
}

/// «Сотрудники магазина»: список, сброс пароля, отключение, добавление.
class TeamScreen extends StatefulWidget {
  const TeamScreen({super.key});
  @override
  State<TeamScreen> createState() => _TeamScreenState();
}

class _TeamScreenState extends State<TeamScreen> with _Load {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  Map<String, dynamic> _errors = {};
  bool _busy = false;

  @override
  String get path => '/shop/team';

  Future<void> _run(Future<Map<String, dynamic>> Function(ApiClient api) f, {bool form = false}) async {
    final l = context.read<Lang>();
    setState(() {
      _busy = true;
      _errors = {};
    });
    try {
      final r = await f(context.read<ApiClient>());
      if (!mounted) return;
      if (r['members'] != null) setState(() => data = r);
      if (form) {
        _name.clear();
        _phone.clear();
      }
      if (r['tempPassword'] != null) {
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            backgroundColor: Colors.white,
            title: Text(l.t('Временный пароль'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
            content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              SelectableText('${r['tempPassword']}', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: 1)),
              const SizedBox(height: 8),
              Text(l.t('Передайте его сотруднику. При первом входе он задаст свой пароль.'), style: const TextStyle(color: _g500, fontSize: 14, height: 1.4)),
            ]),
            actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l.t('Готово'), style: const TextStyle(color: C.night)))],
          ),
        );
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _errors = e.fields);
      if (e.fields.isEmpty || !form) toast(context, errorText(context, e));
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String? _err(String k) => (_errors[k] as List?)?.firstOrNull?.toString();

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final members = ((data?['members'] as List?) ?? []).cast<Map>();
    return _SubPage(
      title: l.t('Сотрудники магазина'),
      subtitle: l.t('Сотрудник собирает корзину и принимает товар. Оформление заказов, отмена, долги и профиль доступны только владельцу.'),
      onRefresh: load,
      children: [
        ...state(l),
        if (members.isNotEmpty)
          _card(
            padding: EdgeInsets.zero,
            child: Column(children: [
              for (final (i, m) in members.indexed)
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                  decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: _line))),
                  child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, runSpacing: 12, children: [
                    Opacity(
                      opacity: m['isActive'] == false ? 0.5 : 1,
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                        Text('${m['fullName']}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 16, color: _g900)),
                        Text('${formatPhone('${m['phone']}')} · ${l.t('с {0}', [dateShort(m['createdAt'] as String?, l.code)])}', style: const TextStyle(color: _g500, fontSize: 12, height: 1.5)),
                      ]),
                    ),
                    Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      m['role'] == 'OWNER' ? _badge(l.t('Владелец'), bg: const Color(0xFFDCFCE7), fg: const Color(0xFF166534)) : _badge(l.t('Сотрудник')),
                      if (m['isActive'] == false) _badge(l.t('Отключён'), bg: const Color(0xFFFEE2E2), fg: const Color(0xFF991B1B)),
                      if (m['role'] == 'STAFF') ...[
                        _ghost(l.t('Сбросить пароль'), () => _run((api) => api.post('/shop/team/${m['id']}/reset-password'))),
                        _ghost(m['isActive'] == false ? l.t('Включить') : l.t('Отключить'), () => _run((api) => api.put('/shop/team/${m['id']}', {'isActive': m['isActive'] == false}))),
                      ],
                    ]),
                  ]),
                ),
            ]),
          ),
        if (data != null) ...[
          const SizedBox(height: 16),
          _card(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(l.t('Добавить сотрудника'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: _g900)),
              const SizedBox(height: 12),
              _field(l.t('ФИО'), _name, error: _err('fullName')),
              _field(l.t('Телефон'), _phone, hint: l.t('По этому номеру сотрудник будет входить'), error: _err('phone'), type: TextInputType.phone),
              _limeButton(l.t('Добавить'), _busy ? null : () => _run((api) => api.post('/shop/team', {'fullName': _name.text.trim(), 'phone': _phone.text.trim()}), form: true)),
            ]),
          ),
        ],
      ],
    );
  }
}

/// «Документы»: чек и накладная по каждому полученному заказу.
class DocumentsScreen extends StatelessWidget {
  const DocumentsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final l = context.watch<Lang>();
    final rows = data.orders.where((o) => const {'DELIVERED', 'COMPLETED', 'PARTIALLY_ACCEPTED'}.contains(o['status'])).toList();
    Widget link(String t, String id, bool receipt) => InkWell(onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => InvoiceScreen(orderId: id, role: 'shop', receipt: receipt))), child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(t, style: const TextStyle(color: C.limeDark, fontSize: 14))));
    return _SubPage(
      title: l.t('Документы'),
      onRefresh: data.syncOrders,
      children: [
        if (rows.isEmpty)
          _empty(l.t('Документы появятся после получения заказов'))
        else
          _card(
            padding: EdgeInsets.zero,
            child: Column(children: [
              for (final (i, o) in rows.indexed)
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
                  decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: _line))),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('№${o['number']} · ${o['supplierName']}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 14, color: _g900)),
                    Text('${dateShort(o['placedAt'] as String?, l.code)} · ${money((o['total'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(color: _g500, fontSize: 12, height: 1.5)),
                    const SizedBox(height: 2),
                    Row(children: [link(l.t('Чек'), '${o['id']}', true), const SizedBox(width: 12), link(l.t('Накладная'), '${o['id']}', false)]),
                  ]),
                ),
            ]),
          ),
      ],
    );
  }
}

/// «Мой профиль» (настройки): данные пользователя и магазина, смена пароля, выход.
class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key});
  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> with _Load {
  final _cur = TextEditingController();
  final _new = TextEditingController();
  final _rep = TextEditingController();
  Map<String, dynamic> _errors = {};
  String? _repErr;
  bool _busy = false;

  @override
  String get path => '/shop/profile';

  Future<void> _password() async {
    final l = context.read<Lang>();
    if (_new.text != _rep.text) return setState(() => _repErr = l.t('Пароли не совпадают'));
    setState(() {
      _busy = true;
      _errors = {};
      _repErr = null;
    });
    try {
      await context.read<ApiClient>().post('/me/password', {if (_cur.text.isNotEmpty) 'current': _cur.text, 'password': _new.text});
      if (!mounted) return;
      _cur.clear();
      _new.clear();
      _rep.clear();
      toast(context, l.t('Пароль изменён'));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _errors = e.fields);
      if (e.fields.isEmpty) toast(context, errorText(context, e));
    } catch (e) {
      if (mounted) toast(context, errorText(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String? _err(String k) => (_errors[k] as List?)?.firstOrNull?.toString();

  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final l = context.watch<Lang>();
    final me = s.me!;
    final shop = (data?['shop'] as Map?) ?? me.activeShop ?? const {};
    final owner = me.activeShop?['role'] == 'OWNER';
    Widget h(String t) => Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(t, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: _g900)));
    return _SubPage(
      title: l.t('Мой профиль'),
      onRefresh: load,
      children: [
        _card(
          child: Column(children: [
            _def(l.t('ФИО'), me.fullName),
            _def(l.t('Телефон'), formatPhone(me.phone), last: true),
          ]),
        ),
        const SizedBox(height: 16),
        _card(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            h(l.t('Данные магазина')),
            _def(l.t('Название'), '${shop['name'] ?? ''}'),
            _def(l.t('ИНН'), '${shop['inn'] ?? ''}'),
            _def(l.t('Контактное лицо'), '${shop['contactName'] ?? ''}'),
            _def(l.t('Основной телефон'), shop['phone'] == null ? '' : formatPhone('${shop['phone']}')),
            _def(l.t('Запасной телефон'), shop['phone2'] == null ? '' : formatPhone('${shop['phone2']}')),
            _def(l.t('Адрес'), '${shop['address'] ?? ''}', last: true),
            if (owner)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(foregroundColor: _g900, minimumSize: const Size(0, 44), side: const BorderSide(color: Color(0xFFD1D5DB)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)), textStyle: const TextStyle(fontFamily: sans, fontSize: 14, fontWeight: FontWeight.w500)),
                  onPressed: () => _openSite(context, '/shop/profile/edit'),
                  child: Text(l.t('Изменить данные магазина')),
                ),
              ),
          ]),
        ),
        const SizedBox(height: 16),
        _card(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            h(l.t('Сменить пароль')),
            _field(l.t('Текущий пароль'), _cur, password: true, error: _err('current')),
            _field(l.t('Новый пароль'), _new, password: true, hint: l.t('Минимум 8 символов'), error: _err('password')),
            _field(l.t('Повторите новый пароль'), _rep, password: true, error: _repErr),
            _limeButton(l.t('Сменить пароль'), _busy ? null : _password),
          ]),
        ),
        const SizedBox(height: 16),
        _card(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            h(l.t('Конфиденциальность')),
            InkWell(onTap: () => _openSite(context, '/privacy'), child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(l.t('Политика конфиденциальности'), style: const TextStyle(color: C.limeDark, fontSize: 14)))),
            InkWell(onTap: () => _openSite(context, '/account'), child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(l.t('Удалить аккаунт'), style: const TextStyle(color: Color(0xFFDC2626), fontSize: 14)))),
          ]),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFDC2626), backgroundColor: Colors.white, minimumSize: const Size.fromHeight(46), side: const BorderSide(color: Color(0xFFE5E7EB)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)), textStyle: const TextStyle(fontFamily: sans, fontSize: 14, fontWeight: FontWeight.w500)),
          onPressed: () {
            Navigator.of(context).popUntil((r) => r.isFirst);
            s.signOut();
          },
          icon: const Icon(LucideIcons.logOut, size: 18),
          label: Text(l.t('Выйти из аккаунта')),
        ),
      ],
    );
  }
}
