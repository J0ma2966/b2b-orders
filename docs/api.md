# Мобильное API (`/api/v1`)

API для нового мобильного приложения (Flutter). Сайт им не пользуется и работает как раньше.
Машинное описание всех адресов (OpenAPI 3.1): `GET /api/v1/openapi.json` — его открывают
Swagger UI и Postman, по нему же можно сгенерировать клиент для Dart.

## Общие правила

- Адрес: `https://optolink.uz/api/v1/...`. Запросы и ответы — JSON (`Content-Type: application/json`).
- Вход: `POST /auth/login` или `POST /auth/code/verify` возвращают `token`. Его передают в каждом
  запросе: `Authorization: Bearer <token>`. Хранить в защищённом хранилище телефона
  (`flutter_secure_storage`).
- Токен действует 30 дней и сам продлевается, пока приложением пользуются. Это та же сессия, что
  у сайта: блокировка пользователя, смена пароля и «выйти» действуют сразу.
- Язык текстов ошибок: заголовок `Accept-Language: uz` или параметр `?lang=uz` (по умолчанию `ru`).
- Ошибка всегда в одном виде, с подходящим HTTP-статусом:

  ```json
  { "error": { "code": "invalid_credentials", "message": "Неверный телефон или пароль" } }
  ```

  `code` не меняется между версиями — по нему приложение решает, что делать; `message` показывают
  человеку. При ошибках в полях (`validation_error`) есть `fields`: `{ "phone": ["…"] }`.

| Статус | code | Что делать приложению |
| --- | --- | --- |
| 400 | `validation_error`, `bad_json`, `invalid_device_token`, `channel_unavailable` | показать ошибки у полей |
| 401 | `unauthorized` | токен недействителен — на экран входа |
| 401 | `invalid_credentials`, `invalid_code` | показать текст |
| 403 | `password_change_required` | открыть экран смены пароля |
| 403 | `account_blocked`, `forbidden` | показать текст |
| 404 | `not_found` | — |
| 429 | `too_many_attempts`, `too_many_requests`, `retry_later` | показать текст, не повторять сразу |
| 500 | `internal_error` | «попробуйте позже», запрос можно повторить |
| 503 | `send_failed` | код не отправлен, предложить другой способ |

Нет ответа вовсе (нет сети, таймаут) — это не ошибка сервера: приложение показывает «нет связи»
и работает с сохранёнными данными. Проверить связь: `GET /health`.

## Шаг 1. Вход и профиль (готово)

| Метод и адрес | Вход | Назначение |
| --- | --- | --- |
| `GET /health` | — | сервер доступен, его время |
| `POST /auth/login` | — | вход по телефону и паролю → токен |
| `GET /auth/code/request` | — | какие способы получения кода включены |
| `POST /auth/code/request` | — | запросить код (Telegram-бот или SMS) |
| `POST /auth/code/verify` | — | вход по коду → токен |
| `POST /auth/logout` | токен | выход |
| `GET /me` | токен | профиль, магазины, поставщики, раздел приложения |
| `PUT /me/context` | токен | выбрать магазин/поставщика, если их несколько |
| `POST /me/password` | токен | сменить пароль |
| `POST /devices`, `DELETE /devices` | токен | токен push (FCM / APNs) |
| `GET /openapi.json` | — | описание API |

### Пример: вход

```
POST /api/v1/auth/login
{ "phone": "+998901234567", "password": "…", "locale": "uz" }
```

```json
{
  "token": "p3J…",
  "tokenType": "Bearer",
  "expiresAt": "2027-01-01T04:00:00.000Z",
  "passwordResetUntil": null,
  "me": {
    "user": { "id": "…", "phone": "+998901234567", "fullName": "…", "email": null, "locale": "uz",
              "isSuperAdmin": false, "mustChangePassword": false, "pushEnabled": true, "telegramLinked": true },
    "section": "shop",
    "shops": [{ "id": "…", "name": "…", "status": "VERIFIED", "role": "OWNER", "active": true }],
    "suppliers": []
  }
}
```

`section` говорит, какой раздел открыть: `shop`, `courier`, `supplier`; `admin` — кабинет только
на сайте; `none` — у пользователя нет организации. У поставщика `isDeliverer: true` значит, что
ему доступен и раздел доставки.

### Вход по коду

1. `POST /auth/code/request` `{ "phone": "…", "channel": "TELEGRAM" }` → `{ "botUrl": "https://t.me/…" }`.
   Приложение открывает ссылку; человек нажимает Start (в первый раз — «Поделиться номером»),
   бот присылает 6 цифр. Для `SMS` `botUrl` равен `null`. Повторный запрос — не раньше чем через
   60 секунд (`retry_later`).
2. `POST /auth/code/verify` `{ "phone": "…", "code": "123456" }` → токен, как при входе по паролю.
   `passwordResetUntil` — до этого времени `POST /me/password` принимает новый пароль без старого
   (так делается «Забыли пароль?»).

Неудачные попытки пароля и кода считаются вместе: после 5 подряд вход закрыт на 15 минут (429).

### Временный пароль

Если `me.user.mustChangePassword = true` (пароль выдал администратор или владелец), работают
только `/me`, `/me/password`, `/devices` и `/auth/logout`; остальное отвечает
`403 password_change_required`.

## Дальше по плану

2. Магазин: каталог, корзина, оформление, заказы, долги.
3. Курьер: доставки, приёмка по QR, проблемы, наличные.
4. Поставщик: заказы, остатки, каталог.

Для плохой связи в этих шагах: списки с параметром «что изменилось с прошлого раза», ключ
повторной отправки (`Idempotency-Key`) у действий, уменьшенные фото.
