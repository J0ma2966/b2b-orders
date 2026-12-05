import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../core/session.dart';
import '../i18n.dart';
import '../theme.dart';
import 'common.dart';
import 'offline_bar.dart';

/// Регистрация магазина или заявка поставщика прямо в приложении, как на сайте:
/// учётная запись (имя, телефон, пароль, код подтверждения), данные организации,
/// регион, адрес, точка на карте, фото. После регистрации человек сразу входит.
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key, required this.supplier, this.addPoint = false, this.editShop});
  final bool supplier;

  /// Вошедший владелец добавляет ещё одну точку (без учётной записи и кода).
  final bool addPoint;

  /// Изменить данные магазина (PUT /shop/profile): поля заполнены текущими данными.
  final Map<String, dynamic>? editShop;
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

typedef _T = Map<String, dynamic>;

class _RegisterScreenState extends State<RegisterScreen> {
  // Учётная запись
  final _fullName = TextEditingController();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  final _repeat = TextEditingController();
  final _code = TextEditingController();
  // Магазин
  final _name = TextEditingController();
  final _inn = TextEditingController();
  final _contact = TextEditingController();
  final _shopPhone = TextEditingController();
  final _phone2 = TextEditingController();
  final _address = TextEditingController();
  // Поставщик
  final _legalName = TextEditingController();
  final _displayName = TextEditingController();
  final _legalAddress = TextEditingController();
  final _companyPhone = TextEditingController();
  final _email = TextEditingController();
  final _website = TextEditingController();
  final _description = TextEditingController();

  List<_T> _territories = [];
  String? _territory;
  final _delivery = <String>{};
  LatLng? _point;
  XFile? _photo;

  bool _codeRequired = true;
  bool _tg = true, _sms = false;
  String _channel = 'TELEGRAM';
  String? _botUrl;
  int _wait = 0;
  Timer? _timer;
  bool _sending = false;

  bool _busy = false;
  bool _loading = true;
  String? _loadError;
  Map<String, String> _err = {};

  bool get _account => !widget.addPoint && widget.editShop == null;

  @override
  void initState() {
    super.initState();
    final e = widget.editShop;
    if (e != null) {
      _name.text = '${e['name'] ?? ''}';
      _inn.text = '${e['inn'] ?? ''}';
      _contact.text = '${e['contactName'] ?? ''}';
      _shopPhone.text = e['phone'] == null ? '' : formatPhone('${e['phone']}').replaceFirst('+998 ', '');
      _phone2.text = e['phone2'] == null ? '' : formatPhone('${e['phone2']}').replaceFirst('+998 ', '');
      _address.text = '${e['address'] ?? ''}';
      _territory = e['territoryId'] as String?;
      if (e['lat'] != null && e['lng'] != null) _point = LatLng((e['lat'] as num).toDouble(), (e['lng'] as num).toDouble());
    }
    _load();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final api = context.read<ApiClient>();
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final r = await Future.wait([api.get('/territories'), if (_account) api.get('/auth/register/code')]);
      final c = _account ? r[1] : const <String, dynamic>{'required': false};
      setState(() {
        _territories = ((r[0]['territories'] as List?) ?? []).cast<Map>().map((m) => m.cast<String, dynamic>()).toList();
        _codeRequired = c['required'] == true;
        _tg = c['telegram'] == true;
        _sms = c['sms'] == true;
        if (!_tg && _sms) _channel = 'SMS';
      });
    } catch (e) {
      if (mounted) setState(() => _loadError = errorText(context, e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  // ───────── территории ─────────

  List<_T> _children(String? parent) {
    final rootId = _territories.where((t) => t['parentId'] == null).map((t) => t['id']).firstOrNull;
    final pid = parent ?? rootId;
    final list = _territories.where((t) => t['parentId'] == pid).toList()..sort((a, b) => '${a['name']}'.compareTo('${b['name']}'));
    return list;
  }

  _T? _byId(String? id) => id == null ? null : _territories.where((t) => t['id'] == id).firstOrNull;

  /// Цепочка от региона до выбранной территории.
  List<String> _chain(String? id) {
    final out = <String>[];
    var t = _byId(id);
    while (t != null && t['parentId'] != null) {
      out.insert(0, '${t['id']}');
      t = _byId(t['parentId'] as String?);
    }
    return out;
  }

  Widget _territoryPicker(String label, String errKey) {
    final l = context.watch<Lang>();
    final chain = _chain(_territory);
    final levels = <Widget>[];
    String? parent;
    for (var i = 0; i <= chain.length; i++) {
      final options = _children(parent);
      if (options.isEmpty) break;
      final value = i < chain.length ? chain[i] : null;
      levels.add(Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: DropdownButtonFormField<String?>(
          key: ValueKey('terr-$i-${parent ?? ''}'),
          initialValue: value,
          isExpanded: true,
          decoration: InputDecoration(labelText: i == 0 ? label : l.t('Город или район (необязательно)'), errorText: i == 0 ? _err[errKey] : null),
          items: [
            if (i > 0) DropdownMenuItem<String?>(value: null, child: Text(l.t('Весь {0}', [_byId(parent)?['name'] ?? '']))),
            for (final t in options) DropdownMenuItem<String?>(value: '${t['id']}', child: Text('${t['name']}')),
          ],
          onChanged: (v) => setState(() => _territory = v ?? parent),
        ),
      ));
      if (value == null) break;
      parent = value;
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: levels);
  }

  Future<void> _pickDelivery() async {
    final picked = await Navigator.of(context).push<Set<String>>(MaterialPageRoute(builder: (_) => DeliveryTerritoriesScreen(territories: _territories, selected: {..._delivery})));
    if (picked == null) return;
    setState(() {
      _delivery
        ..clear()
        ..addAll(picked);
    });
  }

  // ───────── код подтверждения ─────────

  Future<void> _requestCode() async {
    final l = context.read<Lang>();
    final phone = normalizePhone(_phone.text);
    if (phone == null) return setState(() => _err = {..._err, 'phone': l.t('Неверный номер телефона')});
    setState(() => _sending = true);
    try {
      final r = await context.read<ApiClient>().post('/auth/register/code', {'phone': phone, 'channel': _channel});
      _botUrl = r['botUrl'] as String?;
      _startTimer(((r['retryAfterSec'] as num?) ?? 60).toInt());
      setState(() => _err = {..._err}..remove('phone')..remove('code'));
      if (_channel == 'TELEGRAM' && _botUrl != null) unawaited(launchUrl(Uri.parse(_botUrl!), mode: LaunchMode.externalApplication));
      if (mounted) toast(context, _channel == 'SMS' ? l.t('Код отправлен в SMS') : l.t('Откройте бота, нажмите «Start». В первый раз бот попросит «Поделиться номером».'));
    } on ApiException catch (e) {
      if (e.code == 'retry_later') _startTimer(((e.data['n'] as num?) ?? 60).toInt());
      if (mounted) setState(() => _err = {..._err, 'code': l.srv(e.fields['phone']?.first ?? e.message)});
    } catch (e) {
      if (mounted) setState(() => _err = {..._err, 'code': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _startTimer(int sec) {
    _timer?.cancel();
    setState(() => _wait = sec);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted || _wait <= 1) {
        t.cancel();
        if (mounted) setState(() => _wait = 0);
      } else {
        setState(() => _wait--);
      }
    });
  }

  // ───────── отправка ─────────

  Future<void> _submit() async {
    final l = context.read<Lang>();
    final phone = normalizePhone(_phone.text);
    String? opt(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();
    final err = <String, String>{
      if (_account && _fullName.text.trim().isEmpty) 'fullName': l.t('Обязательное поле'),
      if (_account && phone == null) 'phone': l.t('Неверный номер телефона'),
      if (_account && _password.text.length < 8) 'password': l.t('Минимум {0} символов', [8]),
      if (_account && _repeat.text != _password.text) 'repeat': l.t('Пароли не совпадают'),
      if (_account && _codeRequired && _code.text.trim().length != 6) 'code': l.t('Введите 6 цифр кода'),
      if (widget.editShop != null && normalizePhone(_shopPhone.text) == null) 'phone': l.t('Неверный номер телефона'),
      if (widget.editShop != null && _contact.text.trim().isEmpty) 'contactName': l.t('Обязательное поле'),
      if (_territory == null) (widget.supplier ? 'officeTerritoryId' : 'territoryId'): l.t('Выберите регион и город'),
      if (_point == null) (widget.supplier ? 'officeLat' : 'lat'): l.t('Отметьте точку на карте'),
      if (!widget.supplier && _name.text.trim().isEmpty) 'name': l.t('Обязательное поле'),
      if (!widget.supplier && _address.text.trim().isEmpty) 'address': l.t('Обязательное поле'),
      if (widget.supplier && _legalName.text.trim().isEmpty) 'legalName': l.t('Обязательное поле'),
      if (widget.supplier && _inn.text.trim().isEmpty) 'inn': l.t('Обязательное поле'),
      if (widget.supplier && _legalAddress.text.trim().isEmpty) 'legalAddress': l.t('Обязательное поле'),
      if (widget.supplier && normalizePhone(_companyPhone.text) == null) 'companyPhone': l.t('Неверный номер телефона'),
      if (widget.supplier && !_email.text.contains('@')) 'email': l.t('Неверный email'),
      if (widget.supplier && _address.text.trim().isEmpty) 'officeAddress': l.t('Обязательное поле'),
      if (widget.supplier && _delivery.isEmpty) 'territoryIds': l.t('Выберите хотя бы одну территорию доставки'),
    };
    setState(() => _err = err);
    if (err.isNotEmpty) return toast(context, l.t('Проверьте отмеченные поля'));

    final fields = <String, String>{
      if (_account) ...{
        'fullName': _fullName.text.trim(),
        'phone': phone!,
        'password': _password.text,
        if (_codeRequired) 'code': _code.text.trim(),
        'locale': l.code,
      },
      if (!widget.supplier) ...{
        'name': _name.text.trim(),
        if (opt(_inn) != null) 'inn': opt(_inn)!,
        if (opt(_contact) != null) 'contactName': opt(_contact)!,
        if (normalizePhone(_shopPhone.text) != null) (widget.editShop != null ? 'phone' : 'shopPhone'): normalizePhone(_shopPhone.text)!,
        if (normalizePhone(_phone2.text) != null) 'phone2': normalizePhone(_phone2.text)!,
        'address': _address.text.trim(),
        'territoryId': _territory!,
        'lat': '${_point!.latitude}',
        'lng': '${_point!.longitude}',
      },
      if (widget.supplier) ...{
        'legalName': _legalName.text.trim(),
        if (opt(_displayName) != null) 'displayName': opt(_displayName)!,
        'inn': _inn.text.trim(),
        'legalAddress': _legalAddress.text.trim(),
        'companyPhone': normalizePhone(_companyPhone.text)!,
        'email': _email.text.trim(),
        if (opt(_website) != null) 'website': opt(_website)!,
        if (opt(_contact) != null) 'contactPerson': opt(_contact)!,
        if (opt(_description) != null) 'description': opt(_description)!,
        'officeTerritoryId': _territory!,
        'officeAddress': _address.text.trim(),
        'officeLat': '${_point!.latitude}',
        'officeLng': '${_point!.longitude}',
        'territoryIds': _delivery.join(','),
      },
    };
    final api = context.read<ApiClient>();
    final session = context.read<Session>();
    final nav = Navigator.of(context);
    setState(() => _busy = true);
    try {
      final path = widget.editShop != null ? '/shop/profile' : (widget.supplier ? '/auth/register/supplier' : '/auth/register/shop');
      final files = _photo == null ? <({String name, List<int> bytes, String? mime})>[] : [(name: _photo!.name, bytes: await _photo!.readAsBytes(), mime: _photo!.mimeType)];
      final r = await api.sendFiles(widget.editShop != null ? 'PUT' : 'POST', path, fields: fields, files: files, fileField: 'photo');
      if (!_account) {
        await session.refreshMe();
        nav.pop(true);
        if (mounted) toast(context, widget.editShop != null ? l.t('Сохранено') : l.t('Точка добавлена'));
        return;
      }
      await session.acceptRegistration(r);
      nav.popUntil((route) => route.isFirst);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _err = {for (final f in e.fields.entries) if (f.value.isNotEmpty) f.key: l.srv(f.value.first), if (e.fields.isEmpty) '': l.srv(e.message)});
      toast(context, e.fields.isEmpty ? l.srv(e.message) : l.t('Проверьте отмеченные поля'));
    } catch (e) {
      if (mounted) setState(() => _err = {'': errorText(context, e)});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  // ───────── экран ─────────

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    Widget gap() => const SizedBox(height: 12);
    Widget field(TextEditingController c, String key, String label, {String? hint, TextInputType? type, int lines = 1, bool required = false}) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(
            controller: c,
            keyboardType: type,
            minLines: lines,
            maxLines: lines == 1 ? 1 : lines + 3,
            textCapitalization: type == null ? TextCapitalization.sentences : TextCapitalization.none,
            decoration: InputDecoration(labelText: required ? '$label *' : label, hintText: hint, errorText: _err[key]),
          ),
        );
    Widget phoneField(TextEditingController c, String key, String label) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(
            controller: c,
            keyboardType: TextInputType.phone,
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d\s+()-]'))],
            decoration: InputDecoration(labelText: label, hintText: '90 123-45-67', prefixText: '+998 ', errorText: _err[key]),
          ),
        );
    Widget section(String title, List<Widget> children) => Container(
          margin: const EdgeInsets.only(bottom: 14),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            ...children,
          ]),
        );
    final pointKey = widget.supplier ? 'officeLat' : 'lat';

    return AppPage(
      child: Column(children: [
        Container(
          color: C.page,
          padding: const EdgeInsets.fromLTRB(8, 8, 16, 4),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded)),
            Expanded(child: Headline(widget.editShop != null ? l.t('Данные магазина') : widget.addPoint ? l.t('Новая точка') : widget.supplier ? l.t('Заявка поставщика') : l.t('Регистрация магазина'), size: 22)),
          ]),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _loadError != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(mainAxisSize: MainAxisSize.min, children: [
                          Text(_loadError!, textAlign: TextAlign.center),
                          const SizedBox(height: 12),
                          OutlinedButton(onPressed: _load, child: Text(l.t('Повторить'))),
                        ]),
                      ),
                    )
                  : ListView(padding: EdgeInsets.fromLTRB(16, 8, 16, 24 + MediaQuery.paddingOf(context).bottom), children: [
                      if (widget.supplier)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 14),
                          child: Text(l.t('После проверки заявки администратором вы сможете добавлять товары и принимать заказы.'), style: const TextStyle(color: C.muted, height: 1.4)),
                        ),
                      if (_account)
                      section(l.t('Учётная запись'), [
                        field(_fullName, 'fullName', l.t('Ваше ФИО'), required: true),
                        phoneField(_phone, 'phone', '${l.t('Телефон для входа')} *'),
                        PasswordField(controller: _password, label: '${l.t('Пароль')} *', errorText: _err['password'], newPassword: true),
                        gap(),
                        PasswordField(controller: _repeat, label: '${l.t('Повторите пароль')} *', errorText: _err['repeat'], newPassword: true),
                        if (_codeRequired) ...[
                          gap(),
                          Text(l.t('Подтвердите номер'), style: const TextStyle(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 8),
                          if (_tg && _sms)
                            SegmentedButton<String>(
                              segments: [ButtonSegment(value: 'TELEGRAM', label: Text(l.t('Telegram'))), ButtonSegment(value: 'SMS', label: Text(l.t('SMS')))],
                              selected: {_channel},
                              showSelectedIcon: false,
                              onSelectionChanged: (s) => setState(() => _channel = s.first),
                            ),
                          gap(),
                          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Expanded(
                              child: TextField(
                                controller: _code,
                                keyboardType: TextInputType.number,
                                maxLength: 6,
                                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                                decoration: InputDecoration(labelText: l.t('Код'), counterText: '', errorText: _err['code']),
                              ),
                            ),
                            const SizedBox(width: 10),
                            SizedBox(
                              height: 56,
                              child: OutlinedButton(
                                onPressed: _sending || _wait > 0 ? null : _requestCode,
                                child: Text(_wait > 0 ? '${_wait}s' : l.t('Получить код')),
                              ),
                            ),
                          ]),
                          if (_channel == 'TELEGRAM' && _botUrl != null)
                            TextButton.icon(
                              onPressed: () => launchUrl(Uri.parse(_botUrl!), mode: LaunchMode.externalApplication),
                              icon: const Icon(Icons.send_rounded, size: 18, color: Color(0xFF229ED9)),
                              label: Text(l.t('Открыть Telegram')),
                            ),
                        ],
                      ]),
                      if (!widget.supplier)
                        section(l.t('Магазин'), [
                          field(_name, 'name', l.t('Название магазина'), required: true),
                          field(_inn, 'inn', l.t('ИНН'), type: TextInputType.number),
                          field(_contact, 'contactName', l.t('Контактное лицо')),
                          phoneField(_shopPhone, widget.editShop != null ? 'phone' : 'shopPhone', l.t('Основной телефон магазина')),
                          phoneField(_phone2, 'phone2', l.t('Запасной телефон')),
                        ])
                      else
                        section(l.t('Компания'), [
                          field(_legalName, 'legalName', l.t('Юридическое название'), required: true),
                          field(_displayName, 'displayName', l.t('Название для магазинов')),
                          field(_inn, 'inn', l.t('ИНН'), type: TextInputType.number, required: true),
                          field(_legalAddress, 'legalAddress', l.t('Юридический адрес'), required: true),
                          phoneField(_companyPhone, 'companyPhone', '${l.t('Телефон компании')} *'),
                          field(_email, 'email', 'Email', type: TextInputType.emailAddress, required: true),
                          field(_website, 'website', l.t('Сайт'), type: TextInputType.url),
                          field(_contact, 'contactPerson', l.t('Контактное лицо')),
                          field(_description, 'description', l.t('Описание'), lines: 2),
                        ]),
                      section(widget.supplier ? l.t('Офис') : l.t('Адрес'), [
                        _territoryPicker('${l.t('Регион')} *', widget.supplier ? 'officeTerritoryId' : 'territoryId'),
                        field(_address, widget.supplier ? 'officeAddress' : 'address', l.t('Адрес'), hint: l.t('Улица, дом, ориентир'), required: true),
                        Text(l.t('Расположение на карте'), style: const TextStyle(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 4),
                        Text(l.t('Нажмите на карту, чтобы поставить точку'), style: const TextStyle(color: C.muted, fontSize: 13)),
                        const SizedBox(height: 8),
                        MapPicker(point: _point, onPick: (p) => setState(() => _point = p)),
                        if (_err[pointKey] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_err[pointKey]!, style: const TextStyle(color: Color(0xFFDC2626), fontSize: 12))),
                      ]),
                      if (widget.supplier)
                        section(l.t('Территории доставки'), [
                          Text(
                            _delivery.isEmpty ? l.t('Не выбрано') : _delivery.map((id) => _byId(id)?['name'] ?? '').join(', '),
                            style: TextStyle(color: _delivery.isEmpty ? C.muted : C.ink, height: 1.4),
                          ),
                          if (_err['territoryIds'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_err['territoryIds']!, style: const TextStyle(color: Color(0xFFDC2626), fontSize: 12))),
                          gap(),
                          OutlinedButton(onPressed: _pickDelivery, child: Text(l.t('Выбрать территории'))),
                        ]),
                      section(widget.supplier ? l.t('Логотип') : l.t('Фото магазина'), [
                        Row(children: [
                          if (_photo != null)
                            Padding(
                              padding: const EdgeInsets.only(right: 12),
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(12),
                                child: FutureBuilder<Uint8List>(future: _photo!.readAsBytes(), builder: (_, s) => s.hasData ? Image.memory(s.data!, width: 72, height: 72, fit: BoxFit.cover) : const SizedBox(width: 72, height: 72)),
                              ),
                            ),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () async {
                                final f = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1600, maxHeight: 1600, imageQuality: 82);
                                if (f != null) setState(() => _photo = f);
                              },
                              icon: const Icon(Icons.add_photo_alternate_outlined),
                              label: Text(_photo == null ? l.t('Выбрать фото') : l.t('Другое фото')),
                            ),
                          ),
                        ]),
                        if (_err['photo'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_err['photo']!, style: const TextStyle(color: Color(0xFFDC2626), fontSize: 12))),
                      ]),
                      if (_err[''] != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: ErrorNote(_err['']!)),
                      BusyButton(label: widget.editShop != null ? l.t('Сохранить') : widget.addPoint ? l.t('Добавить точку') : widget.supplier ? l.t('Отправить заявку') : l.t('Зарегистрировать магазин'), busy: _busy, onPressed: _submit),
                    ]),
        ),
      ]),
    );
  }
}

/// Карта OpenStreetMap: нажатие ставит точку.
class MapPicker extends StatelessWidget {
  const MapPicker({super.key, required this.point, required this.onPick});
  final LatLng? point;
  final ValueChanged<LatLng> onPick;
  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: SizedBox(
          height: 260,
          child: FlutterMap(
            options: MapOptions(
              initialCenter: point ?? const LatLng(41.3111, 69.2797),
              initialZoom: point == null ? 11 : 16,
              onTap: (_, p) => onPick(p),
              interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
            ),
            children: [
              TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'uz.b2borders.app'),
              if (point != null) MarkerLayer(markers: [Marker(point: point!, width: 40, height: 40, alignment: Alignment.topCenter, child: const Icon(Icons.location_on, size: 40, color: Color(0xFFDC2626)))]),
              const Align(
                alignment: Alignment.bottomRight,
                child: ColoredBox(color: Color(0xCCFFFFFF), child: Padding(padding: EdgeInsets.symmetric(horizontal: 6, vertical: 2), child: Text('© OpenStreetMap', style: TextStyle(fontSize: 11)))),
              ),
            ],
          ),
        ),
      );
}

/// Выбор территорий доставки поставщика: регионы с городами и районами, галочками.
class DeliveryTerritoriesScreen extends StatefulWidget {
  const DeliveryTerritoriesScreen({super.key, required this.territories, required this.selected});
  final List<Map<String, dynamic>> territories;
  final Set<String> selected;
  @override
  State<DeliveryTerritoriesScreen> createState() => _DeliveryTerritoriesScreenState();
}

class _DeliveryTerritoriesScreenState extends State<DeliveryTerritoriesScreen> {
  late final Set<String> _sel = widget.selected;
  final _open = <String>{};

  List<_T> _kids(Object? pid) => widget.territories.where((t) => t['parentId'] == pid).toList()..sort((a, b) => '${a['name']}'.compareTo('${b['name']}'));

  Widget _row(_T t, int depth) {
    final id = '${t['id']}';
    final kids = _kids(id);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: EdgeInsets.only(left: 16.0 * depth),
        child: Row(children: [
          Checkbox(value: _sel.contains(id), onChanged: (v) => setState(() => v == true ? _sel.add(id) : _sel.remove(id))),
          Expanded(child: InkWell(onTap: () => setState(() => _sel.contains(id) ? _sel.remove(id) : _sel.add(id)), child: Text('${t['name']}', style: TextStyle(fontSize: 15, fontWeight: depth == 0 ? FontWeight.w600 : FontWeight.w400)))),
          if (kids.isNotEmpty) IconButton(onPressed: () => setState(() => _open.contains(id) ? _open.remove(id) : _open.add(id)), icon: Icon(_open.contains(id) ? Icons.expand_less : Icons.expand_more)),
        ]),
      ),
      if (_open.contains(id)) for (final k in kids) _row(k, depth + 1),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final root = widget.territories.where((t) => t['parentId'] == null).map((t) => t['id']).firstOrNull;
    return AppPage(
      bottom: Padding(
        padding: EdgeInsets.fromLTRB(16, 8, 16, 12 + MediaQuery.paddingOf(context).bottom),
        child: FilledButton(onPressed: () => Navigator.pop(context, _sel), child: Text(l.t('Готово ({0})', [_sel.length]))),
      ),
      child: Column(children: [
        Container(
          color: C.page,
          padding: const EdgeInsets.fromLTRB(8, 8, 16, 4),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.arrow_back_rounded)),
            Expanded(child: Headline(l.t('Территории доставки'), size: 22)),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: Text(l.t('Выберите регион целиком или отдельные города и районы'), style: const TextStyle(color: C.muted)),
        ),
        Expanded(child: ListView(padding: const EdgeInsets.only(bottom: 20), children: [for (final t in _kids(root)) _row(t, 0)])),
      ]),
    );
  }
}

/// Открыть «Данные магазина» для правки: сначала свежие данные с сервера.
Future<bool> openShopEdit(BuildContext context) async {
  final api = context.read<ApiClient>();
  final nav = Navigator.of(context);
  try {
    final r = await api.get('/shop/profile');
    final ok = await nav.push<bool>(MaterialPageRoute(builder: (_) => RegisterScreen(supplier: false, editShop: (r['shop'] as Map).cast<String, dynamic>())));
    return ok == true;
  } catch (e) {
    if (context.mounted) toast(context, errorText(context, e));
    return false;
  }
}
