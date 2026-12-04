import 'package:lucide_icons_flutter/lucide_icons.dart';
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
    final inWork = data.byStatus(const {'ACCEPTED', 'ASSEMBLING', 'ASSIGNED', 'IN_TRANSIT'}).length;
    final ready = data.byStatus(const {'READY'}).length;
    final low = data.lowStock.length;
    final todo = <(IconData, Color, String, int, VoidCallback)>[
      if (data.newCount > 0) (LucideIcons.package, V.violet, l.t('Новые заказы ждут ответа'), data.newCount, () => shell.go(1, segment: 0)),
      if (data.attentionCount > 0) (LucideIcons.triangleAlert, V.red, l.t('Заказы требуют решения'), data.attentionCount, () => shell.go(1, segment: 1)),
      if (ready > 0) (LucideIcons.truck, V.blue, l.t('Готовы, нужен доставщик'), ready, () => shell.go(1, segment: 2)),
      if (cnt('overdue') > 0) (LucideIcons.wallet, V.red, l.t('Просроченные долги магазинов'), cnt('overdue'), () => shell.go(2)),
      if (low > 0) (LucideIcons.boxes, V.amber, l.t('Товары на исходе'), low, () => shell.go(3)),
    ];

    return RefreshIndicator(
      color: V.violet,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
        Container(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 64),
          decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF5B21B6), Color(0xFF7C3AED)])),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: const Color(0x2EFFFFFF), borderRadius: BorderRadius.circular(12)),
                child: Text(Initials.letters('${sup?['name'] ?? ''}'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 16)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${sup?['name'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 18, height: 1.25)),
                  Text('${me.fullName} · ${switch ('${sup?['role']}') { 'OWNER' => l.t('Владелец'), 'ADMIN' => l.t('Администратор'), _ => l.t('Сотрудник') }}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 14)),
                ]),
              ),
              if (data.syncing) const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white)),
            ]),
            const SizedBox(height: 24),
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('Выручка сегодня'), style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 14)),
                  const SizedBox(height: 2),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text.rich(TextSpan(children: [
                      TextSpan(text: money((data.today?['turnover'] as num?) ?? 0), style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w700, letterSpacing: -0.5)),
                      TextSpan(text: '  ${l.t('сум')}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: Color(0xCCFFFFFF))),
                    ]), style: const TextStyle(color: Colors.white)),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(color: const Color(0x29FFFFFF), borderRadius: BorderRadius.circular(99)),
                    child: Text(l.t('Получено заказов: {0}', [data.today?['orders'] ?? 0]), style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600)),
                  ),
                ]),
              ),
              const SizedBox(width: 12),
              const SizedBox(width: 112, height: 44, child: CustomPaint(painter: _Spark())),
            ]),
          ]),
        ),
        Transform.translate(
          offset: const Offset(0, -56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(children: [
              _kpi(LucideIcons.package, data.newCount, l.t('Новые заказы'), () => shell.go(1, segment: 0)),
              const SizedBox(width: 8),
              _kpi(LucideIcons.boxes, inWork, l.t('В работе'), () => shell.go(1, segment: 1)),
              const SizedBox(width: 8),
              _kpi(LucideIcons.truck, ready, l.t('Ждут доставщика'), () => shell.go(1, segment: 2)),
            ]),
          ),
        ),
        Transform.translate(
          offset: const Offset(0, -44),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SectionLabel(l.t('Расчёты с магазинами'), trailing: TextButton(onPressed: () => shell.go(2), child: Row(mainAxisSize: MainAxisSize.min, children: [Text(l.t('Все'), style: const TextStyle(fontWeight: FontWeight.w600)), const SizedBox(width: 2), const Icon(LucideIcons.chevronRight, size: 16)]))),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: VCard(
                onTap: () => shell.go(2),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.t('Магазины должны'), style: const TextStyle(color: V.muted, fontSize: 13)),
                  Text.rich(TextSpan(children: [
                    TextSpan(text: money((sum['owed'] as num?) ?? 0), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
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
              padding: const EdgeInsets.symmetric(horizontal: 16),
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
                            title: Text(t.$3, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15)),
                            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(color: t.$2.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(99)),
                                child: Text('${t.$4}', style: TextStyle(color: t.$2, fontWeight: FontWeight.w800, fontSize: 13)),
                              ),
                              const SizedBox(width: 12),
                              const Icon(LucideIcons.chevronRight, size: 16, color: Color(0xFFC4C2D0)),
                            ]),
                          ),
                      ]),
              ),
            ),
            if (data.blocked != null) Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0), child: Note.error(data.blocked!)),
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

/// Линия роста в шапке, как на сайте.
class _Spark extends CustomPainter {
  const _Spark();
  @override
  void paint(Canvas canvas, Size size) {
    final sx = size.width / 120, sy = size.height / 44;
    const pts = [(2.0, 36.0), (18.0, 30.0), (34.0, 33.0), (50.0, 22.0), (66.0, 26.0), (82.0, 14.0), (98.0, 18.0), (118.0, 6.0)];
    final line = Path()..moveTo(pts.first.$1 * sx, pts.first.$2 * sy);
    for (final p in pts.skip(1)) {
      line.lineTo(p.$1 * sx, p.$2 * sy);
    }
    final fill = Path.from(line)
      ..lineTo(118 * sx, 44 * sy)
      ..lineTo(2 * sx, 44 * sy)
      ..close();
    canvas.drawPath(fill, Paint()..color = const Color(0x24FFFFFF));
    canvas.drawPath(
        line,
        Paint()
          ..color = Colors.white
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.2
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
