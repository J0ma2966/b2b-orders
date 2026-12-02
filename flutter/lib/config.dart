// Адрес сервера зашивается при сборке: flutter build apk --dart-define=API_URL=https://optolink.uz
// В отладочной сборке для проверки по Wi‑Fi (DEV_SETUP=true) адрес можно поменять на экране входа.
const String defaultApiUrl = String.fromEnvironment('API_URL', defaultValue: 'https://optolink.uz');
const bool devSetup = bool.fromEnvironment('DEV_SETUP');
const String appVersion = String.fromEnvironment('APP_VERSION', defaultValue: '2.0.0');
