import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'order_screen.dart';
import 'supplier_data.dart';
import 'supplier_shell.dart';
import 'ui.dart';

const _statusRu = {
  'PLACED': 'Новый',
  'ACCEPTED': 'Принят',
  'ASSEMBLING': 'Собирается',
  'READY': 'Готов',
  'ASSIGNED': 'У доставщика',
  'IN_TRANSIT': 'В пути',
  'REJECTED': 'Отклонён',
  'CANCELLED_BY_SUPPLIER': 'Отменён',
  'CANCELLED_BY_SHOP': 'Отменён магазином',
  'COMPLETED': 'Завершён',
  'PARTIALLY_ACCEPTED': 'Частично принят',
  'NOT_DELIVERED': 'Не доставлен',
  'NEEDS_CONFIRMATION': 'Просят отменить',
  'DELIVERY_PROBLEM': 'Проблема',
};

/// Короткий статус для плашки (с учётом решений, которые ещё не отправлены).
String orderStatusText(Lang l, OrderView v) => v.localStatus == null && v.o['statusText'] != null ? l.srv(v.o['statusText']) : (_statusRu.containsKey(v.status) ? l.t(_statusRu[v.status]!) : '${v.o['statusText']}');

void openSupplierOrder(BuildContext context, String id) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierOrderScreen(id: id)));

/// Заказы поставщика, как на сайте: «Новые · В работе · Готовы · Все». Список хранится на телефоне.
class OrdersTab extends StatefulWidget {
  const OrdersTab({super.key});
  @override
  State<OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends State<OrdersTab> {
  final _q = TextEditingController();

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final seg = SupplierShell.of(context).ordersSegment;
    final base = context.read<ApiClient>().baseUrl;
    void site(String path) => launchUrl(Uri.parse('$base$path'), mode: LaunchMode.externalApplication);
    return ValueListenableBuilder<int>(
      valueListenable: seg,
      builder: (context, index, _) {
        final fresh = data.byStatus(const {'PLACED'});
        final work = data.byStatus(const {'ACCEPTED', 'ASSEMBLING', 'READY'});
        final road = data.byStatus(const {'ASSIGNED', 'IN_TRANSIT', 'DELIVERY_PROBLEM', 'NEEDS_CONFIRMATION'});
        final all = [...data.active, ...data.closed.map(data.view)];
        var list = [fresh, work, road, all][index];
        final q = _q.text.trim().toLowerCase().replaceFirst('№', '');
        if (q.isNotEmpty) list = list.where((v) => '${v.o['number']}'.contains(q) || '${v.shop['name']}'.toLowerCase().contains(q)).toList();
        return RefreshIndicator(
          color: V.violet,
          onRefresh: data.sync,
          child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
            VTitle(
              l.t('Заказы'),
              trailing: Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  VLink(l.t('Лист сборки'), () => site('/documents/supplier/picking')),
                  const SizedBox(width: 12),
                  VLink(l.t('Скачать в Excel'), () => site('/api/export/supplier/orders?status=${const ['PLACED', 'active', 'active', ''][index]}'), icon: LucideIcons.download),
                ]),
              ),
            ),
            Segments(
              index: index,
              onTap: (i) => seg.value = i,
              items: [(l.t('Новые'), fresh.length), (l.t('Собрать'), work.length), (l.t('В пути'), road.length), (l.t('Все'), 0)],
            ),
            VSearch(controller: _q, hint: l.t('Номер или магазин'), onChanged: (_) => setState(() {})),
            if (list.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: VCard(padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 16), child: Center(child: Text(l.t('Заказов не найдено'), style: const TextStyle(color: G.g500, fontSize: 14)))),
              )
            else
              for (final v in list) Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 10), child: VCard(padding: EdgeInsets.zero, child: OrderRow(v: v))),
          ]),
        );
      },
    );
  }
}

/// Пометка о деньгах магазина под заказом: просрочка, долг, переплата.
Widget? debtNote(Lang l, J o) {
  final d = o['shopDebt'] as Map?;
  final over = (o['overLimit'] as num?) ?? 0;
  if (d == null) return null;
  final balance = (d['balance'] as num?) ?? 0;
  final overdueDays = (d['overdueDays'] as num?) ?? 0;
  if (overdueDays > 0) return Note.error(l.t('Долг просрочен {0} дн. · только с оплатой', [overdueDays]));
  if (over > 0) return Note.error(l.t('Выше кредита: получить при доставке {0} сум', [money(over)]));
  if (balance > 0) return Note(l.t('Долг магазина {0} сум', [money(balance)]), icon: Icons.schedule_rounded, fg: V.amber, bg: V.amberSoft);
  if (balance < 0) return Note.ok(l.t('На счёту {0} сум · спишется с заказа', [money(-balance)]));
  return null;
}

/// Красная или жёлтая рамка с долгом магазина, как DebtFlag на сайте.
class DebtFlag extends StatelessWidget {
  const DebtFlag(this.text, {super.key, this.tone = 'overdue'});
  final String text, tone;
  @override
  Widget build(BuildContext context) {
    final (fg, bg, br) = switch (tone) {
      'overdue' => (const Color(0xFFB91C1C), const Color(0xFFFEF2F2), const Color(0xFFFECACA)),
      'prepay' => (const Color(0xFF047857), const Color(0xFFECFDF5), const Color(0xFFA7F3D0)),
      _ => (const Color(0xFFB45309), const Color(0xFFFFFBEB), const Color(0xFFFDE68A)),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8), border: Border.all(color: br)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(tone == 'overdue' ? LucideIcons.triangleAlert : (tone == 'prepay' ? LucideIcons.wallet : LucideIcons.clock), size: 14, color: fg),
        const SizedBox(width: 6),
        Flexible(child: Text(text, style: TextStyle(color: fg, fontSize: 12, fontWeight: FontWeight.w600, height: 1.35))),
      ]),
    );
  }
}

/// Строка заказа в общем списке, как на сайте.
class OrderRow extends StatelessWidget {
  const OrderRow({super.key, required this.v});
  final OrderView v;

  @override
  Widget build(BuildContext context) {
    final l = context.watch<Lang>();
    final o = v.o;
    final d = o['shopDebt'] as Map?;
    final over = (o['overLimit'] as num?) ?? 0;
    final balance = (d?['balance'] as num?) ?? 0;
    final overdueDays = (d?['overdueDays'] as num?) ?? 0;
    const sub = TextStyle(color: G.g500, fontSize: 12, height: 1.5);
    Widget? flag;
    if (v.status == 'PLACED' && d != null) {
      if (overdueDays > 0) {
        flag = DebtFlag(l.t('Долг {0} сум просрочен на {1} дн. · только с оплатой', [money((d['overdueAmount'] as num?) ?? balance), overdueDays]));
      } else if (balance > 0) {
        flag = DebtFlag(l.t('Долг магазина {0} сум', [money(balance)]), tone: 'due');
      } else if (balance < 0) {
        flag = DebtFlag(l.t('На счёту {0} сум · спишется с заказа', [money(-balance)]), tone: 'prepay');
      }
    }
    final data = context.read<SupplierData>();
    // Главное действие прямо в списке: принять или отметить собранным в одно касание
    final (String, IconData, VoidCallback, bool)? quick = v.canAccept
        ? (l.t('Принять заказ'), LucideIcons.check, () => data.setStatus(v.id, 'accept', label: l.t('Принять заказ № {0}', [o['number']])), true)
        : v.canReady
            ? (l.t('Заказ собран'), LucideIcons.packageCheck, () => data.setStatus(v.id, 'ready', label: l.t('Готов: заказ № {0}', [o['number']])), true)
            : (v.canAssign && v.courier == null)
                ? (l.t('Выбрать доставщика'), LucideIcons.truck, () => openSupplierOrder(context, v.id), true)
                : (v.canResolveProblem || v.canDecideCancel)
                    ? (l.t('Открыть и решить'), LucideIcons.triangleAlert, () => openSupplierOrder(context, v.id), false)
                    : null;
    return InkWell(
      onTap: () => openSupplierOrder(context, v.id),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(child: Text('№${o['number']} · ${v.shop['name']}', style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15, height: 1.5, color: G.g900))),
            const SizedBox(width: 8),
            Padding(padding: const EdgeInsets.only(top: 2), child: StatusChip(v.status, orderStatusText(l, v), badge: true)),
          ]),
          Text('${dateTime(o['placedAt'] as String?).replaceFirst(' ', ', ')} · ${money(v.total)} ${l.t('сум')}', style: sub),
          Wrap(spacing: 12, children: [
            if (o['deliveryDate'] != null) Text(l.t('доставка {0}', [dateShort(o['deliveryDate'] as String?, l.code)]), style: sub),
            if (v.courier != null) Text('${v.courier!['name']}', style: sub),
            if (over > 0 && !v.closed) Text(l.t('выше лимита на {0} сум', [money(over)]), style: sub.copyWith(color: const Color(0xFFDC2626), fontWeight: FontWeight.w500)),
          ]),
          if (flag != null) Padding(padding: const EdgeInsets.only(top: 6), child: flag),
          if ('${o['comment'] ?? ''}'.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(color: const Color(0xFFFEFCE8), borderRadius: BorderRadius.circular(99), border: Border.all(color: const Color(0xFFFDE047))),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(LucideIcons.messageSquareText, size: 13, color: Color(0xFF854D0E)),
                  const SizedBox(width: 5),
                  Flexible(child: Text('${o['comment']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFF854D0E)))),
                ]),
              ),
            ),
          if (v.waiting) Padding(padding: const EdgeInsets.only(top: 8), child: Note.waiting(l.t('Ждёт отправки. Отправим, когда появится связь'))),
          if (v.error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Note.error(v.error!)),
          if (quick != null && !v.waiting)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: quick.$4 ? V.violet : V.violetBg,
                  foregroundColor: quick.$4 ? Colors.white : V.violet,
                  minimumSize: const Size.fromHeight(46),
                  textStyle: const TextStyle(fontFamily: sans, fontSize: 15, fontWeight: FontWeight.w600),
                ),
                onPressed: quick.$3,
                icon: Icon(quick.$2, size: 18),
                label: Text(quick.$1),
              ),
            ),
        ]),
      ),
    );
  }
}
