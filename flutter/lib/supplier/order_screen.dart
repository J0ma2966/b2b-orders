import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/phone.dart';
import '../i18n.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'orders_tab.dart';
import 'shop_screen.dart';
import 'supplier_data.dart';
import 'ui.dart';

/// Заказ у поставщика: этапы, магазин и его деньги, товары, доставщик, решения.
/// Открывается из памяти телефона; решения без связи встают в очередь.
class SupplierOrderScreen extends StatefulWidget {
  const SupplierOrderScreen({super.key, required this.id});
  final String id;
  @override
  State<SupplierOrderScreen> createState() => _SupplierOrderScreenState();
}

class _SupplierOrderScreenState extends State<SupplierOrderScreen> {
  @override
  void initState() {
    super.initState();
    unawaited(context.read<SupplierData>().order(widget.id));
  }

  Future<String?> _reason(String title, {bool required = true}) {
    final l = context.read<Lang>();
    final c = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (ctx) => Theme(
        data: supplierTheme(),
        child: StatefulBuilder(
          builder: (ctx, set) => AlertDialog(
            title: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
            content: TextField(
              controller: c,
              autofocus: true,
              maxLines: 3,
              onChanged: (_) => set(() {}),
              decoration: InputDecoration(hintText: required ? l.t('Причина — её увидит магазин') : l.t('Комментарий (необязательно)'), fillColor: V.page),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l.t('Назад'))),
              TextButton(onPressed: required && c.text.trim().isEmpty ? null : () => Navigator.pop(ctx, c.text.trim()), child: Text(l.t('Готово'))),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _status(OrderView v, String action, {bool needReason = false, String? title}) async {
    final l = context.read<Lang>();
    final data = context.read<SupplierData>();
    String? reason;
    if (needReason) {
      reason = await _reason(title!);
      if (reason == null) return;
    }
    final n = v.o['number'];
    final label = switch (action) {
      'accept' => l.t('Принять заказ № {0}', [n]),
      'assemble' => l.t('Сборка: заказ № {0}', [n]),
      'ready' => l.t('Готов: заказ № {0}', [n]),
      'reject' => l.t('Отклонить заказ № {0}', [n]),
      _ => l.t('Отменить заказ № {0}', [n]),
    };
    await data.setStatus(v.id, action, reason: reason, label: label);
  }

  void _pickCourier(OrderView v, {bool makeReady = false}) {
    final l = context.read<Lang>();
    final data = context.read<SupplierData>();
    final suggested = data.orderDetails[v.id]?['suggestedCourierId'];
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (ctx) => Theme(
        data: supplierTheme(),
        child: SafeArea(
          child: ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            children: [
              Text(l.t('Кто везёт заказ'), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              if (data.couriers.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  child: Text(l.t('Доставщиков нет. Добавьте их в разделе «Команда» на сайте.'), style: const TextStyle(color: V.muted)),
                ),
              for (final c in data.couriers)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: VInitials(Initials.letters('${c['name']}')),
                  title: Text(c['me'] == true ? '${c['name']} · ${l.t('это вы')}' : '${c['name']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text(
                    [
                      l.t('Заказов в работе: {0}', [c['activeOrders'] ?? 0]),
                      if (c['id'] == suggested) l.t('возит в этот район'),
                    ].join(' · '),
                    style: const TextStyle(color: V.muted, fontSize: 12.5),
                  ),
                  trailing: c['id'] == v.courier?['id'] ? const Icon(Icons.check_circle_rounded, color: V.violet) : null,
                  onTap: () {
                    Navigator.pop(ctx);
                    data.assignCourier(v.id, c['id'] as String, makeReady: makeReady, label: l.t('Доставщик {0}: заказ № {1}', [c['name'], v.o['number']]));
                  },
                ),
              if (v.courier != null && !makeReady)
                TextButton(
                  style: TextButton.styleFrom(foregroundColor: V.red),
                  onPressed: () {
                    Navigator.pop(ctx);
                    data.assignCourier(v.id, null, label: l.t('Снять доставщика: заказ № {0}', [v.o['number']]));
                  },
                  child: Text(l.t('Снять доставщика')),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final v = data.findOrder(widget.id);
    if (v == null) {
      return SupplierPage(
        child: Column(
          children: [
            VHeader(l.t('Заказ')),
            const Expanded(
              child: Center(child: CircularProgressIndicator(color: V.violet)),
            ),
          ],
        ),
      );
    }
    final o = v.o;
    final full = data.orderDetails[widget.id];
    final items = ((full?['items'] as List?) ?? []).cast<Map>();
    final events = ((full?['events'] as List?) ?? []).cast<Map>();
    final pay = full?['payment'] as Map?;
    final receipt = full?['receipt'] as Map?;
    final phone = '${full?['contactPhone'] ?? v.shop['phone'] ?? ''}';
    final n = o['number'];

    final shopDebt = o['shopDebt'] as Map?;
    final balance = ((pay?['balance'] ?? shopDebt?['balance']) as num?) ?? 0;
    final overdueDays = ((pay?['overdueDays'] ?? shopDebt?['overdueDays']) as num?) ?? 0;
    final overdueAmount = ((pay?['overdueAmount'] ?? shopDebt?['overdueAmount']) as num?) ?? balance;
    final required = (pay?['required'] as num?) ?? 0;
    final overLimit = ((pay?['overLimit'] ?? o['overLimit']) as num?) ?? 0;
    const label = TextStyle(color: G.g500, fontSize: 13, height: 1.5);
    const value = TextStyle(color: G.g900, fontSize: 14, height: 1.5);
    // Одно главное действие и одна отмена — всегда внизу экрана, рядом
    (String, IconData, VoidCallback)? primary;
    if (v.canAccept) {
      primary = (l.t('Принять заказ'), LucideIcons.check, () => _status(v, 'accept'));
    } else if (v.canReady) {
      primary = (l.t('Заказ собран'), LucideIcons.packageCheck, () => _status(v, 'ready'));
    } else if (v.canAssign) {
      primary = (v.courier == null ? l.t('Выбрать доставщика') : l.t('Сменить доставщика'), LucideIcons.truck, () => _pickCourier(v));
    }
    (String, VoidCallback)? refuse;
    if (v.canReject) {
      refuse = (l.t('Отклонить'), () => _status(v, 'reject', needReason: true, title: l.t('Отклонить заказ')));
    } else if (v.canCancel) {
      refuse = (l.t('Отменить'), () => _status(v, 'cancel', needReason: true, title: l.t('Отменить заказ')));
    }
    // Что сейчас происходит с заказом и что нужно сделать — простыми словами
    final (IconData stepIcon, String stepTitle, String stepText, Color stepFg, Color stepBg) = switch (v.status) {
      'PLACED' => (LucideIcons.bellRing, l.t('Новый заказ'), l.t('Посмотрите товары и нажмите «Принять заказ» внизу.'), V.violet, V.violetBg),
      'ACCEPTED' || 'ASSEMBLING' => (LucideIcons.packageOpen, l.t('Соберите заказ'), l.t('Когда всё собрано, нажмите «Заказ собран» внизу.'), const Color(0xFFB45309), const Color(0xFFFFFBEB)),
      'READY' =>
        v.courier == null
            ? (LucideIcons.truck, l.t('Заказ собран, нужен доставщик'), l.t('Нажмите «Выбрать доставщика» внизу.'), const Color(0xFF1D4ED8), const Color(0xFFEFF6FF))
            : (LucideIcons.truck, l.t('Ждёт доставщика'), '${v.courier!['name']}', const Color(0xFF1D4ED8), const Color(0xFFEFF6FF)),
      'ASSIGNED' => (LucideIcons.truck, l.t('Передан доставщику'), '${v.courier?['name'] ?? ''}', const Color(0xFF1D4ED8), const Color(0xFFEFF6FF)),
      'IN_TRANSIT' => (LucideIcons.navigation, l.t('Доставщик везёт заказ'), '${v.courier?['name'] ?? ''}', const Color(0xFF1D4ED8), const Color(0xFFEFF6FF)),
      'DELIVERY_PROBLEM' => (LucideIcons.triangleAlert, l.t('Проблема при доставке'), l.t('Решите ниже, что делать с заказом.'), const Color(0xFFB91C1C), const Color(0xFFFEF2F2)),
      'NEEDS_CONFIRMATION' => (LucideIcons.triangleAlert, l.t('Магазин просит отменить заказ'), l.t('Решите ниже: отменить или нет.'), const Color(0xFFB91C1C), const Color(0xFFFEF2F2)),
      'COMPLETED' || 'PARTIALLY_ACCEPTED' || 'DELIVERED' => (LucideIcons.circleCheck, orderStatusText(l, v), l.t('Заказ доставлен, делать ничего не нужно.'), const Color(0xFF047857), const Color(0xFFECFDF5)),
      _ => (LucideIcons.circleX, orderStatusText(l, v), '${full?['cancelReason'] ?? ''}', G.g600, G.g100),
    };
    final stepAt = switch (v.status) {
      'PLACED' => 0,
      'ACCEPTED' || 'ASSEMBLING' => 1,
      'READY' || 'ASSIGNED' => 2,
      'IN_TRANSIT' || 'DELIVERY_PROBLEM' || 'NEEDS_CONFIRMATION' => 3,
      'COMPLETED' || 'PARTIALLY_ACCEPTED' || 'DELIVERED' => 4,
      _ => -1,
    };
    Widget def(String k, Widget val, {bool last = false}) => Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        border: last ? null : const Border(bottom: BorderSide(color: G.g100)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(k, style: label),
          val,
        ],
      ),
    );
    final shopStatus = '${v.shop['status'] ?? ''}';

    return SupplierPage(
      bottom: primary == null && refuse == null
          ? null
          : Theme(
              data: supplierTheme(),
              child: Container(
                decoration: const BoxDecoration(
                  color: Colors.white,
                  border: Border(top: BorderSide(color: G.g200)),
                ),
                child: SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                    child: Row(
                      children: [
                        if (refuse != null)
                          Expanded(
                            flex: primary == null ? 1 : 3,
                            child: OutlinedButton(
                              style: OutlinedButton.styleFrom(
                                foregroundColor: const Color(0xFFDC2626),
                                side: const BorderSide(color: Color(0xFFFECACA)),
                                minimumSize: const Size.fromHeight(54),
                                padding: const EdgeInsets.symmetric(horizontal: 6),
                              ),
                              onPressed: refuse.$2,
                              child: Text(refuse.$1, maxLines: 1, softWrap: false),
                            ),
                          ),
                        if (refuse != null && primary != null) const SizedBox(width: 10),
                        if (primary != null)
                          Expanded(
                            flex: 7,
                            child: FilledButton.icon(onPressed: primary.$3, icon: Icon(primary.$2, size: 20), label: Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: Text(primary.$1, maxLines: 1, softWrap: false)))),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
      child: Column(
        children: [
          const SupplierHeader(),
          Expanded(
            child: RefreshIndicator(
              color: V.violet,
              onRefresh: () => data.order(widget.id),
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 18, 16, 28),
                children: [
                  Row(
                    children: [
                      InkWell(
                        onTap: () => Navigator.pop(context),
                        borderRadius: BorderRadius.circular(8),
                        child: Semantics(
                          button: true,
                          label: l.t('Назад'),
                          child: const Padding(
                            padding: EdgeInsets.fromLTRB(0, 4, 8, 4),
                            child: Icon(LucideIcons.chevronLeft, size: 24, color: G.g700),
                          ),
                        ),
                      ),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l.t('Заказ №{0}', [n]),
                              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: G.g900, height: 1.2),
                            ),
                            Text(dateTime(o['placedAt'] as String?).replaceFirst(' ', ', '), style: const TextStyle(color: G.g500, fontSize: 13)),
                          ],
                        ),
                      ),
                      StatusChip(v.status, orderStatusText(l, v), badge: true),
                    ],
                  ),
                  const SizedBox(height: 16),
                  _gap(
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(color: stepBg, borderRadius: BorderRadius.circular(20)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                width: 44,
                                height: 44,
                                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
                                child: Icon(stepIcon, size: 22, color: stepFg),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      stepTitle,
                                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: stepFg, height: 1.25),
                                    ),
                                    if (stepText.isNotEmpty)
                                      Padding(
                                        padding: const EdgeInsets.only(top: 2),
                                        child: Text(stepText, style: const TextStyle(fontSize: 14, color: G.g700, height: 1.4)),
                                      ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          if (stepAt >= 0) ...[
                            const SizedBox(height: 14),
                            Row(
                              children: [
                                for (var i = 0; i < 4; i++) ...[
                                  if (i > 0) const SizedBox(width: 4),
                                  Expanded(
                                    child: Container(
                                      height: 5,
                                      decoration: BoxDecoration(color: i < stepAt || stepAt == 4 ? stepFg : (i == stepAt ? stepFg.withValues(alpha: 0.45) : Colors.white), borderRadius: BorderRadius.circular(99)),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                            const SizedBox(height: 6),
                            Row(
                              children: [
                                for (final (i, t) in [l.t('Принять'), l.t('Собрать'), l.t('Доставщик'), l.t('Доставка')].indexed)
                                  Expanded(
                                    child: Text(
                                      t,
                                      textAlign: i == 0 ? TextAlign.left : (i == 3 ? TextAlign.right : TextAlign.center),
                                      style: TextStyle(fontSize: 11, fontWeight: i == stepAt ? FontWeight.w700 : FontWeight.w400, color: i == stepAt ? stepFg : G.g500),
                                    ),
                                  ),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  if (v.waiting) _gap(Note.waiting(l.t('Ждёт отправки. Отправим, когда появится связь'))),
                  if (v.error != null) _gap(Note.error(v.error!)),
                  if ('${full?['comment'] ?? ''}'.isNotEmpty)
                    _gap(
                      Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEFCE8),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0xFFFEF08A)),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: IntrinsicHeight(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Container(width: 4, color: const Color(0xFFFACC15)),
                              Expanded(
                                child: Padding(
                                  padding: const EdgeInsets.all(12),
                                  child: Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      const Padding(
                                        padding: EdgeInsets.only(top: 2),
                                        child: Icon(LucideIcons.messageSquareText, size: 20, color: Color(0xFFA16207)),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              l.t('Комментарий магазина').toUpperCase(),
                                              style: const TextStyle(color: Color(0xFFA16207), fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: 0.3),
                                            ),
                                            Text(
                                              '${full!['comment']}',
                                              style: const TextStyle(color: G.g900, fontSize: 15, fontWeight: FontWeight.w500, height: 1.4),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  if (!v.closed && overdueDays > 0)
                    _gap(
                      _Alert(
                        required > 0
                            ? l.t('У магазина просрочен долг {0} сум ({1} дн.). Заказ нужно получить полностью: {2} сум.', [money(overdueAmount), overdueDays, money(required)])
                            : l.t('У магазина просрочен долг {0} сум ({1} дн.).', [money(overdueAmount), overdueDays]),
                      ),
                    )
                  else if (!v.closed && overLimit > 0)
                    _gap(_Alert(l.t('Выше кредита: получить при доставке {0} сум', [money(overLimit)])))
                  else if (!v.closed && balance < 0)
                    _gap(_Alert(l.t('На счёту {0} сум · спишется с заказа', [money(-balance)]), ok: true)),
                  if (v.canDecideCancel)
                    _gap(
                      _Decision(
                        color: V.red,
                        title: l.t('Магазин просит отменить заказ'),
                        text: '${full?['cancelRequestReason'] ?? ''}',
                        buttons: [
                          (l.t('Не отменять'), false, () => data.decideCancel(v.id, false, label: l.t('Не отменять заказ № {0}', [n]))),
                          (l.t('Отменить заказ'), true, () => data.decideCancel(v.id, true, label: l.t('Отменить заказ № {0}', [n]))),
                        ],
                      ),
                    ),
                  if (v.canResolveProblem)
                    _gap(
                      _Decision(
                        color: V.red,
                        title: l.t('Проблема при доставке'),
                        text: [if (full?['problemReason'] != null) l.t(_problemRu['${full!['problemReason']}'] ?? '${full['problemReason']}'), if ('${full?['problemNote'] ?? ''}'.isNotEmpty) '${full!['problemNote']}'].join(': '),
                        buttons: [
                          (l.t('Везти дальше'), true, () => data.resolveProblem(v.id, 'continue', label: l.t('Везти дальше: заказ № {0}', [n]))),
                          (l.t('Вернуть в «Готов»'), false, () => data.resolveProblem(v.id, 'back_to_ready', label: l.t('Вернуть в «Готов»: заказ № {0}', [n]))),
                          (l.t('Отменить заказ'), false, () => data.resolveProblem(v.id, 'cancel', label: l.t('Отменить заказ № {0}', [n]))),
                        ],
                      ),
                    ),
                  _gap(
                    VCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              InkWell(
                                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierShopScreen(id: v.shop['id'] as String))),
                                child: Text(
                                  '${v.shop['name']}',
                                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: G.g900),
                                ),
                              ),
                              if (shopStatus == 'VERIFIED') _Pill(l.t('Проверенный'), const Color(0xFF166534), const Color(0xFFDCFCE7)),
                              if (overdueDays > 0) _Pill(l.t('просрочено {0} дн.', [overdueDays]), const Color(0xFFB91C1C), const Color(0xFFFEF2F2), border: const Color(0xFFFECACA)),
                            ],
                          ),
                          const SizedBox(height: 6),
                          def(l.t('Адрес'), Text('${full?['deliveryAddress'] ?? v.shop['address'] ?? ''}', style: value)),
                          def(
                            l.t('Контакт'),
                            Text.rich(
                              TextSpan(
                                children: [
                                  if ('${full?['contactName'] ?? ''}'.isNotEmpty) TextSpan(text: '${full!['contactName']}, '),
                                  WidgetSpan(
                                    alignment: PlaceholderAlignment.baseline,
                                    baseline: TextBaseline.alphabetic,
                                    child: InkWell(
                                      onTap: phone.isEmpty ? null : () => launchUrl(Uri.parse('tel:$phone')),
                                      child: Text(formatPhone(phone), style: value.copyWith(color: V.violet)),
                                    ),
                                  ),
                                ],
                              ),
                              style: value,
                            ),
                          ),
                          if (o['deliveryDate'] != null) def(l.t('Дата доставки'), Text(dateShort('${o['deliveryDate']}', l.code), style: value)),
                          if (pay != null && !v.closed) def(l.t('К оплате при получении'), Text('${money(required)} ${l.t('сум')}', style: value)),
                          def(l.t('Оплата'), Text(o['paymentMethod'] == 'CARD' ? l.tc('Карта', 'pay') : l.t(_payRu['${o['paymentMethod']}'] ?? '${o['paymentMethod'] ?? ''}'), style: value), last: full?['deliveryLat'] == null && full?['commissionRate'] == null),
                          if (full?['commissionRate'] != null) def(l.t('Комиссия платформы'), Text('${qty(full!['commissionRate'] as num)}%', style: value), last: full['deliveryLat'] == null),
                          if (full?['deliveryLat'] != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: VLink(
                                '${l.t('Открыть на карте')} →',
                                () => launchUrl(Uri.parse('https://www.openstreetmap.org/?mlat=${full!['deliveryLat']}&mlon=${full['deliveryLng']}#map=17/${full['deliveryLat']}/${full['deliveryLng']}'), mode: LaunchMode.externalApplication),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  _gap(
                    VCard(
                      padding: EdgeInsets.zero,
                      child: Column(
                        children: [
                          if (full == null)
                            Padding(
                              padding: const EdgeInsets.all(16),
                              child: Text(l.t('Товары заказа загрузятся, когда появится связь'), style: const TextStyle(color: G.g500)),
                            )
                          else
                            for (final i in items)
                              Container(
                                padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                                decoration: const BoxDecoration(
                                  border: Border(bottom: BorderSide(color: G.g100)),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text('${i['name']}', style: const TextStyle(fontSize: 14, height: 1.4, color: G.g900)),
                                          Text(
                                            [
                                              i['kind'] == 'BONUS' ? '${qty(i['qty'] as num)} ${i['unitLabel']}' : '${qty(i['qty'] as num)} ${i['unitLabel']} × ${money(i['price'] as num)} ${l.t('сум')}',
                                              if (i['kind'] == 'BONUS') l.t('подарок'),
                                              if (i['kind'] == 'FORCED') l.t('добавил поставщик'),
                                              if (i['acceptedQty'] != null && i['acceptedQty'] != i['qty']) l.t('принято {0}', [qty(i['acceptedQty'] as num)]),
                                            ].join(' · '),
                                            style: const TextStyle(color: G.g500, fontSize: 12, height: 1.5),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Text('${money((i['lineTotal'] as num?) ?? 0)} ${l.t('сум')}', style: const TextStyle(fontSize: 14, color: G.g900)),
                                  ],
                                ),
                              ),
                          Padding(
                            padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    l.t('Итого'),
                                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15, color: G.g900),
                                  ),
                                ),
                                Text(
                                  '${money(v.total)} ${l.t('сум')}',
                                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15, color: G.g900),
                                ),
                              ],
                            ),
                          ),
                          if (receipt != null && receipt['receivedAmount'] != null)
                            Padding(
                              padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Text(l.t('Получено'), style: const TextStyle(color: G.g500, fontSize: 14)),
                                  ),
                                  Text(
                                    '${money(receipt['receivedAmount'] as num)} ${l.t('сум')}',
                                    style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF047857)),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  if (events.isNotEmpty)
                    _gap(
                      VCard(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l.t('История'),
                              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: G.g900),
                            ),
                            const SizedBox(height: 12),
                            Container(
                              decoration: const BoxDecoration(
                                border: Border(left: BorderSide(color: G.g200, width: 2)),
                              ),
                              padding: const EdgeInsets.only(left: 12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  for (final (idx, e) in events.take(12).indexed)
                                    Padding(
                                      padding: EdgeInsets.only(top: idx == 0 ? 0 : 12),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(l.srv(e['text']), style: const TextStyle(fontSize: 14, height: 1.3, color: G.g900)),
                                          if ('${e['comment'] ?? ''}'.isNotEmpty) Text(l.srv(e['comment']), style: const TextStyle(color: G.g600, fontSize: 13)),
                                          Text(
                                            '${dateTime(e['at'] as String?).replaceFirst(' ', ', ')}${e['userName'] != null ? ' · ${e['userName']}' : ''}${e['actor'] != null ? ' (${l.srv(e['actor'])})' : ''}',
                                            style: const TextStyle(color: G.g500, fontSize: 12, height: 1.5),
                                          ),
                                        ],
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 16), child: w);
}

const _problemRu = {'CLOSED': 'Магазин закрыт / нет на месте', 'NO_MONEY': 'Нет денег', 'REFUSED': 'Отказ от заказа', 'ADDRESS': 'Не нашёл адрес', 'OTHER': 'Другое'};

const _payRu = {'CASH': 'Наличные', 'TRANSFER': 'Безналичный расчёт', 'CARD': 'Карта', 'CREDIT': 'В долг'};

class _Pill extends StatelessWidget {
  const _Pill(this.text, this.fg, this.bg, {this.border});
  final String text;
  final Color fg, bg;
  final Color? border;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
    decoration: BoxDecoration(
      color: bg,
      borderRadius: BorderRadius.circular(99),
      border: border == null ? null : Border.all(color: border!),
    ),
    child: Text(
      text,
      style: TextStyle(color: fg, fontSize: 11, fontWeight: FontWeight.w600),
    ),
  );
}

/// Красная (или зелёная) рамка с предупреждением о деньгах магазина.
class _Alert extends StatelessWidget {
  const _Alert(this.text, {this.ok = false});
  final String text;
  final bool ok;
  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
    decoration: BoxDecoration(
      color: ok ? const Color(0xFFECFDF5) : const Color(0xFFFEF2F2),
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: ok ? const Color(0xFFA7F3D0) : const Color(0xFFFECACA)),
    ),
    child: Text(text, style: TextStyle(color: ok ? const Color(0xFF047857) : const Color(0xFFB91C1C), fontSize: 14, height: 1.45)),
  );
}

/// Карточка, где поставщик должен принять решение (запрос отмены, проблема доставки).
class _Decision extends StatelessWidget {
  const _Decision({required this.color, required this.title, required this.text, required this.buttons});
  final Color color;
  final String title, text;
  final List<(String, bool, VoidCallback)> buttons;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(color: V.redSoft, borderRadius: BorderRadius.circular(18)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.report_problem_outlined, color: color, size: 20),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                title,
                style: TextStyle(color: color, fontWeight: FontWeight.w800, fontSize: 15),
              ),
            ),
          ],
        ),
        if (text.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(text, style: const TextStyle(fontSize: 14, height: 1.3)),
          ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final b in buttons)
              b.$2
                  ? FilledButton(
                      style: FilledButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 16)),
                      onPressed: b.$3,
                      child: Text(b.$1, style: const TextStyle(fontSize: 14)),
                    )
                  : OutlinedButton(
                      style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), padding: const EdgeInsets.symmetric(horizontal: 16)),
                      onPressed: b.$3,
                      child: Text(b.$1, style: const TextStyle(fontSize: 14)),
                    ),
          ],
        ),
      ],
    ),
  );
}
