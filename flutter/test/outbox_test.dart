import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:optolink/core/api.dart';
import 'package:optolink/core/local_store.dart';
import 'package:optolink/core/outbox.dart';

http.Response jsonRes(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

void main() {
  late List<http.Request> sent;
  late http.Response Function(http.Request) respond;
  late MemoryStore store;
  late ApiClient api;

  setUp(() {
    sent = [];
    respond = (_) => jsonRes({'ok': true});
    store = MemoryStore();
    api = ApiClient(
      baseUrl: 'https://example.uz',
      token: () => 'tok',
      locale: () => 'ru',
      client: MockClient((r) async {
        sent.add(r);
        return respond(r);
      }),
    );
  });

  test('sends in order with the same idempotency key on retry after a network failure', () async {
    var offline = true;
    respond = (r) {
      if (offline) throw http.ClientException('no network');
      return jsonRes({'ok': true});
    };
    final box = Outbox(store, api);
    final order = await box.add(method: 'POST', path: '/shop/orders', label: 'Заказ', body: {'supplierId': 's1'}, idempotent: true);
    await box.add(method: 'POST', path: '/x', label: 'Второе');
    await box.flush();
    expect(box.pendingCount, 2);

    // Перезапуск приложения: очередь читается с телефона
    final box2 = Outbox(store, api);
    offline = false;
    expect(await box2.flush(), isTrue);
    expect(box2.pendingCount, 0);
    final orderSends = sent.where((r) => r.url.path.endsWith('/shop/orders')).toList();
    expect(orderSends.length, greaterThanOrEqualTo(2));
    expect(orderSends.map((r) => r.headers['Idempotency-Key']).toSet(), {order.idempotencyKey});
    expect(sent.last.url.path, '/api/v1/x');
  });

  test('a rejected action is marked and does not block the rest', () async {
    respond = (r) => r.url.path.endsWith('/bad')
        ? jsonRes({'error': {'code': 'rejected', 'message': 'Сумма меньше минимальной'}}, 422)
        : jsonRes({'ok': true});
    final box = Outbox(store, api);
    await box.add(method: 'POST', path: '/bad', label: 'Заказ');
    await box.add(method: 'POST', path: '/good', label: 'Другое');
    await box.flush();
    expect(box.pendingCount, 0);
    expect(box.failedCount, 1);
    expect(box.items.single.error, 'Сумма меньше минимальной');
  });

  test('server busy keeps the action for later', () async {
    respond = (_) => jsonRes({'error': {'code': 'internal_error', 'message': 'x'}}, 500);
    final box = Outbox(store, api);
    await box.add(method: 'POST', path: '/y', label: 'Y');
    expect(await box.flush(), isFalse);
    expect(box.pendingCount, 1);
    expect(box.failedCount, 0);
  });

  test('coalesced actions keep only the latest', () async {
    respond = (_) => throw http.ClientException('offline');
    final box = Outbox(store, api);
    await box.add(method: 'PUT', path: '/shop/cart', label: 'qty 1', body: {'qty': 1}, coalesceKey: 'cart:u1');
    await box.add(method: 'PUT', path: '/shop/cart', label: 'qty 3', body: {'qty': 3}, coalesceKey: 'cart:u1');
    expect(box.items.single.body, {'qty': 3});
  });

  test('a non-JSON page from a captive portal counts as no connection', () async {
    respond = (_) => http.Response('<html>Wi-Fi login</html>', 200, headers: {'content-type': 'text/html'});
    expect(() => api.get('/health'), throwsA(isA<NetworkException>()));
  });
}
