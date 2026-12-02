#!/usr/bin/env bash
# Тестовые данные на рабочем сервере: сохранить базу в отдельный файл, добавить тестовых поставщиков,
# магазины, доставщиков и заказы, потом убрать их или вернуть базу из сохранённого файла.
#
#   sudo b2b-test-data only         — на время теста на сайте ТОЛЬКО тестовые данные (и вход супер-админа):
#                                     настоящие сохраняются в файл и убираются с сайта до команды back
#   sudo b2b-test-data back         — тест окончен: вернуть настоящие данные из файла, сделанного only
#   sudo b2b-test-data save         — сохранить базу и фото в отдельные файлы (их не удаляет ночная очистка)
#   sudo b2b-test-data fill         — сохранить базу (как save) и добавить тестовые данные; печатает входы
#   sudo b2b-test-data logins       — ещё раз показать список тестовых входов
#   sudo b2b-test-data password     — выдать тестовым учёткам новый пароль
#   sudo b2b-test-data remove       — удалить только тестовые данные (настоящие остаются как есть)
#   sudo b2b-test-data list         — какие сохранённые файлы есть
#   sudo b2b-test-data restore ИМЯ  — вернуть базу и фото ровно к сохранённому состоянию
#
# fill добавляет тестовые данные рядом с настоящими: настоящие учётки, заказы и долги не меняются.
# Тестовые номера — +998 00 …, коды по SMS и Telegram на них не отправляются, вход — по паролю.
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/b2b-orders}"
APP_USER="${APP_USER:-b2b}"
DB_NAME="${DB_NAME:-b2b}"
UPLOAD_DIR="${UPLOAD_DIR:-/var/lib/b2b-orders/uploads}"
SNAP_DIR="${SNAP_DIR:-/var/backups/b2b-orders/saved}"
LOGINS_FILE="${LOGINS_FILE:-/root/b2b-test-logins.txt}"
SERVICE="${SERVICE:-b2b-orders}"
REAL_MARK="$SNAP_DIR/REAL-DATA" # имя файла с настоящими данными, сохранённого командой only
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo: sudo b2b-test-data $*" >&2; exit 1; }
as_app() { (cd "$APP_DIR" && sudo -u "$APP_USER" "$@"); }
seed() { as_app npm run --silent seed:test -- "$@"; }

save() {
  local name="${1:-saved_$(date +%Y-%m-%d_%H%M%S)}"
  [[ "$name" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Имя файла — только латинские буквы, цифры, точка, - и _" >&2; exit 1; }
  [ ! -e "$SNAP_DIR/$name.dump" ] || { echo "Файл $name уже есть — выберите другое имя" >&2; exit 1; }
  install -d -m 700 "$SNAP_DIR"
  echo "==> Сохраняю базу и фото: $name"
  # Не получилось — недоделанный файл убираем, чтобы его нельзя было принять за сохранение
  if ! sudo -u postgres pg_dump --format=custom "$DB_NAME" > "$SNAP_DIR/$name.dump"; then
    rm -f "$SNAP_DIR/$name.dump"; echo "Не удалось сохранить базу — ничего не изменено" >&2; exit 1
  fi
  if [ -d "$UPLOAD_DIR" ]; then
    tar -czf "$SNAP_DIR/$name.uploads.tar.gz" -C "$(dirname "$UPLOAD_DIR")" "$(basename "$UPLOAD_DIR")"
  fi
  chmod 600 "$SNAP_DIR/$name".*
  # Проверка, что файл читается: список содержимого должен открыться
  sudo -u postgres pg_restore --list < "$SNAP_DIR/$name.dump" >/dev/null
  echo "   Сохранено: $SNAP_DIR/$name.dump ($(du -h "$SNAP_DIR/$name.dump" | cut -f1))"
  [ -f "$SNAP_DIR/$name.uploads.tar.gz" ] && echo "   Фото:      $SNAP_DIR/$name.uploads.tar.gz ($(du -h "$SNAP_DIR/$name.uploads.tar.gz" | cut -f1))"
  echo "   Вернуть всё как было: sudo b2b-test-data restore $name"
}

restore() {
  local name="${1:-}"
  name="${name%.dump}"; name="$(basename "$name")"
  [ -n "$name" ] && [ -f "$SNAP_DIR/$name.dump" ] || { echo "Нет такого файла. Есть:" >&2; list >&2; exit 1; }
  echo "База и фото вернутся к состоянию «$name». Всё, что было сделано на сайте после этого"
  echo "(в том числе настоящие заказы и оплаты), пропадёт. Перед этим текущая база тоже сохранится."
  confirm
  save "before-restore_$(date +%Y-%m-%d_%H%M%S)"
  echo "==> Останавливаю сайт"
  systemctl stop "$SERVICE"
  trap 'systemctl start "$SERVICE"' EXIT
  echo "==> Возвращаю базу"
  sudo -u postgres dropdb --force "$DB_NAME"
  sudo -u postgres createdb -O "$APP_USER" "$DB_NAME"
  sudo -u postgres pg_restore --exit-on-error -d "$DB_NAME" < "$SNAP_DIR/$name.dump"
  if [ -f "$SNAP_DIR/$name.uploads.tar.gz" ]; then
    echo "==> Возвращаю фото"
    rm -rf "$UPLOAD_DIR.old" && mv "$UPLOAD_DIR" "$UPLOAD_DIR.old" 2>/dev/null || true
    tar -xzf "$SNAP_DIR/$name.uploads.tar.gz" -C "$(dirname "$UPLOAD_DIR")"
    chown -R "$APP_USER:$APP_USER" "$UPLOAD_DIR"
    rm -rf "$UPLOAD_DIR.old"
  fi
  # Если после сохранения код обновлялся, в базе могут не хватать новых таблиц — догоняем
  as_app npm run --silent db:deploy >/dev/null 2>&1
  systemctl start "$SERVICE"
  trap - EXIT
  wait_site
  echo "Готово: база и фото как в «$name»."
}

list() {
  [ -d "$SNAP_DIR" ] && ls -1 "$SNAP_DIR" | grep '\.dump$' | sed 's/\.dump$//' | while read -r n; do
    echo "  $n  ($(du -h "$SNAP_DIR/$n.dump" | cut -f1))"
  done || true
}

confirm() {
  [ "${YES:-}" = 1 ] && return
  read -r -p "Продолжить? Напишите да: " ok
  [ "$ok" = "да" ] || [ "$ok" = "yes" ] || { echo "Отменено"; exit 1; }
}

wait_site() { for _ in $(seq 1 30); do curl -fsS -o /dev/null http://127.0.0.1:3000/login 2>/dev/null && break; sleep 2; done; }

# Только тестовые данные: всё настоящее — в файл, с сайта убирается всё, кроме справочника территорий,
# настроек платформы и учёток супер-админа (чтобы вы могли войти как обычно).
only() {
  if [ -s "$REAL_MARK" ]; then
    echo "Настоящие данные уже сохранены в «$(cat "$REAL_MARK")» и убраны с сайта."
    echo "Сначала верните их: sudo b2b-test-data back"
    exit 1
  fi
  echo "Настоящие магазины, поставщики, заказы, долги и фото сохранятся в файл и исчезнут с сайта"
  echo "до команды «sudo b2b-test-data back». Всё, что сделают на сайте за это время, при возврате пропадёт."
  echo "Ваш вход супер-админа останется (войти надо будет заново)."
  confirm
  local name; name="real-data_$(date +%Y-%m-%d_%H%M%S)"
  save "$name"
  echo "$name" > "$REAL_MARK"; chmod 600 "$REAL_MARK"
  echo "==> Останавливаю сайт"
  systemctl stop "$SERVICE"
  trap 'systemctl start "$SERVICE"' EXIT
  echo "==> Убираю настоящие данные с сайта"
  sudo -u postgres psql -q -v ON_ERROR_STOP=1 -d "$DB_NAME" <<'SQL'
BEGIN;
DO $$ DECLARE t text; BEGIN
  SELECT string_agg(format('%I', tablename), ', ') INTO t FROM pg_tables
   WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'Territory', 'PlatformSetting', 'User');
  EXECUTE 'TRUNCATE ' || t || ' CASCADE';
END $$;
DELETE FROM "User" WHERE NOT "isSuperAdmin";
DELETE FROM "PlatformSetting" WHERE key = 'demoSeedCreatedAt';
COMMIT;
SQL
  if [ -d "$UPLOAD_DIR" ]; then find "$UPLOAD_DIR" -mindepth 1 -delete; fi
  echo "==> Добавляю тестовые данные"
  seed | show_logins
  systemctl start "$SERVICE"
  trap - EXIT
  wait_site
  echo
  echo "Сейчас на сайте только тестовые данные. После теста: sudo b2b-test-data back"
}

back() {
  [ -s "$REAL_MARK" ] || { echo "Нет отметки о сохранённых настоящих данных (команда only не запускалась). Файлы:"; list; exit 1; }
  local name; name="$(cat "$REAL_MARK")"
  restore "$name"
  rm -f "$REAL_MARK" "$LOGINS_FILE"
}

show_logins() {
  local out; out="$(cat)"
  # Пароль печатает только сам скрипт (в базе он зашифрован), поэтому список с паролем храним в файле,
  # который читает только root. Если пароля в выводе нет (данные уже были), прежний файл не трогаем.
  if ! grep -q 'один на всех тестовых' <<<"$out"; then
    echo "$out"
    [ -f "$LOGINS_FILE" ] && echo "Пароль — в прежнем списке: sudo b2b-test-data logins"
    return
  fi
  { echo "Тестовые входы OptoLink ($(date '+%d.%m.%Y %H:%M')), сайт и приложение: вход по номеру и паролю"; echo "$out"; } > "$LOGINS_FILE.tmp"
  chmod 600 "$LOGINS_FILE.tmp" && mv "$LOGINS_FILE.tmp" "$LOGINS_FILE"
  cat "$LOGINS_FILE"
  echo
  echo "Этот список сохранён в $LOGINS_FILE (посмотреть ещё раз: sudo b2b-test-data logins)"
}

case "${1:-}" in
  save) save "${2:-}" ;;
  fill)
    save "before-test_$(date +%Y-%m-%d_%H%M%S)"
    echo "==> Добавляю тестовые данные"
    seed | show_logins
    ;;
  password) seed --password | show_logins ;;
  logins) cat "$LOGINS_FILE" 2>/dev/null || echo "Списка нет: сначала sudo b2b-test-data fill" ;;
  remove)
    save "before-remove_$(date +%Y-%m-%d_%H%M%S)"
    echo "==> Удаляю только тестовые данные"
    seed --remove
    rm -f "$LOGINS_FILE"
    ;;
  only) only ;;
  back) back ;;
  list) list ;;
  restore)
    [ ! -s "$REAL_MARK" ] || echo "Внимание: настоящие данные сейчас в «$(cat "$REAL_MARK")». Вернуть их — sudo b2b-test-data back"
    restore "${2:-}" ;;
  *) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
