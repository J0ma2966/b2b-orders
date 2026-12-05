#!/usr/bin/env bash
# Обновление до свежего кода из GitHub: копия базы → git pull → зависимости → миграции → сборка → перезапуск.
#   sudo b2b-update            (ветка main)
#   sudo BRANCH=… b2b-update   (другая ветка, например для проверки PR)
# Сборка идёт на месте: пока она идёт (2–5 минут), часть страниц может отвечать ошибкой.
# Обновляйте в спокойное время (вечером). Если сборка упала — сайт поднимется после исправления и повторного запуска.
set -euo pipefail
APP_DIR=/opt/b2b-orders
APP_USER=b2b
BRANCH="${BRANCH:-main}"
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo: sudo b2b-update" >&2; exit 1; }
cd "$APP_DIR"
as_app() { sudo -u "$APP_USER" "$@"; }
notify() { [ -x /usr/local/sbin/b2b-notify ] && /usr/local/sbin/b2b-notify "$@" || true; }
# На время сборки сайт может не отвечать — проверки не тревожат 30 минут; итог обновления придёт в Telegram
[ -x /usr/local/sbin/b2b-monitor ] && /usr/local/sbin/b2b-monitor maintenance 30 || true
trap 'notify "❌ Обновление не удалось (строка $LINENO). Подробно: запустите sudo b2b-update ещё раз и посмотрите вывод"; [ -x /usr/local/sbin/b2b-monitor ] && /usr/local/sbin/b2b-monitor maintenance 0 || true' ERR

echo "==> Резервная копия перед обновлением"
/usr/local/sbin/b2b-backup

echo "==> Код ($BRANCH)"
OLD="$(as_app git rev-parse --short HEAD)"
as_app git fetch --quiet origin "$BRANCH"
as_app git checkout --quiet "$BRANCH"
as_app git merge --ff-only --quiet "origin/$BRANCH"
NEW="$(as_app git rev-parse --short HEAD)"
echo "   $OLD → $NEW"
as_app git log --oneline "$OLD..$NEW" | head -20

echo "==> Зависимости, миграции, сборка"
as_app npm ci --no-audit --no-fund
as_app npm run db:deploy
# </dev/null: Next.js не спрашивает в терминале «Upgrade now / Skip» и не меняет пакеты прямо на сервере.
# Обновления Next.js приходят только через репозиторий (PR в main), как и весь остальной код.
as_app npm run build </dev/null
echo "==> Перезапуск"
systemctl restart b2b-orders
for _ in $(seq 1 30); do curl -fsS -o /dev/null http://127.0.0.1:3000/login 2>/dev/null && break; sleep 2; done
curl -fsS -o /dev/null http://127.0.0.1:3000/login && echo "Готово: работает $NEW" || { echo "Сайт не отвечает: sudo journalctl -u b2b-orders -n 50" >&2; exit 1; }

# Бот в Telegram: кнопка меню «OptoLink» (сайт внутри Telegram) и описание. Без токена в .env ничего не делает
as_app npm run --silent telegram:login -- --menu || echo "! Кнопка меню бота не обновилась (сайт работает). Повторите: cd $APP_DIR && sudo -u b2b npm run telegram:login -- --menu" >&2
# Отдельный бот программы (сайт в Telegram + уведомления), если настроен: npm run telegram:app -- <токен>
as_app npm run --silent telegram:app -- --menu || echo "! Бот программы не обновился (сайт работает). Повторите: cd $APP_DIR && sudo -u b2b npm run telegram:app -- --menu" >&2

# Команды b2b-* и таймеры — из свежего кода: новые команды появляются после первого же обновления
bash deploy/install-commands.sh
command -v 7z >/dev/null || command -v 7zz >/dev/null || apt-get install -y -q 7zip >/dev/null 2>&1 || apt-get install -y -q p7zip-full >/dev/null 2>&1 || true
/usr/local/sbin/b2b-monitor maintenance 0
echo "$(date '+%d.%m %H:%M') · $OLD → $NEW" > /var/lib/b2b-orders-monitor/update_info
notify --quiet "⬆️ Платформа обновлена: $OLD → $NEW
$(as_app git log --oneline "$OLD..$NEW" | head -10)"
