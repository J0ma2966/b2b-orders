import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/local_store.dart';
import '../core/outbox.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/offline_bar.dart';

/// Уведомления (для любой роли): список хранится на телефоне, свежие подтягиваются при открытии.
/// Открытие отмечает их прочитанными; отметка ставится в очередь и уходит, когда есть связь.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  List<Map<String, dynamic>> _list(Object? o) => ((o as List?) ?? []).map((e) => (e as Map).cast<String, dynamic>()).toList();

  Future<void> _load() async {
    final store = context.read<LocalStore>();
    final api = context.read<ApiClient>();
    final outbox = context.read<Outbox>();
    final saved = await store.read('notifications');
    if (mounted && saved != null) setState(() => _items = _list(saved['notifications']));
    try {
      final r = await api.get('/notifications', query: {'limit': '50'});
      final fresh = _list(r['notifications']);
      await store.write('notifications', {'notifications': fresh});
      if (mounted) setState(() => _items = fresh);
      if (fresh.any((n) => n['read'] != true)) {
        await outbox.add(method: 'POST', path: '/notifications/read', label: 'notifications', body: {'all': true}, idempotent: true, coalesceKey: 'notifications.read');
      }
    } catch (_) {
      // без связи показываем сохранённое
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Lang>();
    return AppPage(
      child: RefreshIndicator(
        color: C.night,
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
          Row(children: [
            Material(
              color: Colors.white,
              shape: const CircleBorder(),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: () => Navigator.of(context).pop(),
                child: const SizedBox(width: 44, height: 44, child: Icon(Icons.chevron_left_rounded, color: C.night)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(child: Headline(lang.t('Уведомления'), size: 24)),
          ]),
          const SizedBox(height: 16),
          if (_items.isEmpty)
            Container(
              padding: const EdgeInsets.symmetric(vertical: 36, horizontal: 16),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(24), border: Border.all(color: const Color(0x33000000))),
              child: Text(_loading ? lang.t('Загрузка…') : lang.t('Уведомлений пока нет'), textAlign: TextAlign.center, style: const TextStyle(color: C.muted, fontSize: 15)),
            ),
          for (final n in _items)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Material(
                color: Colors.white,
                borderRadius: BorderRadius.circular(24),
                child: InkWell(
                  borderRadius: BorderRadius.circular(24),
                  onTap: n['link'] == null
                      ? null
                      : () {
                          Navigator.of(context).pop();
                          openPushLink(n['link'] as String);
                        },
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Padding(
                        padding: const EdgeInsets.only(top: 6, right: 10),
                        child: Container(width: 10, height: 10, decoration: BoxDecoration(shape: BoxShape.circle, color: n['read'] == true ? const Color(0x1A000000) : C.coral)),
                      ),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(lang.srv(n['title']), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, height: 1.3)),
                          if ('${n['body'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2), child: Text(lang.srv(n['body']), style: const TextStyle(fontSize: 14, height: 1.35, color: Color(0xFF4B5563)))),
                          Padding(padding: const EdgeInsets.only(top: 6), child: Text(dateTime(n['createdAt'] as String?), style: const TextStyle(fontSize: 12, color: C.muted))),
                        ]),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
        ]),
      ),
    );
  }
}
