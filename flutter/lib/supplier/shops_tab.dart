import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../core/phone.dart';
import '../i18n.dart';
import '../ui/format.dart';
import 'shop_screen.dart';
import 'supplier_data.dart';
import 'supplier_shell.dart';
import 'ui.dart';

/// Магазины и их долги: сначала просроченные, потом долг в срок, потом переплата.
class ShopsTab extends StatefulWidget {
  const ShopsTab({super.key});
  @override
  State<ShopsTab> createState() => _ShopsTabState();
}

class _ShopsTabState extends State<ShopsTab> {
  String _filter = 'all';
  final _q = TextEditingController();

  @override
  Widget build(BuildContext context) {
    final data = context.watch<SupplierData>();
    final l = context.watch<Lang>();
    final sum = data.shopsSummary;
    num amt(String k) => ((sum[k] as Map?)?['amount'] as num?) ?? 0;
    int cnt(String k) => (((sum[k] as Map?)?['shops'] as num?) ?? 0).toInt();
    final q = _q.text.trim().toLowerCase();
    final list = data.shops.where((s) => (_filter == 'all' || s['tone'] == _filter) && (q.isEmpty || '${s['name']}'.toLowerCase().contains(q))).toList();
    final base = context.read<ApiClient>().baseUrl;
    return RefreshIndicator(
      color: V.violet,
      onRefresh: data.sync,
      child: ListView(padding: EdgeInsets.only(bottom: supplierNavGap(context)), children: [
        VTitle(
          l.t('Магазины и долги'),
          sub: l.t('Магазины должны: {0} сум', [money((sum['owed'] as num?) ?? 0)]),
          trailing: Padding(
            padding: const EdgeInsets.only(top: 4),
            child: VLink(l.t('Скачать в Excel'), () => launchUrl(Uri.parse('$base/api/export/supplier/shops'), mode: LaunchMode.externalApplication), icon: LucideIcons.download),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _tile(l, 'overdue', LucideIcons.triangleAlert, l.t('Просрочено'), amt('overdue'), cnt('overdue')),
              const SizedBox(width: 8),
              _tile(l, 'due', LucideIcons.clock, l.t('Долг в срок'), amt('due'), cnt('due')),
              const SizedBox(width: 8),
              _tile(l, 'prepay', LucideIcons.wallet, l.t('Переплата'), amt('prepay'), cnt('prepay')),
            ]),
          ),
        ),
        SizedBox(
          height: 60,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 12, 16, 8), children: [
            for (final (k, label, dot) in [
              ('all', l.t('Все'), null),
              ('overdue', l.t('Просрочено'), const Color(0xFFDC2626)),
              ('due', l.t('Долг в срок'), const Color(0xFFF59E0B)),
              ('prepay', l.t('Переплата'), const Color(0xFF10B981)),
              ('none', l.t('Долга нет'), G.g400),
            ])
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: GestureDetector(
                  onTap: () => setState(() => _filter = k),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: _filter == k ? V.violet : Colors.white,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: _filter == k ? V.violet : G.g200),
                      boxShadow: _filter == k ? const [BoxShadow(color: Color(0x406D28D9), blurRadius: 10, offset: Offset(0, 4))] : null,
                    ),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      if (dot != null) ...[Container(width: 8, height: 8, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)), const SizedBox(width: 8)],
                      Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: _filter == k ? Colors.white : G.g700)),
                    ]),
                  ),
                ),
              ),
          ]),
        ),
        VSearch(controller: _q, hint: l.t('Название магазина'), onChanged: (_) => setState(() {}), icon: true),
        if (list.isEmpty)
          EmptyNote(LucideIcons.store, data.shops.isEmpty ? l.t('Магазинов пока нет') : l.t('Ничего не найдено'), text: data.shops.isEmpty ? l.t('Магазин появится здесь после первого заказа.') : null)
        else
          VList(children: [for (final s in list) _row(context, data, l, s)]),
      ]),
    );
  }

  Widget _tile(Lang l, String tone, IconData icon, String label, num amount, int shops) {
    final (fg, bg, br) = switch (tone) {
      'overdue' => (const Color(0xFFB91C1C), const Color(0xFFFEF2F2), const Color(0xFFFECACA)),
      'due' => (const Color(0xFFB45309), const Color(0xFFFFFBEB), const Color(0xFFFDE68A)),
      _ => (const Color(0xFF047857), const Color(0xFFECFDF5), const Color(0xFFA7F3D0)),
    };
    final on = _filter == tone;
    return Expanded(
      child: Semantics(
        button: true,
        selected: on,
        label: label,
        excludeSemantics: true,
        child: GestureDetector(
          onTap: () => setState(() => _filter = on ? 'all' : tone),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(16), border: Border.all(color: on ? fg : br, width: on ? 1.5 : 1)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(icon, size: 14, color: fg),
                const SizedBox(width: 4),
                Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: fg, fontSize: 11, fontWeight: FontWeight.w600))),
              ]),
              const SizedBox(height: 18),
              FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(money(amount), style: TextStyle(color: fg, fontWeight: FontWeight.w700, fontSize: 15))),
              const SizedBox(height: 2),
              Text(l.t('{0} маг.', [shops]), style: TextStyle(color: fg.withValues(alpha: 0.75), fontSize: 11)),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _row(BuildContext context, SupplierData data, Lang l, J s) {
    final pending = data.pendingPayments(s['id'] as String);
    final balance = data.balance(s);
    final tone = pending > 0 ? toneOf(balance, overdue: s['tone'] == 'overdue') : '${s['tone']}';
    final (fg, bg, br) = switch (tone) {
      'overdue' => (const Color(0xFFB91C1C), const Color(0xFFFEF2F2), const Color(0xFFFECACA)),
      'due' => (const Color(0xFFB45309), const Color(0xFFFFFBEB), const Color(0xFFFDE68A)),
      'prepay' => (const Color(0xFF047857), const Color(0xFFECFDF5), const Color(0xFFA7F3D0)),
      _ => (G.g500, G.g100, G.g200),
    };
    final tag = pending > 0
        ? l.t('ждёт отправки')
        : switch (tone) {
            'overdue' => l.t('просрочено {0} дн.', [s['overdueDays'] ?? 0]),
            'due' => s['dueDate'] == null ? l.t('долг') : l.t('до {0}', [dayMonth(s['dueDate'] as String?, l.code)]),
            'prepay' => l.t('на счёту'),
            _ => l.t('долга нет'),
          };
    final stripe = switch (tone) { 'overdue' => const Color(0xFFDC2626), 'due' => const Color(0xFFF59E0B), 'prepay' => const Color(0xFF10B981), _ => null };
    return InkWell(
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierShopScreen(id: s['id'] as String))),
      child: Stack(children: [
        if (stripe != null) Positioned(left: 0, top: 12, bottom: 12, child: Container(width: 3, decoration: BoxDecoration(color: stripe, borderRadius: const BorderRadius.horizontal(right: Radius.circular(3))))),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
          child: Row(children: [
            VInitials(shopInitials('${s['name']}'), fg: tone == 'none' ? const Color(0xFF5B21B6) : fg, bg: tone == 'none' ? V.violetBg : bg, size: 40),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${s['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 15, color: G.g900)),
                const SizedBox(height: 2),
                Text('${l.t('заказов {0}', [s['completedOrders'] ?? 0])} · ${formatPhone('${s['phone'] ?? ''}')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: G.g500, fontSize: 12)),
              ]),
            ),
            const SizedBox(width: 8),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(balance < 0 ? '+${money(-balance)}' : money(balance), style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: tone == 'none' ? G.g500 : fg)),
              Container(
                margin: const EdgeInsets.only(top: 4),
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1.5),
                decoration: BoxDecoration(color: pending > 0 ? V.amberSoft : bg, borderRadius: BorderRadius.circular(6), border: Border.all(color: pending > 0 ? const Color(0xFFFDE68A) : br)),
                child: Text(tag, style: TextStyle(color: pending > 0 ? V.amber : (tone == 'none' ? G.g600 : fg), fontSize: 11, fontWeight: FontWeight.w600)),
              ),
            ]),
          ]),
        ),
      ]),
    );
  }
}
