import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/session.dart';
import '../i18n.dart';
import '../ui/format.dart';
import 'supplier_data.dart';
import 'supplier_shell.dart';
import 'ui.dart';

/// Главная поставщика: выручка за сегодня, заказы по этапам, расчёты с магазинами, что сделать сейчас.
class HomeTab extends StatelessWidget {
  const HomeTab({super.key});

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final me = context.watch<Session>().me!;
    final sup = me.activeSupplier;
    final shell = SupplierShell.of(context);
    final sum = data.shopsSummary;
    num amt(String k) => ((sum[k] as Map?)?['amount'] as num?) ?? 0;
    int cnt(String k) => (((sum[k] as Map?)?['shops'] as num?) ?? 0).toInt();
    final toPack = data.byStatus(const {'ACCEPTED', 'ASSEMBLING'}).length;
    final needCourier = data.active.where((v) => v.status == 'READY' && v.courier == null).length;
    final onRoad = data.byStatus(const {'ASSIGNED', 'IN_TRANSIT'}).length;
    final low = data.lowStock.length;
    // Только то, что требует действия прямо сейчас. Каждая строка ведёт туда, где это делается.
    final todo = <(IconData, Color, Color, String, String, int, VoidCallback)>[
      if (data.newCount > 0) (LucideIcons.bellRing, V.violet, V.violetBg, l.t('Новые заказы'), l.t('Принять или отклонить'), data.newCount, () => shell.go(1, segment: 0)),
      if (toPack > 0) (LucideIcons.packageOpen, const Color(0xFFB45309), const Color(0xFFFFFBEB), l.t('Собрать заказы'), l.t('Собрать и отметить «Заказ собран»'), toPack, () => shell.go(1, segment: 1)),
      if (needCourier > 0) (LucideIcons.truck, const Color(0xFF1D4ED8), const Color(0xFFEFF6FF), l.t('Нужен доставщик'), l.t('Выбрать, кто повезёт'), needCourier, () => shell.go(1, segment: 1)),
      if (data.attentionCount > 0) (LucideIcons.triangleAlert, const Color(0xFFB91C1C), const Color(0xFFFEF2F2), l.t('Проблемы с заказами'), l.t('Открыть и решить'), data.attentionCount, () => shell.go(1, segment: 2)),
      if (cnt('overdue') > 0) (LucideIcons.wallet, const Color(0xFFB91C1C), const Color(0xFFFEF2F2), l.t('Просроченные долги'), '${money(amt('overdue'))} ${l.t('сум')}', cnt('overdue'), () => shell.go(2)),
      if (low > 0) (LucideIcons.boxes, const Color(0xFFB45309), const Color(0xFFFFFBEB), l.t('Товары заканчиваются'), l.t('Пополнить склад'), low, () => shell.go(3)),
    ];
    Widget fact(String k, String v, VoidCallback f) => Expanded(
          child: VCard(
            onTap: f,
            padding: const EdgeInsets.all(14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(k, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: G.g500, fontSize: 12.5)),
              const SizedBox(height: 4),
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(v, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: G.g900))),
            ]),
          ),
        );

    return RefreshIndicator(
      color: V.violet,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.fromLTRB(16, 16, 16, supplierNavGap(context)), children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${sup?['name'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: G.g900, height: 1.25)),
              Text(me.fullName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: G.g500, fontSize: 14)),
            ]),
          ),
          if (data.syncing) const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: V.violet)),
        ]),
        const SizedBox(height: 18),
        Text(l.t('Что сделать сейчас'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: G.g900)),
        const SizedBox(height: 10),
        if (todo.isEmpty)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: const Color(0xFFECFDF5), borderRadius: BorderRadius.circular(20)),
            child: Row(children: [
              const Icon(LucideIcons.circleCheck, color: Color(0xFF047857), size: 26),
              const SizedBox(width: 12),
              Expanded(child: Text(l.t('Всё сделано. Новых заказов и задач нет.'), style: const TextStyle(color: Color(0xFF047857), fontSize: 15, fontWeight: FontWeight.w600, height: 1.35))),
            ]),
          ),
        for (final t in todo)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Material(
              color: t.$3,
              borderRadius: BorderRadius.circular(20),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: t.$7,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(children: [
                    Container(width: 48, height: 48, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)), child: Icon(t.$1, size: 24, color: t.$2)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(t.$4, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: t.$2, height: 1.25)),
                        Text(t.$5, style: const TextStyle(fontSize: 13.5, color: G.g700, height: 1.35)),
                      ]),
                    ),
                    Container(
                      constraints: const BoxConstraints(minWidth: 36),
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: t.$2, borderRadius: BorderRadius.circular(99)),
                      child: Text('${t.$6}', style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w700)),
                    ),
                    const SizedBox(width: 6),
                    Icon(LucideIcons.chevronRight, size: 18, color: t.$2),
                  ]),
                ),
              ),
            ),
          ),
        const SizedBox(height: 14),
        Text(l.t('Сегодня'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: G.g900)),
        const SizedBox(height: 10),
        Row(children: [
          fact(l.t('Выручка'), '${money((data.today?['turnover'] as num?) ?? 0)} ${l.t('сум')}', () => shell.go(1, segment: 3)),
          const SizedBox(width: 10),
          fact(l.t('Сейчас в пути'), l.t('{0} заказов', [onRoad]), () => shell.go(1, segment: 2)),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          fact(l.t('Магазины должны'), '${money((sum['owed'] as num?) ?? 0)} ${l.t('сум')}', () => shell.go(2)),
          const SizedBox(width: 10),
          fact(l.t('Получено заказов'), '${data.today?['orders'] ?? 0}', () => shell.go(1, segment: 3)),
        ]),
      ]),
    );
  }
}
