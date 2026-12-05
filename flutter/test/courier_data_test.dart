import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:optolink/core/api.dart';
import 'package:optolink/core/local_store.dart';
import 'package:optolink/core/outbox.dart';
import 'package:optolink/courier/courier_data.dart';

http.Response jsonRes(Object body, [int status = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json'});

void main() {
  late bool online;
  late List<String> sent;
  late String status; // статус заказа на «сервере»
  late bool wrongQr;
  late MemoryStore store;
  late ApiClient api;

  Map<String, dynamic> delivery() => {
        'id': 'o1',
        'number': 1001,
        'status': status,
        'statusText': status,
        'closed': status == 'COMPLETED',
        'shop': {'id': 's1', 'name': 'Магазин'},
        'total': 30000,
        'paymentMethod': 'CASH',
        'items': [
          {'id': 'i1', 'kind': 'REGULAR', 'name': 'Вода', 'unitLabel': 'шт.', 'price': 3000, 'qty': 10},
          {'id': 'i2', 'kind': 'BONUS', 'name': 'Подарок', 'unitLabel': 'шт.', 'price': 0, 'qty': 1},
        ],
        'account': {'balance': 0, 'creditAllowed': false, 'creditLimit': null, 'overdue': false},
        'can': {'start': status == 'ASSIGNED', 'confirm': status == 'IN_TRANSIT', 'problem': status == 'IN_TRANSIT', 'notDelivered': status == 'IN_TRANSIT'},
      };

  setUp(() {
    online = true;
    sent = [];
    status = 'ASSIGNED';
    wrongQr = false;
    store = MemoryStore();
    api = ApiClient(
      baseUrl: 'https://example.uz',
      token: () => 't',
      locale: () => 'ru',
      client: MockClient((r) async {
        if (!online) throw http.ClientException('offline');
        final p = r.url.path.replaceFirst('/api/v1', '');
        sent.add('${r.method} $p');
        if (p == '/courier/deliveries') {
          return jsonRes({'serverTime': 'T', 'supplier': {'id': 'sp', 'name': 'Опт'}, 'today': status == 'COMPLETED' ? [] : [delivery()], 'later': [], 'replacements': [], 'cash': {'onHand': 0}});
        }
        if (p == '/courier/cash') return jsonRes({'handsOver': true, 'onHand': status == 'COMPLETED' ? 30000 : 0, 'today': 0, 'todayOrders': 0, 'orders': [], 'handovers': []});
        if (p == '/courier/history') return jsonRes({'deliveries': [], 'nextCursor': null});
        if (p == '/courier/deliveries/o1/start') {
          final already = status == 'IN_TRANSIT';
          status = 'IN_TRANSIT';
          return jsonRes({'already': already, 'delivery': delivery()});
        }
        if (p == '/courier/deliveries/o1/confirm') {
          if (wrongQr) return jsonRes({'error': {'code': 'rejected', 'message': 'QR-код не подходит к этому заказу'}}, 422);
          status = 'COMPLETED';
          return jsonRes({'already': false, 'status': 'COMPLETED', 'total': 30000, 'orderDebt': 0, 'delivery': delivery()});
        }
        return jsonRes({'error': {'code': 'not_found', 'message': 'нет'}}, 404);
      }),
    );
  });

  CourierData make() => CourierData(api, store, Outbox(store, api));

  List<Map<String, dynamic>> all(CourierData d) => [
        for (final i in d.today.first.items) {'id': i['id'], 'delivered': i['qty'], 'accepted': i['qty']},
      ];

  test('day is saved on the phone and opens without connection', () async {
    await make().sync();
    online = false;
    final d = make();
    await d.sync();
    expect(d.todo.single.d['number'], 1001);
    expect(d.todo.single.canStart, true);
  });

  test('offline: start and acceptance are queued, shown at once and sent once in order', () async {
    final d = make();
    await d.sync();
    online = false;
    sent.clear();

    await d.start('o1', label: 'Выехал');
    expect(d.todo.single.status, 'IN_TRANSIT');
    expect(d.todo.single.canConfirm, true, reason: 'приёмку можно сделать, не дожидаясь связи');

    await d.confirm('o1', items: all(d), received: 30000, method: 'CASH', qr: 'B2B-ORDER:x', label: 'Приёмка');
    expect(d.todo, isEmpty);
    expect(d.doneWaiting.single.step, LocalStep.confirmed);
    expect(d.onHand, 30000, reason: 'наличные учтены сразу');
    expect(sent, isEmpty);

    // Приложение закрыли и открыли: очередь на месте
    final d2 = make();
    await d2.outbox.load();
    await d2.load();
    expect(d2.doneWaiting.single.step, LocalStep.confirmed);

    online = true;
    await d2.sync();
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(sent.where((s) => s.startsWith('POST')).toList(), ['POST /courier/deliveries/o1/start', 'POST /courier/deliveries/o1/confirm']);
    expect(d2.outbox.items, isEmpty);
    expect(d2.todo, isEmpty);
    expect(d2.doneWaiting, isEmpty);
    expect(d2.onHand, 30000);
  });

  test('server rejects the shop code: delivery returns to the list with the reason', () async {
    status = 'IN_TRANSIT';
    final d = make();
    await d.sync();
    wrongQr = true;
    await d.confirm('o1', items: all(d), received: 30000, method: 'CASH', qr: 'WRONG', label: 'Приёмка');
    await d.outbox.flush();
    final v = d.todo.single;
    expect(v.step, LocalStep.none);
    expect(v.error, contains('QR-код не подходит'));
    expect(v.canConfirm, true);
  });

  test('totals and credit rules match the server', () {
    final items = (delivery()['items'] as List).cast<Map<String, dynamic>>();
    expect(acceptedTotal(items, {'i1': 8, 'i2': 1}), 24000, reason: 'подарок бесплатный');
    expect(creditProblem({'balance': 0, 'creditAllowed': false}, 30000, 20000), isNotNull);
    expect(creditProblem({'balance': 0, 'creditAllowed': false}, 30000, 30000), isNull);
    expect(creditProblem({'balance': -10000, 'creditAllowed': false}, 30000, 20000), isNull, reason: 'переплата покрывает разницу');
    expect(creditProblem({'balance': 0, 'creditAllowed': true, 'creditLimit': 5000}, 30000, 20000), isNotNull);
    expect(creditProblem({'balance': 0, 'creditAllowed': true, 'creditLimit': 50000}, 30000, 20000), isNull);
  });
}
