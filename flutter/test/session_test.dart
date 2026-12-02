import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:optolink/core/api.dart';
import 'package:optolink/core/connection.dart';
import 'package:optolink/core/local_store.dart';
import 'package:optolink/core/session.dart';

http.Response jsonRes(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

final meJson = {
  'user': {'id': 'u1', 'phone': '+998901234567', 'fullName': 'Али Валиев', 'mustChangePassword': false},
  'section': 'shop',
  'shops': [{'id': 's1', 'name': 'Барака', 'role': 'OWNER', 'active': true}],
  'suppliers': [],
};

void main() {
  test('login keeps working offline after restart; 401 signs out', () async {
    var online = true;
    var unauthorized = false;
    final store = MemoryStore();
    final tokens = MemoryTokenStore();
    late Session s;
    final api = ApiClient(
      baseUrl: 'https://example.uz',
      token: () => s.token,
      locale: () => 'uz',
      client: MockClient((r) async {
        if (!online) throw http.ClientException('offline');
        if (unauthorized) return jsonRes({'error': {'code': 'unauthorized', 'message': 'x'}}, 401);
        if (r.url.path.endsWith('/auth/login')) {
          expect(jsonDecode(r.body), {'phone': '+998901234567', 'password': 'secret123', 'locale': 'uz'});
          return jsonRes({'token': 'T1', 'passwordResetUntil': null, 'me': meJson});
        }
        if (r.url.path.endsWith('/me')) {
          expect(r.headers['Authorization'], 'Bearer T1');
          expect(r.headers['Accept-Language'], 'uz');
          return jsonRes(meJson);
        }
        return jsonRes({'ok': true});
      }),
    );
    s = Session(api, tokens, store, locale: () => 'uz');
    await s.init();
    expect(s.state, SessionState.signedOut);
    await s.login('+998901234567', 'secret123');
    expect(s.state, SessionState.signedIn);
    expect(s.me!.activeShop!['name'], 'Барака');

    // Перезапуск без связи: открывается сразу, с сохранённым профилем
    online = false;
    final s2 = Session(api, tokens, store, locale: () => 'uz');
    s = s2;
    await s2.init();
    expect(s2.state, SessionState.signedIn);
    expect(s2.me!.fullName, 'Али Валиев');

    // Токен отозван (блокировка, смена пароля на другом телефоне) — на экран входа
    online = true;
    unauthorized = true;
    await expectLater(s2.refreshMe(), throwsA(isA<ApiException>()));
    await Future<void>.delayed(Duration.zero);
    expect(s2.state, SessionState.signedOut);
    expect(await tokens.read(), isNull);
  });

  test('connection monitor follows server responses', () async {
    var online = true;
    final api = ApiClient(
      baseUrl: 'https://example.uz',
      token: () => null,
      locale: () => 'ru',
      client: MockClient((r) async => online ? jsonRes({'ok': true}) : throw http.ClientException('x')),
    );
    final conn = ConnectionMonitor(api);
    var restored = 0;
    conn.onRestored(() => restored++);
    online = false;
    expect(await conn.check(), isFalse);
    expect(conn.online, isFalse);
    online = true;
    expect(await conn.check(), isTrue);
    expect(conn.online, isTrue);
    expect(restored, 1);
    conn.dispose();
  });
}
