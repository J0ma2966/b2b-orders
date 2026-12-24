import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:optolink/core/api.dart';
import 'package:optolink/core/local_store.dart';
import 'package:optolink/core/outbox.dart';
import 'package:optolink/shop/shop_data.dart';

http.Response jsonRes(Object body, [int status = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json'});

Map<String, dynamic> product(String id, String unitId, num price) => {
      'id': id,
      'name': 'Товар $id',
      'photos': <String>[],
      'units': [
        {'id': unitId, 'label': 'шт.', 'price': price, 'available': 100, 'minOrderQty': 0, 'fraction': false},
      ],
    };

void main() {
  late bool online;
  late List<http.Request> sent;
  late Map<String, num> serverCart;
  late MemoryStore store;
  late ApiClient api;

  Map<String, dynamic> cartsJson() => {
        'carts': [
          if (serverCart.isNotEmpty)
            {
              'supplierId': 'sp1',
              'supplierName': 'Опт',
              'blockers': <String>[],
              'items': [
                for (final e in serverCart.entries)
                  {'id': 'i${e.key}', 'unitId': e.key, 'name': 'Товар', 'unitLabel': 'шт.', 'qty': e.value, 'price': 1000, 'available': 100},
              ],
            },
        ],
        'checkoutDefaults': {'deliveryAddress': 'A'},
      };

  setUp(() {
    online = true;
    sent = [];
    serverCart = {};
    store = MemoryStore();
    api = ApiClient(
      baseUrl: 'https://example.uz',
      token: () => 't',
      locale: () => 'ru',
      client: MockClient((r) async {
        if (!online) throw http.ClientException('offline');
        sent.add(r);
        final p = r.url.path.replaceFirst('/api/v1', '');
        if (p == '/shop/suppliers') {
          return jsonRes({
            'suppliers': [
              {'id': 'sp1', 'name': 'Опт'},
            ],
          });
        }
        if (p == '/shop/suppliers/sp1/catalog') {
          if (r.url.queryParameters['since'] == null) {
            if (r.url.queryParameters['cursor'] == null) {
              return jsonRes({'serverTime': 'T1', 'products': [product('p1', 'u1', 1000)], 'nextCursor': 'p1', 'supplier': {'id': 'sp1', 'name': 'Опт'}, 'categories': [], 'promotions': [], 'favoriteIds': []});
            }
            return jsonRes({'serverTime': 'T1b', 'products': [product('p2', 'u2', 2000)], 'nextCursor': null});
          }
          // Сверка: p1 подорожал, p2 сняли с продажи, появился p3
          expect(r.url.queryParameters['since'], 'T1');
          return jsonRes({'serverTime': 'T2', 'products': [product('p1', 'u1', 1500), product('p3', 'u3', 3000)], 'nextCursor': null, 'categories': [], 'promotions': [], 'favoriteIds': ['p3'], 'visibleIds': ['p1', 'p3']});
        }
        if (p == '/shop/cart' && r.method == 'GET') return jsonRes(cartsJson());
        if (p == '/shop/cart' && r.method == 'PUT') {
          for (final i in (jsonDecode(r.body)['items'] as List)) {
            (i['qty'] as num) > 0 ? serverCart[i['unitId'] as String] = i['qty'] as num : serverCart.remove(i['unitId']);
          }
          return jsonRes({'results': [], ...cartsJson()});
        }
        if (p == '/shop/orders' && r.method == 'POST') {
          expect(r.headers['Idempotency-Key'], isNotEmpty);
          final items = [for (final e in serverCart.entries) {'unitId': e.key, 'qty': e.value}];
          serverCart.clear();
          return jsonRes({'order': {'id': 'o1', 'number': 1, 'status': 'PLACED', 'statusText': 'Оформлен', 'closed': false, 'supplierName': 'Опт', 'total': 5000, 'itemsCount': items.length, 'placedAt': '2026-12-02T00:00:00Z', 'items': items}}, 201);
        }
        if (p == '/shop/orders') return jsonRes({'serverTime': 'O1', 'activeCount': 0, 'orders': []});
        if (p == '/shop/debts') return jsonRes({'totalDebt': 0, 'accounts': []});
        return jsonRes({'error': {'code': 'not_found', 'message': p}}, 404);
      }),
    );
  });

  test('catalog: full load by pages, then only changes; removed products disappear', () async {
    final data = ShopData(api, store, Outbox(store, api));
    await data.syncAll();
    expect(data.catalogs['sp1']!.products.keys, {'p1', 'p2'});
    expect(data.catalogs['sp1']!.serverTime, 'T1');
    await data.syncCatalog('sp1');
    final c = data.catalogs['sp1']!;
    expect(c.products.keys, {'p1', 'p3'});
    expect((c.products['p1']!['units'] as List).first['price'], 1500);
    expect(c.favoriteIds, {'p3'});

    // Перезапуск без связи: каталог читается с телефона
    online = false;
    final again = ShopData(api, store, Outbox(store, api));
    await again.load();
    expect(again.catalogs['sp1']!.products.keys, {'p1', 'p3'});
    await again.syncAll(); // не падает и ничего не теряет
    expect(again.catalogs['sp1']!.products.length, 2);
  });

  test('offline: cart is built on the phone, order queued, everything sent once when back online', () async {
    final outbox = Outbox(store, api);
    final data = ShopData(api, store, outbox);
    await data.syncAll();
    online = false;

    await data.setQty('sp1', 'u1', 1, label: 'x');
    await data.setQty('sp1', 'u1', 3, label: 'x'); // важно только последнее
    await data.setQty('sp1', 'u2', 2, label: 'y');
    expect(data.cartQty('u1'), 3);
    final groups = data.carts();
    expect(groups.single.lines.map((l) => (l.unitId, l.qty, l.pending)).toSet(), {('u1', 3, true), ('u2', 2, true)});
    expect(groups.single.total, 3 * 1000 + 2 * 2000);
    expect(outbox.pendingCount, 2);

    await data.checkout('sp1', 'Опт', {'paymentMethod': 'CASH'}, label: 'Заказ');
    expect(data.pendingOrders.length, 1);

    // Приложение закрыли и открыли: очередь и корзина на месте
    final outbox2 = Outbox(store, api);
    final data2 = ShopData(api, store, outbox2);
    await data2.load();
    await outbox2.load();
    expect(data2.cartQty('u1'), 3);
    expect(outbox2.pendingCount, 3);

    online = true;
    sent.clear();
    expect(await outbox2.flush(), isTrue);
    final writes = sent.where((r) => r.method != 'GET').map((r) => '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}').toList();
    expect(writes, ['PUT /shop/cart', 'PUT /shop/cart', 'POST /shop/orders']);
    expect(data2.pendingOrders, isEmpty);
    expect(data2.orders.single['id'], 'o1');
    expect(data2.localQty, isEmpty);
    expect(data2.carts(), isEmpty);
  });
}
