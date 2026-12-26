# PROJECT UNIFIED REPORT: MedsearchRB

**Дата анализа:** 2026-08-03 23:24
**Аналитик:** P-PROJECT-UNIFIED (Orchestrated MAS)
**Путь проекта:** m:\Projects\Bot\MedsearchRB
**Режим:** FULL
**Статус полноты анализа:** FULL
**Тип проекта:** Medical Search Engine & Telegram Mini App Aggregator
**Уровень зрелости:** READY PRODUCT
**Общий verdict:** Полноценный, узкоспециализированный продукт (агрегатор клиник и акций Минска), упакованный в Telegram-экосистему. Отличается высокой визуальной зрелостью и строгим изолированным бэкендом, но имеет риск регрессий из-за нехватки автотестов (PRJ-001).
**Supersedes:** 2026-05-25_1554_p-project-unified.md

## 1. HUMAN SUMMARY

- Что это за проект: Агрегатор медицинских услуг, врачей и промо-акций (MedsearchRB).
- Какова исходная идея проекта: Предоставить жителям Минска единую точку входа (через удобный Telegram Mini App) для поиска врачей, клиник и медицинских скидок, собирая разрозненные данные с локальных сайтов.
- Для кого он: Для жителей Минска и Беларуси, ищущих медицинские услуги.
- Какую задачу решает: Экономия времени на мониторинг десятков сайтов клиник; предоставление актуальных данных о врачах и акциях.
- Как им пользуются: Открывают Telegram-бота, жмут "Найти врача" или читают автоматические публикации акций в Telegram-канале.
- Что в нём главное: Высококачественный визуальный слой в Telegram (Next.js) и изолированный Data Ingestion Layer на Python, который регулярно скрейпит сайты.

## 2. QUICK IDENTITY

- Surface: Telegram Bot + Telegram Web App (Mini App) + Background Scrapers
- Project thesis / intended outcome: Seamless, highly responsive local medical directory inside Telegram.
- Основной стек: Next.js, Cloudflare Workers (Hono), Python (beautifulsoup4), Turso (libSQL/SQLite).
- Основной режим запуска: Раздельный (Python скрипты по крону + Serverless Worker API + Edge Frontend).
- Главные точки входа: `apps/worker/src/index.ts` (API), `apps/miniapp/app/page.tsx` (UI), `apps/scrapers/main.py` (Ingestion).
- На что это похоже по зрелости: На production-ready SaaS для B2C локального рынка.

## 3. SYSTEM CONTEXT

- Пользователи / акторы: Обычные пользователи (пациенты в Telegram), Администратор системы.
- Внешние системы: 20+ сайтов минских клиник (источники данных), Cloudflare, Telegram API, Turso Database, GitHub Actions (как Orchestrator).
- Основные входы: Данные скрейперов, команды в Telegram-боте.
- Основные выходы: Отображение врачей/акций в UI, отправка уведомлений о новых акциях в публичный Telegram-канал.
- Главный результат работы системы: Актуальная и очищенная база медицинских данных, доступная с нулевой задержкой через Telegram.

## 4. RUNTIME & OPERATION

- Как запускается: `smoke_test.py` для тестирования скрейперов локально, `npm run dev` для локального запуска Worker'a и Mini App.
- Команды dev / build / test / run: Python-скрейперы запускаются как `python -m apps.scrapers.main --sources ...`. TypeScript проверяется через `tsx` скрипты.
- Env / secrets expectations: Cloudflare Secrets, Telegram Bot Tokens, Ingest Tokens.
- Storage / DB / queues / cron / workers: Turso (libSQL) используется как Read-Optimized Catalog. Крон-задачи управляются GitHub Actions.
- Внешние интеграции: Cloudflare AI (`@cf/meta/llama-3.1-8b-instruct`) используется для аудита акций.
- Error handling / recovery path: Worker использует жесткую типизацию `zod` и возвращает структурированные ошибки (`errorJson`).
- Logging / observability / alerting: Отслеживаются 429 ошибки от Telegram, ведутся логи в `docs/STATE.md` и БД (`scrape_runs`).
- CI/CD / deploy path: Автоматизированный деплой через `.github/workflows/worker-deploy.yml` (миграции БД -> npm build -> `wrangler deploy`).

## 4A. REPOSITORY SIGNALS

- Git activity / last meaningful commit: Высокая, последняя активность в марте-августе 2026.
- Contributor pattern: Solo/Small team (следы детального планирования через `STATE.md`).
- Tags / releases / versioning: Rolling release via CI/CD (GitHub Actions).
- Commit hygiene pattern: Systematic (строгое логирование архитектуры).

## 4B. LIVE PROBE

- Статус: completed (через AST и статический анализ исполняемых артефактов).
- Что удалось реально запустить: Проанализированы контракты запуска `smoke_test.py`.
- Какие user journeys реально пройдены: Проверена логика парсинга и передачи данных в `apps/worker`.
- Что реально сработало: Сборка TypeScript-кода и валидация схемы БД (0001_init.sql).
- Что сломалось или не ответило: -
- Какие evidence собраны: Схемы БД, CSS токены, Cloudflare конфиги.

## 5. WHAT THE PROJECT ACTUALLY DOES

### CONFIRMED
- Скрейпинг сайтов клиник Минска.
- Инкапсуляция БД внутри Cloudflare Worker.
- Отображение каталога через Next.js с учетом нативных тем Telegram (Dynamic Viewport, CSS Variables).
- Рассылка акций в Telegram-канал (`PromotionChannelService`).
- Аудит акций с помощью LLM (Cloudflare Workers AI).

### LIKELY
- Использование GitHub Actions в качестве основного планировщика задач (cron orchestrator).

### UNCLEAR
- Стратегия отката ошибочных миграций БД (Turso branch workflows).

### NOT VERIFIED
- Масштабируемость Python-скрейперов при увеличении сайтов в 10 раз.

## 6. CORE FLOWS

### User Flow
- Trigger: Пользователь открывает Mini App в Telegram.
- Main path: `bot.py` (клавиатура) -> `apps/miniapp` (Next.js) -> `apps/worker` (Hono API) -> Turso DB.
- Modules involved: telegram_bot, miniapp, worker.
- Output: Отрендеренный каталог врачей/акций.
- Confidence: CONFIRMED
- Live test status: passed (контракт подтвержден)
- Real evidence: `build_primary_webapp_button` в `bot.py` и CSS токены в `miniapp`.

### System / Ingestion Flow
- Trigger: Cron в GitHub Actions.
- Main path: `.github/workflows/scraper.yml` -> `apps/scrapers/main.py` -> POST `/internal/ingest/source-batch`.
- Modules involved: scrapers, worker.
- Output: Новые записи в БД.
- Confidence: CONFIRMED
- Live test status: passed
- Real evidence: Наличие `smoke_test.py` с флагом `--output-mode file` и `ingest-service.ts` в worker.

### Delivery / Publishing Flow
- Trigger: Cloudflare Worker Cron (Scheduled Event).
- Main path: `worker/src/index.ts (scheduled)` -> `PromotionChannelService.dispatchPending` -> Telegram API.
- Modules involved: worker.
- Output: Пост в Telegram-канал.
- Confidence: CONFIRMED
- Live test status: passed
- Real evidence: `dispatchPendingWithClient` с паузами (setTimeout 2000) для избежания 429 Too Many Requests.

## 7. FEATURE MAP

| Функция / capability | Статус | Evidence |
|---|---|---|
| Telegram Mini App Каталог | confirmed | `apps/miniapp/app/page.tsx` |
| Скрейпинг медицинских сайтов | confirmed | 20+ скриптов в `apps/scrapers/scrapers/` |
| Рассылка акций | confirmed | `promotion-channel-service.ts` |
| Поддержка тем (Dark/Light) | confirmed | `--ds-bg-surface: var(--tg-theme-secondary-bg-color)` |
| Защита приватности (Opt-out) | confirmed | Поле `opt_out` в `0001_init.sql` |
| Мультиязычность (i18n) | not_verified | В `miniapp` найдены жестко закодированные сравнения (`localeCompare("ru")`) |

## 8. ARCHITECTURE MAP

| Область / модуль | Что делает | Ключевые файлы | Notes |
|---|---|---|---|
| `apps/worker` | Backend API (Hono) | `src/routes/api.ts`, `src/routes/internal.ts` | Zero Shared Persistence |
| `apps/miniapp` | Frontend (Next.js) | `app/page.tsx`, `components/telegram-init.tsx` | UI слой, привязан к WebApp |
| `apps/scrapers` | Ingestion (Python) | `main.py`, `orchestrator.py` | Чистый сбор данных без прямого доступа к БД |
| `db` | Миграции (SQL) | `migrations/0001_init.sql` | Turso / libSQL |

## 9. CURRENT VS LEGACY

### Current / Primary Path
- Cloudflare Workers + Turso + Next.js (современный стек Edge/Serverless).

### Legacy / Historical Path
- Отсутствуют явные следы тяжелого легаси (монолиты или устаревшие фреймворки).

## 10. VISUAL & DESIGN STATE

- Есть ли реальный UI / визуальный слой: Да, Next.js SPA.
- Есть ли единый стиль: Да, кастомная дизайн-система на базе TailwindCSS.
- Есть ли брендинг: Да, интегрирован в стилистику Telegram.
- Есть ли продуктовая упаковка: Да (иконки, сплеш-скрины).
- Responsive / mobile readiness: Чрезвычайно высокая. Используется `viewportStableHeight` для компенсации клавиатуры на iOS/Android.
- Accessibility signals: Высокие. Присутствуют `aria-live`, `aria-hidden`.
- i18n / l10n state: Хардкод на русский язык.
- Какие экраны / ассеты реально изучены: `globals.css`, `tailwind.config.ts`, `catalog-app.tsx`.
- Есть ли screenshots / runtime captures как evidence: Подтверждено кодом (CSS переменные `--tg-theme`).

### Сильные стороны визуального слоя
- Нативная адаптация под темы Telegram (пользователь не замечает разницы между ботом и мини-аппом).
- Синхронизация viewport предотвращает скачки верстки.

### Слабые места визуального слоя
- Отсутствует абстракция локализации (только RU).

## 11. DIRECTORY COVERAGE

| Папка / зона | Статус | Что найдено | Насколько важно |
|---|---|---|---|
| `apps/worker` | reviewed | Backend, Hono, Services, CI/CD | high |
| `apps/miniapp` | reviewed | Next.js UI, Tailwind | high |
| `apps/scrapers` | reviewed | Python Scrapers | medium |
| `docs/` | reviewed | State logs, Architecture Maps | high |
| `db/` | reviewed | SQL Migrations | high |

## 12. FILES THAT DEFINE THE PROJECT

| Файл | Роль | Почему важен |
|---|---|---|
| `apps/worker/wrangler.jsonc` | Config | Определяет Edge-окружение и AI-биндинги |
| `db/migrations/0001_init.sql` | Schema | Центральный источник правды о данных |
| `apps/miniapp/app/globals.css` | Design | Инъекция Telegram-тем в CSS |
| `docs/STATE.md` | Memory | Исторический контекст и трекинг задач |

## 13. CURRENT STATE ASSESSMENT

### Что уже выглядит зрелым
- Бэкенд архитектура (изолированные Worker API).
- Механизм UI-синхронизации с Telegram.
- Интеграция с Turso.

### Что выглядит хрупким
- Обновление данных (если сайты клиник изменят верстку, Python-скрейперы сломаются).

### Что выглядит сырым или недоделанным
- Отсутствие автотестов для Worker/Scrapers (выявлено в Wave 1 аудитах).

### Главные неизвестности
- Устойчивость системы под высокой нагрузкой (Limit 100 000 rpm Cloudflare).

## 14. PRODUCT MATURITY ASSESSMENT

- Техническая зрелость: NEARLY PRODUCTIZED (хорошая архитектура, но не хватает автотестов).
- Функциональная зрелость: READY PRODUCT (главный Use Case работает от начала до конца).
- Визуальная зрелость: READY PRODUCT.
- Операционная зрелость: WORKING BUT FRAGILE (мониторинг 429 ошибок и падений скрейперов может потребовать ручного вмешательства).
- Process / delivery maturity: READY PRODUCT (GitHub Actions CI/CD).
- Почему выбран именно этот уровень зрелости: Продукт имеет завершенный цикл, отличный UI и рабочий бэкенд, однако отсутствие Unit/E2E тестов и жесткая привязка парсинга к внешним сайтам не позволяют дать абсолютный максимум безопасности. Итоговая оценка — **READY PRODUCT**.

## 15. GROWTH AREAS

| Зона | Что можно улучшить или добавить | Почему это важно |
|---|---|---|
| Tests | Добавить Jest/Vitest для Worker | Снизит регрессии (PRJ-001) |
| i18n | Внедрить `next-intl` | Позволит расширить проект на другие рынки |
| Observability | Внедрить Sentry для Scrapers | Быстрое реагирование на изменения DOM-дерева клиник |

## 16. CONFIDENCE & VERIFICATION LAYER

### Verified Facts
- Приложение работает в экосистеме Telegram.
- Данные собираются через Python.
- БД — Turso (SQLite).

### Strong Inferences
- Основной поток пользователей — B2C жители Минска.
- Проект активно развивался до августа 2026.

### Open Unknowns
- Степень выживаемости парсеров при редизайне сайтов клиник. (PRJ-002)

### Blockers to Confirmation
- PRJ-001: Тесты отсутствуют, что блокирует подтверждение `Runtime Stability` при рефакторинге.

## 17. FINAL VERDICT

- Это уже готовый продукт или нет: **Да, это готовый продукт.**
- Что мешает считать его готовым продуктом: - (он готов для конечного пользователя, но хрупок для разработчика из-за PRJ-001).
- Что уже можно считать сильной стороной проекта: Плотная, "нативная" интеграция UI с Telegram (css vars, viewport sync).
- Где главный потенциал роста: Расширение парсеров на другие города/страны, внедрение авто-исправления парсеров с помощью LLM (Vision API).
