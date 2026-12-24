import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/connection.dart';
import '../core/outbox.dart';
import '../theme.dart';
import 'common.dart';

/// Полоска вверху экрана: нет связи, сколько действий ждут отправки, что не отправилось.
/// Человек всегда видит, что происходит и что делать, вместо пустого экрана.
class OfflineBar extends StatelessWidget {
  const OfflineBar({super.key});

  @override
  Widget build(BuildContext context) {
    final conn = context.watch<ConnectionMonitor>();
    final outbox = context.watch<Outbox>();
    final pending = outbox.pendingCount;
    final failed = outbox.failedCount;

    Widget? bar;
    if (!conn.online) {
      final last = conn.lastOnline;
      bar = _Bar(
        key: const ValueKey('offline'),
        color: C.night,
        fg: Colors.white,
        icon: Icons.cloud_off_rounded,
        iconColor: C.amber,
        title: last == null
            ? context.t('Нет связи. Показаны сохранённые данные')
            : context.t('Нет связи. Обновлено в {0}', [DateFormat.Hm().format(last)]),
        subtitle: pending > 0 ? context.t('Ждут отправки: {0}. Отправим, когда появится связь', [pending]) : null,
        action: context.t('Проверить'),
        onAction: () => conn.check(),
      );
    } else if (failed > 0) {
      bar = _Bar(
        key: const ValueKey('failed'),
        color: C.coralSoft,
        fg: const Color(0xFF7A2410),
        icon: Icons.error_outline_rounded,
        iconColor: const Color(0xFFB4381A),
        title: context.t('Не отправлено: {0}. Нажмите, чтобы посмотреть', [failed]),
        onTap: () => showOutbox(context),
      );
    } else if (pending > 0) {
      bar = _Bar(
        key: const ValueKey('sending'),
        color: C.lime,
        fg: C.night,
        icon: Icons.sync_rounded,
        iconColor: C.night,
        title: context.t('Отправляем: {0}…', [pending]),
      );
    }
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 220),
      transitionBuilder: (c, a) => SizeTransition(sizeFactor: a, alignment: Alignment.topCenter, child: c),
      child: bar ?? const SizedBox(key: ValueKey('none'), width: double.infinity),
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar({
    super.key,
    required this.color,
    required this.fg,
    required this.icon,
    required this.iconColor,
    required this.title,
    this.subtitle,
    this.action,
    this.onAction,
    this.onTap,
  });
  final Color color, fg, iconColor;
  final IconData icon;
  final String title;
  final String? subtitle, action;
  final VoidCallback? onAction, onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: color,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 8, 10),
            child: Row(children: [
              Icon(icon, color: iconColor, size: 22),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, style: TextStyle(color: fg, fontWeight: FontWeight.w600, fontSize: 14, height: 1.3)),
                  if (subtitle != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(subtitle!, style: TextStyle(color: fg.withValues(alpha: 0.75), fontSize: 13, height: 1.3)),
                    ),
                ]),
              ),
              if (action != null)
                TextButton(
                  onPressed: onAction,
                  style: TextButton.styleFrom(foregroundColor: C.lime, padding: const EdgeInsets.symmetric(horizontal: 12)),
                  child: Text(action!),
                )
              else
                const SizedBox(width: 8),
            ]),
          ),
        ),
      );
}

/// Список действий, которые сервер не принял: причина, «Ещё раз» и «Убрать».
void showOutbox(BuildContext context) {
  showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (ctx) {
      final outbox = ctx.watch<Outbox>();
      final failed = outbox.items.where((i) => i.failed).toList();
      return SafeArea(
        child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), children: [
          for (final i in failed)
            Card(
              elevation: 0,
              color: C.page,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(i.label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                  const SizedBox(height: 4),
                  Text(i.error ?? '', style: const TextStyle(color: Color(0xFFB4381A))),
                  const SizedBox(height: 8),
                  Row(children: [
                    TextButton(onPressed: () => outbox.retry(i.id), child: Text(ctx.t('Проверить'))),
                    TextButton(onPressed: () => outbox.remove(i.id), child: Text(ctx.t('Отмена'))),
                  ]),
                ]),
              ),
            ),
        ]),
      );
    },
  );
}

/// Каркас экрана с полоской связи сверху.
class AppPage extends StatelessWidget {
  const AppPage({super.key, required this.child, this.background = C.page, this.bottom});
  final Widget child;
  final Color background;
  final Widget? bottom;
  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: background,
        body: Column(children: [
          Container(color: C.night, child: SafeArea(bottom: false, child: const OfflineBar())),
          Expanded(child: MediaQuery.removePadding(context: context, removeTop: true, child: child)),
        ]),
        bottomNavigationBar: bottom,
      );
}
