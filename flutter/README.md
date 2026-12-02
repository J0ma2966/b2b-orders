# OptoLink — мобильное приложение (Flutter)

Одно приложение для магазина, доставщика и поставщика. Работает с сервером через `/api/v1`
(описание: `docs/api.md` в корне репозитория). Рассчитано на плохую связь: данные хранятся
на телефоне, действия без связи встают в очередь и отправляются, когда связь появится.

## Устройство

- `lib/core/api.dart` — клиент `/api/v1`: токен, язык, ошибки `{error:{code,message,fields}}`.
  Нет ответа (сеть, таймаут, страница Wi‑Fi-входа вместо JSON) — `NetworkException`, а не ошибка.
- `lib/core/connection.dart` — есть ли связь с сервером; без связи сам проверяет `/health` (5 с … 1 мин).
- `lib/core/outbox.dart` — очередь действий на телефоне. `Idempotency-Key` создаётся при нажатии
  кнопки и не меняется при повторах; отказ по правилам (4xx) помечается и не держит остальные.
- `lib/core/local_store.dart` — JSON-документы на телефоне (атомарная запись).
- `lib/core/session.dart` — вход (пароль, код из Telegram), профиль `/me`, выход. Токен в Keystore.
- `lib/ui/offline_bar.dart` — полоска «Нет связи» / «Ждут отправки» / «Не отправлено».
- `lib/i18n.dart` — русский и узбекский (переводы как на сайте).

## Команды

```
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=API_URL=https://optolink.uz
# проверка по Wi‑Fi: адрес сервера меняется долгим нажатием на логотип на экране входа
flutter run --dart-define=API_URL=http://192.168.1.10:3000 --dart-define=DEV_SETUP=true
```

APK и сборка для Google Play — GitHub Actions, «Flutter app» (`.github/workflows/flutter.yml`).
Пакет `uz.b2borders.app` тот же, что у прежнего приложения, поэтому в Play это обновление.
