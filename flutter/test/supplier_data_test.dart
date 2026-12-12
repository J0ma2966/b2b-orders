import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:optolink/core/api.dart';
import 'package:optolink/core/local_store.dart';
import 'package:optolink/core/outbox.dart';
import 'package:optolink/supplier/supplier_data.dart';

http.Response jsonRes(Object body, [int status = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json'});

void main() {
  late bool online;
  late List<http.Request> sent;
  late String status;
  late String? courierId;
  late num stock, balance;
  late MemoryStore store;
  late ApiClient api;

  Map<String, dynamic> order() => {
        'id': 'o1',
        'number': 1001,
        'status': status,
        'statusText': status,
        'closed': false,
        'shop': {'id': 's1', 'name': 'Магазин'},
        'courier': courierId == null ? null : {'id': courierId, 'name': 'Бахтиёр'},
        'total': 30000,
        'itemsCount': 1,
        'placedAt': '2026-12-02T08:00:00Z',
        'updatedAt': '2026-12-02T08:00:00Z',
        'can': {'accept': status == 'PLACED', 'reject': status == 'PLACED', 'ready': status == 'ACCEPTED', 'assemble': status == 'ACCEPTED', 'assignCourier': status == 'READY' || status == 'ASSIGNED'},
      };
  Map<String, dynamic> product() => {
        'id': 'p1',
        'name': 'Вода',
        'archived': false,
        'units': [
          {'id': 'u1', 'label': 'шт.', 'price': 3000, 'physical': stock, 'reserved': 0, 'available': stock, 'lowStockThreshold': 10, 'low': stock <= 10, 'baseUnitId': null},
        ],
      };
  Map<String, dynamic> shop() => {'id': 's1', 'name': 'Магазин', 'account': {'balance': balance}, 'entries': [], 'orders': []};

  setUp(() {
    online = true;
    sent = [];
    status = 'PLACED';
    courierId = null;
    stock = 4;
    balance = 500000;
    store = MemoryStore();
    api = ApiClient(
      baseUrl: 'https://example.uz',
      token: () => 't',
      locale: () => 'ru',
      client: MockClient((r) async {
        if (!online) throw http.ClientException('offline');
        final p = r.url.path.replaceFirst('/api/v1', '');
        if (r.method != 'GET') sent.add(r);
        final b = r.body.isEmpty ? <String, dynamic>{} : jsonDecode(r.body) as Map<String, dynamic>;
        if (p == '/supplier/orders') {
          return jsonRes({'serverTime': 'T', 'counts': {'placed': 1, 'active': 1}, 'orders': r.url.queryParameters['filter'] == 'active' ? [order()] : [], 'nextCursor': null, 'couriers': [{'id': 'c1', 'name': 'Бахтиёр', 'activeOrders': 0}]});
        }
        if (p == '/supplier/products') return jsonRes({'serverTime': 'T', 'products': [product()], 'nextCursor': null, 'categories': []});
        if (p == '/supplier/shops') return jsonRes({'summary': {'owed': balance, 'overdue': {'amount': 0, 'shops': 0}, 'due': {'amount': balance, 'shops': 1}}, 'shops': [{'id': 's1', 'name': 'Магазин', 'balance': balance, 'tone': 'due'}]});
        if (p == '/supplier/cash') return jsonRes({'totalOnHand': 0, 'couriers': []});
        if (p == '/supplier/reports') return jsonRes({'sales': {'turnover': 0, 'orders': 0, 'placed': 1}});
        if (p == '/supplier/orders/o1/status') {
          status = {'accept': 'ACCEPTED', 'ready': 'READY'}[b['action']]!;
          return jsonRes({'already': false, 'order': {...order(), 'items': [], 'events': []}});
        }
        if (p == '/supplier/orders/o1/courier') {
          courierId = b['courierId'] as String?;
          status = 'ASSIGNED';
          return jsonRes({'order': {...order(), 'items': [], 'events': []}});
        }
        if (p == '/supplier/units/u1/stock') {
          stock += b['qty'] as num;
          return jsonRes({'product': product()});
        }
        if (p == '/supplier/shops/s1/payments') {
          balance -= b['amount'] as num;
          return jsonRes({'shop': shop()}, 201);
        }
        return jsonRes({'error': {'code': 'not_found', 'message': 'нет'}}, 404);
      }),
    );
  });

  SupplierData make() => SupplierData(api, store, Outbox(store, api));

  test('offline: accept, ready, courier, stock income and payment are shown at once and sent once in order', () async {
    final d = make();
    await d.sync();
    expect(d.newCount, 1);
    expect(d.lowStock.length, 1);
    online = false;

    await d.setStatus('o1', 'accept', label: 'a');
    expect(d.active.single.status, 'ACCEPTED');
    expect(d.active.single.canReady, true, reason: 'следующий шаг доступен без связи');
    await d.setStatus('o1', 'ready', label: 'r');
    await d.assignCourier('o1', 'c1', label: 'c');
    final v = d.active.single;
    expect(v.status, 'ASSIGNED');
    expect(v.courier!['name'], 'Бахтиёр');
    expect(v.waiting, true);

    await d.stock('u1', 'INCOME', 24, label: 's');
    expect(d.pendingStock('u1'), 24);
    expect(d.lowStock, isEmpty, reason: 'приход учтён сразу');

    await d.payment('s1', 200000, 'CASH', label: 'p');
    expect(d.balance(d.shops.single), 300000);
    expect(sent, isEmpty);

    // Перезапуск приложения: очередь и картина на экране сохранились
    final d2 = make();
    await d2.outbox.load();
    await d2.load();
    expect(d2.active.single.status, 'ASSIGNED');
    expect(d2.pendingStock('u1'), 24);

    online = true;
    await d2.sync();
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(sent.map((r) => '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}').toList(), [
      'POST /supplier/orders/o1/status',
      'POST /supplier/orders/o1/status',
      'PUT /supplier/orders/o1/courier',
      'POST /supplier/units/u1/stock',
      'POST /supplier/shops/s1/payments',
    ]);
    // Приход и оплата меняют числа, поэтому идут с ключом повтора
    expect(sent[3].headers['Idempotency-Key'] ?? sent[3].headers['idempotency-key'], isNotNull);
    expect(sent[4].headers['Idempotency-Key'] ?? sent[4].headers['idempotency-key'], isNotNull);
    expect(d2.outbox.items, isEmpty);
    expect(d2.active.single.status, 'ASSIGNED');
    expect(d2.active.single.waiting, false);
    expect(d2.pendingStock('u1'), 0);
    expect(d2.products['p1']!['units'][0]['available'], 28);
    expect(d2.balance(d2.shops.single), 300000);
  });
}
