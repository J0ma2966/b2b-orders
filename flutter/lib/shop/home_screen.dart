import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/session.dart';
import '../i18n.dart';
import '../theme.dart';
import '../ui/common.dart';
import '../ui/format.dart';
import '../ui/widgets.dart';
import 'notifications_screen.dart';
import 'product_tile.dart' hide J;
import 'search_screen.dart';
import 'shop_data.dart';
import 'shop_shell.dart';
import 'supplier_screen.dart';

/// Главная магазина, как на сайте: тёмная шапка с поиском и деньгами, категории, «Вам доставляют»
/// и лента товаров всех поставщиков. Всё берётся из сохранённых каталогов, поэтому работает без связи.
class HomeTab extends StatefulWidget {
  const HomeTab({super.key});
  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> {
  String _filter = ''; // '', fav, promo
  String _sort = 'new';
  String? _supplier, _category;
  int _shown = 30;

  @override
  Widget build(BuildContext context) {
    final data = context.watch<ShopData>();
    final lang = context.watch<Lang>();
    final me = context.watch<Session>().me!;
    final shopName = '${me.activeShop?['name'] ?? ''}';
    final accounts = ((data.debts?['accounts'] as List?) ?? []).cast<Map>();
    num? creditLeft;
    num debt = 0;
    for (final a in accounts) {
      final limit = a['creditLimit'] as num?;
      final bal = (a['balance'] as num?) ?? 0;
      if (bal > 0) debt += bal;
      if (a['creditAllowed'] == true && limit != null) {
        creditLeft = (creditLeft ?? 0) + (limit - (bal > 0 ? bal : 0)).clamp(0, double.infinity);
      }
    }
    final (String, String, int)? money = creditLeft != null
        ? (lang.t('Осталось по лимиту в долг'), '${money_(creditLeft)} ${lang.t('сум')}', 3)
        : debt > 0
            ? (lang.t('Ваш долг поставщикам'), '${money_(debt)} ${lang.t('сум')}', 3)
            : data.activeCount > 0
                ? (lang.t('Заказы в работе'), '${data.activeCount}', 2)
                : null;

    // Категории и лента — из каталогов всех поставщиков
    final catNames = <String>[];
    final catOrder = <String, num>{};
    final all = <(J, J)>[]; // (товар, поставщик)
    for (final s in data.suppliers) {
      final c = data.catalogs[s['id']];
      if (c == null) continue;
      final byId = {for (final x in c.categories) x['id']: '${x['name']}'};
      for (final x in c.categories) {
        final n = '${x['name']}';
        final has = c.products.values.any((pr) => pr['categoryId'] == x['id']);
        if (!has) continue;
        if (!catNames.contains(n)) catNames.add(n);
        final o = (x['sortOrder'] as num?) ?? 0;
        if (!catOrder.containsKey(n) || o < catOrder[n]!) catOrder[n] = o;
      }
      for (final pr in c.products.values) {
        if (_supplier != null && s['id'] != _supplier) continue;
        if (_category != null && byId[pr['categoryId']] != _category) continue;
        if (_filter == 'fav' && !c.favoriteIds.contains(pr['id'])) continue;
        if (_filter == 'promo' && promoOf(c, pr) == null) continue;
        all.add((pr, s));
      }
    }
    // Как на сайте: по порядку, заданному поставщиком, затем по названию
    catNames.sort((a, b) {
      final d = (catOrder[a] ?? 0).compareTo(catOrder[b] ?? 0);
      return d != 0 ? d : a.compareTo(b);
    });
    if (_sort == 'name') {
      all.sort((a, b) => '${a.$1['name']}'.toLowerCase().compareTo('${b.$1['name']}'.toLowerCase()));
    } else {
      all.sort((a, b) => '${b.$1['createdAt']}'.compareTo('${a.$1['createdAt']}'));
    }
    final narrowed = _filter.isNotEmpty || _supplier != null || _category != null;
    final shown = all.take(_shown).toList();

    void reset(VoidCallback f) => setState(() {
          f();
          _shown = 30;
        });

    return RefreshIndicator(
      color: C.night,
      onRefresh: data.syncAll,
      child: ListView(padding: EdgeInsets.only(bottom: navGap(context)), children: [
        // Шапка во всю ширину, скруглена снизу
        Container(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
          decoration: const BoxDecoration(color: C.night, borderRadius: BorderRadius.vertical(bottom: Radius.circular(32))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                width: 56,
                height: 56,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(16)),
                child: Text(Initials.letters(shopName).characters.take(1).toString(),
                    style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 20, color: C.night)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(shopName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 17)),
                  Text(me.fullName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white60, fontSize: 14)),
                ]),
              ),
              const LangSwitch(dark: true, accent: Colors.white),
              const SizedBox(width: 8),
              Material(
                color: C.night2,
                borderRadius: BorderRadius.circular(16),
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const NotificationsScreen())),
                  child: const SizedBox(width: 48, height: 48, child: Icon(Icons.notifications_none_rounded, color: Colors.white, size: 22)),
                ),
              ),
            ]),
            const SizedBox(height: 24),
            Text.rich(
              TextSpan(children: [
                TextSpan(text: '${context.t('Что сегодня')}\n'),
                TextSpan(text: context.t('закажем?'), style: const TextStyle(color: C.lime)),
              ]),
              style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 30, height: 1.1, letterSpacing: -0.5, color: Colors.white),
            ),
            const SizedBox(height: 20),
            GestureDetector(
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SearchScreen())),
              child: Container(
                padding: const EdgeInsets.fromLTRB(20, 6, 6, 6),
                decoration: BoxDecoration(color: C.night2, borderRadius: BorderRadius.circular(20)),
                child: Row(children: [
                  Expanded(child: Text(context.t('Товар или поставщик'), style: const TextStyle(color: Colors.white38, fontSize: 16))),
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(16)),
                    child: const Icon(Icons.search_rounded, color: C.night),
                  ),
                ]),
              ),
            ),
            if (money != null) ...[
              const SizedBox(height: 12),
              GestureDetector(
                onTap: () => ShopShell.of(context).go(money.$3),
                child: Container(
                  padding: const EdgeInsets.fromLTRB(20, 14, 14, 14),
                  decoration: BoxDecoration(color: C.lime, borderRadius: BorderRadius.circular(20)),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(money.$1, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                        Text(money.$2, style: const TextStyle(fontFamily: display, fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -0.5)),
                      ]),
                    ),
                    Container(
                      width: 48,
                      height: 48,
                      decoration: const BoxDecoration(color: C.night, shape: BoxShape.circle),
                      child: const Icon(Icons.north_east_rounded, color: C.lime, size: 20),
                    ),
                  ]),
                ),
              ),
            ],
          ]),
        ),
        if (!narrowed && data.suppliers.isNotEmpty) ...[
          if (catNames.isNotEmpty) ...[
            _title(context.t('Категории')),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: _CategoryTiles(catNames.take(5).toList(), onTap: (n) => reset(() => _category = n))),
          ],
          _title(context.t('Вам доставляют')),
          SizedBox(
            height: 152,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: data.suppliers.length,
              separatorBuilder: (_, _) => const SizedBox(width: 12),
              itemBuilder: (_, i) => _SupplierStripCard(data.suppliers[i]),
            ),
          ),
        ],
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 28, 16, 12),
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Expanded(child: Headline(context.t('Лента товаров'), size: 20)),
            if (data.syncing.isNotEmpty)
              const Padding(padding: EdgeInsets.only(right: 8), child: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: C.night))),
            Text(lang.t('Поставщики ({0})', [data.suppliers.length]), style: const TextStyle(color: C.limeDark, fontSize: 14, fontWeight: FontWeight.w500)),
          ]),
        ),
        if (data.suppliers.isEmpty && data.loaded && !data.syncing.contains('suppliers'))
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(context.t('Пока ни один поставщик не доставляет в ваш район. Мы сообщим, когда появятся.'), style: const TextStyle(color: C.muted)),
          )
        else ...[
          _chipRow([
            for (final (f, label) in [('', 'Все товары'), ('fav', '★ Мои товары'), ('promo', '🎁 С акцией')])
              _FeedChip(lang.t(label), on: _filter == f, onTap: () => reset(() => _filter = f)),
            Container(width: 1, height: 22, color: const Color(0x1A000000)),
            _FeedChip(lang.t('Сначала новые'), on: _sort == 'new', onTap: () => reset(() => _sort = 'new')),
            _FeedChip(lang.t('По названию'), on: _sort == 'name', onTap: () => reset(() => _sort = 'name')),
          ]),
          if (data.suppliers.length > 1)
            _chipRow([
              _FeedPill(lang.t('Все поставщики'), on: _supplier == null, onTap: () => reset(() => _supplier = null)),
              for (final s in data.suppliers) _FeedPill('${s['name']}', on: _supplier == s['id'], onTap: () => reset(() => _supplier = s['id'] as String)),
            ]),
          if (catNames.isNotEmpty)
            _chipRow([
              _FeedPill(lang.t('Все категории'), on: _category == null, onTap: () => reset(() => _category = null)),
              for (final n in catNames) _FeedPill(n, on: _category == n, onTap: () => reset(() => _category = n)),
            ]),
          const SizedBox(height: 8),
          if (shown.isEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              child: Text(
                lang.t(_filter == 'fav'
                    ? 'Отметьте товары звёздочкой — они появятся здесь.'
                    : _filter == 'promo'
                        ? 'Сейчас акций нет'
                        : narrowed
                            ? 'Ничего не найдено'
                            : 'Поставщики ещё не добавили товары'),
                style: const TextStyle(color: C.muted),
              ),
            )
          else
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: LayoutBuilder(builder: (context, box) {
                final w = (box.maxWidth - 12) / 2;
                return Wrap(spacing: 12, runSpacing: 12, children: [
                  for (final (pr, s) in shown) SizedBox(width: w, child: ProductGridCard(product: pr, supplier: s)),
                ]);
              }),
            ),
          if (all.length > shown.length)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              child: OutlinedButton(onPressed: () => setState(() => _shown += 30), child: Text(lang.t('Показать ещё'))),
            ),
        ],
      ]),
    );
  }

  Widget _title(String t) => Padding(padding: const EdgeInsets.fromLTRB(16, 28, 16, 12), child: Headline(t, size: 20));

  Widget _chipRow(List<Widget> children) => SizedBox(
        height: 46,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          itemCount: children.length,
          separatorBuilder: (_, _) => const SizedBox(width: 8),
          itemBuilder: (_, i) => Center(child: children[i]),
        ),
      );
}

// В заголовочном шрифте нет узкого пробела — ставим обычный
String money_(num v) => money(v).replaceAll(RegExp(r'\s'), ' ');

class _FeedChip extends StatelessWidget {
  const _FeedChip(this.label, {required this.on, required this.onTap});
  final String label;
  final bool on;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(color: on ? C.ink : null, borderRadius: BorderRadius.circular(99), border: on ? null : Border.all(color: const Color(0x1A000000))),
          child: Text(label, style: TextStyle(fontSize: 14, color: on ? C.page : const Color(0xFF4B5563))),
        ),
      );
}

class _FeedPill extends StatelessWidget {
  const _FeedPill(this.label, {required this.on, required this.onTap});
  final String label;
  final bool on;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          decoration: BoxDecoration(color: on ? C.lime : Colors.white, borderRadius: BorderRadius.circular(99), border: on ? null : Border.all(color: const Color(0x1A000000))),
          child: Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: C.ink)),
        ),
      );
}

const _tiles = [C.tileYellow, C.tileBlue, C.tilePink, C.tileMint, C.tileViolet, C.tilePeach];

IconData categoryIcon(String name) {
  bool has(String re) => RegExp(re, caseSensitive: false).hasMatch(name);
  if (has('хлеб|выпеч|non|patir|somsa|сомса|самса|лепёш|лепеш')) return LucideIcons.croissant;
  if (has('напит|вода|сок|ichimlik|suv|газир')) return LucideIcons.cupSoda;
  if (has('молоч|молоко|сыр|sut|pishloq')) return LucideIcons.milk;
  if (has('слад|конфет|шокол|печен|shirin')) return LucideIcons.candy;
  if (has('замор|морож|muzlat')) return LucideIcons.snowflake;
  if (has('бакал|круп|мука|рис|un |guruch|yorma')) return LucideIcons.wheat;
  if (has('мяс|колбас|go.sht|kolbasa')) return LucideIcons.beef;
  if (has('рыб|baliq')) return LucideIcons.fish;
  if (has('яйц|tuxum')) return LucideIcons.egg;
  if (has('фрукт|овощ|meva|sabzavot')) return LucideIcons.apple;
  if (has('чай|кофе|choy|qahva')) return LucideIcons.coffee;
  if (has('быт|хими|мою|чист|gigiyena|maishiy')) return LucideIcons.sprayCan;
  if (has('дет|bolalar')) return LucideIcons.baby;
  if (has('снек|фаст|tez')) return LucideIcons.sandwich;
  return LucideIcons.package;
}

/// Плитки категорий: первая высокая, остальные сеткой 2×2.
class _CategoryTiles extends StatelessWidget {
  const _CategoryTiles(this.names, {required this.onTap});
  final List<String> names;
  final void Function(String) onTap;
  @override
  Widget build(BuildContext context) {
    Widget tile(int i, {bool big = false}) => GestureDetector(
          onTap: () => onTap(names[i]),
          child: Container(
            width: double.infinity,
            height: big ? 224 : 108,
            padding: EdgeInsets.all(big ? 16 : 14),
            decoration: BoxDecoration(color: _tiles[(big ? 0 : i + 1) % _tiles.length], borderRadius: BorderRadius.circular(24)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              Icon(categoryIcon(names[i]), size: big ? 36 : 24, color: C.night),
              Text(names[i],
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: big
                      ? const TextStyle(fontFamily: display, fontSize: 16, fontWeight: FontWeight.w700, height: 1.2)
                      : const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, height: 1.2)),
            ]),
          ),
        );
    final rest = [for (var i = 1; i < names.length; i++) i];
    Widget col(List<int> idx) => Expanded(
          flex: 10,
          child: Column(children: [
            for (final (k, i) in idx.indexed) ...[if (k > 0) const SizedBox(height: 10), tile(i)],
          ]),
        );
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Expanded(flex: 12, child: tile(0, big: true)),
      if (rest.isNotEmpty) ...[const SizedBox(width: 10), col([for (final (k, i) in rest.indexed) if (k.isEven) i])],
      if (rest.length > 1) ...[const SizedBox(width: 10), col([for (final (k, i) in rest.indexed) if (k.isOdd) i])],
    ]);
  }
}

/// Карточка поставщика в полосе «Вам доставляют»: логотип, дни доставки, минимальная сумма, стрелка.
class _SupplierStripCard extends StatelessWidget {
  const _SupplierStripCard(this.s);
  final J s;
  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Lang>();
    final min = s['minOrderTotal'] as num?;
    final dates = (s['deliveryDates'] as List?)?.cast<String>();
    // Дни недели — из ближайших дат доставки, которые отдаёт сервер
    final days = <int>{for (final d in dates ?? const <String>[]) DateTime.parse(d).weekday}.toList()..sort();
    const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    return GestureDetector(
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierScreen(supplierId: s['id'] as String))),
      child: Container(
        width: 272,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            s['logo'] != null ? Photo(s['logo'] as String, size: 56, radius: 16, fit: BoxFit.cover) : Initials('${s['name']}', size: 56),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${s['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontFamily: display, fontWeight: FontWeight.w700, fontSize: 18, height: 1.2)),
                Text(days.isEmpty || days.length == 7 ? lang.t('доставка каждый день') : days.map((d) => lang.t(names[d - 1])).join(', '),
                    maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted, fontSize: 14)),
              ]),
            ),
          ]),
          const Spacer(),
          Row(children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              decoration: BoxDecoration(color: C.page, borderRadius: BorderRadius.circular(99)),
              child: Text(min == null || min == 0 ? lang.t('Без минимума') : lang.t('Мин. {0} сум', [money(min)]), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
            ),
            const Spacer(),
            Container(
              width: 44,
              height: 44,
              decoration: const BoxDecoration(color: C.night, shape: BoxShape.circle),
              child: const Icon(Icons.arrow_forward_rounded, color: C.lime, size: 20),
            ),
          ]),
        ]),
      ),
    );
  }
}

class SupplierCard extends StatelessWidget {
  const SupplierCard(this.s, {super.key, this.catalog});
  final Map<String, dynamic> s;
  final Catalog? catalog;
  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Lang>();
    final min = s['minOrderTotal'] as num?;
    return CardBox(
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SupplierScreen(supplierId: s['id'] as String))),
      child: Row(children: [
        s['logo'] != null ? Photo(s['logo'] as String, size: 50, radius: 15, fit: BoxFit.cover) : Initials('${s['name']}', size: 50),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${s['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            const SizedBox(height: 4),
            Text(
              [
                min == null || min == 0 ? lang.t('Без минимума') : lang.t('От {0} сум', [money(min)]),
                if (s['ordersDisabled'] == true) lang.t('Заказы приостановлены'),
                if (catalog != null) lang.t('Товаров: {0}', [catalog!.products.length]),
              ].join(' · '),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: s['ordersDisabled'] == true ? const Color(0xFFB4381A) : C.muted, fontSize: 13),
            ),
          ]),
        ),
        const Icon(Icons.chevron_right_rounded, color: C.muted),
      ]),
    );
  }
}
