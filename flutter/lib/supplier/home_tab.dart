import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/session.dart';
import '../i18n.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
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
    final total = amt('overdue') + amt('due') + amt('prepay');
    final inWork = data.byStatus(const {'ACCEPTED', 'ASSEMBLING'}).length;
    final ready = data.byStatus(const {'READY'}).length;
    final low = data.lowStock.length;
    final todo = <(IconData, Color, String, int, VoidCallback)>[
      if (data.newCount > 0) (Icons.inventory_2_outlined, V.violet, l.t('Новые заказы ждут ответа'), data.newCount, () => shell.go(1, segment: 0)),
      if (data.attentionCount > 0) (Icons.report_problem_outlined, V.red, l.t('Заказы требуют решения'), data.attentionCount, () => shell.go(1, segment: 1)),
      if (ready > 0) (Icons.local_shipping_outlined, V.blue, l.t('Готовы, нужен доставщик'), ready, () => shell.go(1, segment: 2)),
      if (cnt('overdue') > 0) (Icons.warning_amber_rounded, V.red, l.t('Просроченные долги магазинов'), cnt('overdue'), () => shell.go(2)),
      if (low > 0) (Icons.warehouse_outlined, V.amber, l.t('Товары на исходе'), low, () => shell.go(3)),
    ];

    return RefreshIndicator(
      color: V.violet,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
        Container(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 56),
          decoration: const BoxDecoration(
            gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF5B21B6), Color(0xFF7C3AED)]),
            borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(12)),
                child: Text(Initials.letters('${sup?['name'] ?? ''}'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${sup?['name'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white70, fontSize: 12)),
                  Text(me.fullName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 16)),
                ]),
              ),
              if (data.syncing) const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white)),
            ]),
            const SizedBox(height: 22),
            Text(l.t('Выручка сегодня'), style: const TextStyle(color: Colors.white70, fontSize: 13)),
            const SizedBox(height: 2),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text.rich(TextSpan(children: [
                TextSpan(text: money((data.today?['turnover'] as num?) ?? 0), style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w800)),
                TextSpan(text: ' ${l.t('сум')}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
              ]), style: const TextStyle(color: Colors.white)),
            ),
            const SizedBox(height: 4),
            Text(l.t('Получено заказов: {0}', [data.today?['orders'] ?? 0]), style: const TextStyle(color: Colors.white70, fontSize: 13)),
          ]),
        ),
        Transform.translate(
          offset: const Offset(0, -40),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(children: [
              _kpi(Icons.inventory_2_outlined, data.newCount, l.t('Новые заказы'), () => shell.go(1, segment: 0)),
              const SizedBox(width: 8),
              _kpi(Icons.category_outlined, inWork, l.t('В работе'), () => shell.go(1, segment: 1)),
              const SizedBox(width: 8),
              _kpi(Icons.local_shipping_outlined, ready, l.t('Ждут доставщика'), () => shell.go(1, segment: 2)),
            ]),
          ),
        ),
        Transform.translate(
          offset: const Offset(0, -28),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SectionLabel(l.t('Расчёты с магазинами'), trailing: TextButton(onPressed: () => shell.go(2), child: Text(l.t('Все')))),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: VCard(
                onTap: () => shell.go(2),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('Магазины должны'), style: const TextStyle(color: V.muted, fontSize: 13)),
                  Text.rich(TextSpan(children: [
                    TextSpan(text: money((sum['owed'] as num?) ?? 0), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
                    TextSpan(text: ' ${l.t('сум')}', style: const TextStyle(fontSize: 13, color: V.muted)),
                  ])),
                  const SizedBox(height: 10),
                  if (total > 0)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: Row(children: [
                        for (final (k, c) in const [('overdue', V.red), ('due', Color(0xFFF59E0B)), ('prepay', V.green)])
                          if (amt(k) > 0) Expanded(flex: (amt(k) / total * 1000).round().clamp(1, 1000), child: Container(height: 8, color: c, margin: const EdgeInsets.only(right: 2))),
                      ]),
                    ),
                  const SizedBox(height: 10),
                  _debtRow(l, V.red, l.t('Просрочено'), cnt('overdue'), amt('overdue')),
                  _debtRow(l, const Color(0xFFF59E0B), l.t('Долг в срок'), cnt('due'), amt('due')),
                  _debtRow(l, V.green, l.t('Переплата'), cnt('prepay'), amt('prepay')),
                ]),
              ),
            ),
            SectionLabel(l.t('Сделать сейчас')),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: VCard(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: todo.isEmpty
                    ? Padding(
                        padding: const EdgeInsets.all(16),
                        child: Row(children: [
                          const Icon(Icons.task_alt_rounded, color: V.green),
                          const SizedBox(width: 10),
                          Expanded(child: Text(l.t('Срочных дел нет'), style: const TextStyle(fontWeight: FontWeight.w600))),
                        ]),
                      )
                    : Column(children: [
                        for (final t in todo)
                          ListTile(
                            onTap: t.$5,
                            leading: Container(width: 38, height: 38, decoration: BoxDecoration(color: t.$2.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(10)), child: Icon(t.$1, size: 20, color: t.$2)),
                            title: Text(t.$3, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(color: t.$2.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(99)),
                                child: Text('${t.$4}', style: TextStyle(color: t.$2, fontWeight: FontWeight.w800, fontSize: 13)),
                              ),
                              const Icon(Icons.chevron_right_rounded, color: V.muted),
                            ]),
                          ),
                      ]),
              ),
            ),
            if (data.blocked != null) Padding(padding: const EdgeInsets.fromLTRB(12, 12, 12, 0), child: Note.error(data.blocked!)),
          ]),
        ),
      ]),
    );
  }

  Widget _kpi(IconData icon, int value, String label, VoidCallback onTap) => Expanded(
        child: Material(
          color: Colors.white,
          elevation: 2,
          shadowColor: const Color(0x331C1830),
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(width: 30, height: 30, decoration: BoxDecoration(color: V.violetSoft, borderRadius: BorderRadius.circular(9)), child: Icon(icon, size: 17, color: V.violet)),
                const SizedBox(height: 10),
                Text('$value', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: value > 0 ? V.violet : V.ink, height: 1)),
                const SizedBox(height: 4),
                SizedBox(height: 30, child: Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: V.muted, height: 1.2))),
              ]),
            ),
          ),
        ),
      );

  Widget _debtRow(Lang l, Color c, String label, int shops, num amount) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [
          Container(width: 10, height: 10, decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(3))),
          const SizedBox(width: 10),
          Expanded(child: Text(label, style: const TextStyle(fontSize: 14))),
          Text(l.t('{0} маг.', [shops]), style: const TextStyle(color: V.muted, fontSize: 12)),
          const SizedBox(width: 10),
          Text('${money(amount)} ${l.t('сум')}', style: TextStyle(color: c == V.green ? V.green : (c == V.red ? V.red : V.amber), fontWeight: FontWeight.w700, fontSize: 14)),
        ]),
      );
}
