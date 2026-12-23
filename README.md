# Календарь звонков (продолжение)

[![hexlet-check](https://github.com/ZaitsevY/ai-for-developers-project-387/actions/workflows/hexlet-check.yml/badge.svg)](https://github.com/ZaitsevY/ai-for-developers-project-387/actions)

Учебный fullstack-проект Хекслета: календарь записи на звонки без регистрации. Организатор
создаёт типы звонков, гость выбирает свободный слот на ближайшие две недели и бронирует
время. Контракт API описан на TypeSpec, из него генерируются OpenAPI-спецификация и
типизированный клиент для фронтенда.

Репозиторий продолжает первый проект: интегрируем работу агентов в GitHub-процесс —
задачи ведутся в issues, изменения проходят через `mise run check` и CI.

- Учебная программа: https://ru.hexlet.io/programs/ai-for-developers
- Исходная спецификация: https://files.hexlet.app/a/2ipc5m
- Решения первого проекта: https://github.com/ZaitsevY/ai-for-developers-project-386

## Демо

Публичная версия приложения: **https://call-booking-387-frql.onrender.com**

Сервис развёрнут на Render из корневого `Dockerfile`; конфигурация сервиса описана в
`render.yaml`. Бесплатный тариф Render засыпает после 15 минут без запросов, поэтому первый
запрос после паузы отвечает дольше обычного. Данные на бесплатном тарифе после перезапуска
не сохраняются — подробнее в разделе [«Деплой на Render и MCP»](#деплой-на-render-и-mcp).

## Возможности

- Один предопределённый организатор календаря, без авторизации.
- Создание типов звонков: название, описание, длительность 15 / 30 / 60 минут.
- Кабинет организатора: предстоящие записи и управление типами звонков.
- Запись гостя без регистрации: выбор типа звонка, дня и свободного слота.
- Окно бронирования: с завтрашнего дня на 14 календарных дней включительно.
- Рабочие часы: 09:00–18:00 по Москве, слоты выровнены по длительности типа звонка.
- Глобальный запрет пересечений: учитываются все типы звонков, частичные пересечения
  запрещены, встык — разрешено.
- Данные хранятся в JSON-файле, запись атомарная, одновременные заявки обрабатываются
  последовательно.
- Интерфейс на русском языке, время отображается в часовом поясе `Europe/Moscow`.
- Коммиты оформляются по Conventional Commits и проверяются Git-hook'ом.

## Стек

| Слой        | Технологии                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------ |
| Контракт    | TypeSpec 1.18, `@typespec/openapi3`, OpenAPI 3.0                                                 |
| SDK         | Orval 8.51, fetch-клиент, Zod-схемы, кастомный mutator                                           |
| API         | Node.js 26, TypeScript 5.9, Fastify 5, Zod 4, lowdb 7, async-mutex                               |
| Frontend    | React 19, Vite 8, React Router 8, TanStack Query 5, Tailwind CSS 4, shadcn/ui, React Hook Form 7 |
| Инструменты | mise, pnpm 12, Vitest 5, ESLint 10, Prettier 3, hk, pitchfork                                    |
| Качество    | Knip, syncpack, jactionlint, Hadolint, Betterleaks, OSV-Scanner, agnix, Renovate                 |
| Доставка    | Docker (multi-stage), Docker Compose, GitHub Actions                                             |

## Структура репозитория

```text
.
├── apps
│   ├── api                 # Fastify API, доменная логика, тесты, seed
│   └── web                 # React SPA
├── packages
│   ├── api-spec            # TypeSpec-контракт и сгенерированный OpenAPI
│   └── api-client          # сгенерированный SDK и Zod-схемы
├── scripts                 # setup, verify-codegen, lint-workflows, smoke, browser-test, performance
├── docs                    # архитектура, quality gates и детали реализации
├── mise.toml               # версии инструментов, задачи, hooks, daemons
├── hk.pkl                  # Git pre-commit hook через hk
├── Dockerfile
├── compose.yaml
├── render.yaml             # Blueprint Render: Docker-сервис на бесплатном тарифе
└── opencode.json           # MCP-сервер Render с ключом из RENDER_API_KEY
```

Подробнее об устройстве — в [docs/architecture.md](docs/architecture.md).

## Быстрый старт

Требуется [mise](https://mise.jdx.dev/). Версии Node.js, pnpm, hk и pitchfork
зафиксированы в `mise.toml`.

```bash
git clone https://github.com/ZaitsevY/ai-for-developers-project-387.git
cd ai-for-developers-project-387
mise install
mise run setup
mise run dev
```

`mise run setup` устанавливает зависимости, Chromium для Playwright и Git hooks через
hk. Отдельная команда `mise run hooks` переустанавливает их вручную.

После запуска:

- приложение — http://127.0.0.1:5173
- API — http://127.0.0.1:3000
- проверка здоровья — http://127.0.0.1:3000/api/health

`mise run dev` поднимает оба dev-сервера через mise daemons. На Windows при необходимости
запустите `mise daemons start` в отдельном терминале. Остановить серверы:
`mise daemons stop`.

Если mise не используется, понадобятся Node.js 26.14+ и pnpm 12.26+:

```bash
pnpm install
pnpm codegen
pnpm --filter @booking/web dev   # в одном терминале
pnpm --filter @booking/api dev   # в другом
```

На Windows PowerShell может блокировать `pnpm.ps1` / `npm.ps1` из-за execution policy.
Используйте `pnpm.cmd` или включите выполнение скриптов для текущего пользователя.

## Правила бронирования

- Окно начинается с завтрашнего дня (00:00 МСК) и занимает 14 календарных дней.
- Сетка слотов начинается в 09:00 МСК и шагает на длительность типа звонка; последний слот
  должен закончиться ровно в 18:00 МСК.
- Слот принимается только если он совпадает с началом слота в сетке для выбранного типа.
- Пересечения проверяются по полуинтервалу `[start, end)` среди всех записей сразу,
  поэтому частичное наложение запрещено, а записи встык — допустимы.
- Проверки и вставка выполняются внутри одной блокировки, поэтому две одновременные
  заявки на один слот не создадут двойную запись: вторая получит `409 SLOT_TAKEN`.
- В записи сохраняются снимки `meetingTypeTitle` и `durationMinutes`, чтобы история не
  зависела от последующих изменений типа звонка.

## API

Все маршруты доступны без авторизации — это осознанное допущение учебного проекта.

| Метод  | Путь                                   | Назначение           |
| ------ | -------------------------------------- | -------------------- |
| `GET`  | `/api/health`                          | Проверка живости     |
| `GET`  | `/api/owner`                           | Профиль организатора |
| `GET`  | `/api/meeting-types`                   | Список типов звонков |
| `POST` | `/api/meeting-types`                   | Создать тип звонка   |
| `GET`  | `/api/meeting-types/{id}`              | Тип звонка по id     |
| `GET`  | `/api/meeting-types/{id}/availability` | Слоты на 14 дней     |
| `POST` | `/api/bookings`                        | Забронировать слот   |
| `GET`  | `/api/bookings/{id}`                   | Запись по id         |
| `GET`  | `/api/owner/bookings/upcoming`         | Предстоящие записи   |

Ошибки возвращаются в формате [Problem Details](https://datatracker.ietf.org/doc/html/rfc7807)
с `application/problem+json` и полем `code`: `VALIDATION_ERROR`, `MEETING_TYPE_NOT_FOUND`,
`BOOKING_NOT_FOUND`, `SLOT_TAKEN`, `OUTSIDE_WINDOW`, `OUTSIDE_WORKING_HOURS`,
`INVALID_SLOT_ALIGNMENT`, `INVALID_DURATION`, `NOT_FOUND`, `INTERNAL_ERROR`.

Полная спецификация: [packages/api-spec/openapi/openapi.yaml](packages/api-spec/openapi/openapi.yaml).

## Генерация контракта и SDK

Единственный источник правды — `packages/api-spec/main.tsp`.

```bash
mise run codegen
```

Команда:

1. компилирует TypeSpec в `packages/api-spec/openapi/openapi.yaml`;
2. запускает Orval и генерирует `packages/api-client/src/generated/client.ts` и
   Zod-схемы в `packages/api-client/src/generated/schemas/`.

Сгенерированные файлы коммитятся. `mise run verify:codegen` проверяет, что после
повторной генерации артефакты не отличаются от закоммиченных.

## Команды

| Команда                   | Что делает                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| `mise run setup`          | Устанавливает зависимости workspace, Chromium и Git hooks (используется в hooks)                    |
| `mise run dev`            | Запускает API и web через mise daemons                                                              |
| `mise run codegen`        | Генерирует OpenAPI и SDK                                                                            |
| `mise run verify:codegen` | Проверяет актуальность сгенерированных артефактов                                                   |
| `mise run lint`           | `hk validate`, ESLint и Prettier                                                                    |
| `mise run typecheck`      | Проверка типов во всех пакетах                                                                      |
| `mise run test`           | Unit и integration-тесты API и web                                                                  |
| `mise run build`          | Сборка API и SPA                                                                                    |
| `mise run smoke`          | Сборка и smoke-проверка запущенного API                                                             |
| `mise run test:browser`   | Сборка и браузерные E2E-сценарии с настоящим сервером и артефактами                                 |
| `mise run perf`           | Сборка и проверка скорости отклика страниц приложения                                               |
| `mise run knip`           | Ищет неиспользуемые файлы, экспорты и зависимости                                                   |
| `mise run deps`           | Проверяет единые версии зависимостей в workspace                                                    |
| `mise run lint:workflows` | Проверяет GitHub Actions через jactionlint и ShellCheck                                             |
| `mise run lint:docker`    | Проверяет Dockerfile через Hadolint                                                                 |
| `mise run secrets`        | Ищет секреты в Git-истории через Betterleaks                                                        |
| `mise run agnix`          | Проверяет `AGENTS.md` и agent-конфигурацию                                                          |
| `mise run audit`          | Ищет уязвимости в зависимостях через OSV-Scanner                                                    |
| `mise run check`          | Полный набор проверок: codegen, lint, типы, тесты, безопасность, build, smoke, браузерный E2E, perf |
| `mise run hooks`          | Устанавливает Git hooks через hk (pre-commit и commit-msg)                                          |
| `mise run format`         | Форматирует проект Prettier                                                                         |

`mise run check` — та же команда, которую вызывает GitHub Actions и Git pre-commit hook
(`hk.pkl`). Это гарантирует одинаковые проверки локально и в CI.

Браузерный E2E (`scripts/browser-test.mjs`) выполняет два сценария: основной (гость
указывает тему «Обсудить проект», бронирует слот, видит тему на странице результата и в
кабинете организатора) и соседний негативный (201 эмодзи в теме показывает ошибку и
блокирует подтверждение без POST `/api/bookings`, после сокращения до 101 эмодзи ошибка
исчезает). Для каждого сценария сохраняются Playwright trace и ключевые скриншоты, а в
`browser-artifacts/summary.md` и `summary.json` — head SHA (`BROWSER_ARTIFACT_SHA` или
`git rev-parse HEAD`) и статусы сценариев. Каталог `browser-artifacts/` исключён из Git и
Prettier. В CI Linux-джоба загружает его как артефакт `browser-e2e-<head-sha>` даже при
падении проверки, чтобы человек мог скачать trace и сверить SHA и результат до merge.

Дополнительно проверяются GitHub Actions (jactionlint), Dockerfile (Hadolint),
зависимости (OSV-Scanner), Git-история на секреты (Betterleaks), мёртвый код (Knip),
версии пакетов (syncpack) и структура `AGENTS.md` (agnix). Раз в неделю
`.github/workflows/security.yml` повторяет security-проверки и валидирует Renovate.
Раз в сутки `.github/workflows/performance.yml` проверяет скорость отклика страниц и при
деградации создаёт issue только по новым находкам, сверяясь с открытыми issues.
Подробнее — в [docs/quality-gates.md](docs/quality-gates.md).

## Агент OpenCode в issues и PR

В репозитории подключён workflow [`.github/workflows/opencode.yml`](.github/workflows/opencode.yml):
по комментарию с упоминанием агент читает репозиторий и отвечает в том же issue или PR.

**События.** `issue_comment` (`created`) и `pull_request_review_comment` (`created`).
Событие `issue_comment` покрывает и комментарии в PR. Workflow берётся из ветки по
умолчанию, поэтому правки в нём действуют только после merge в `main`.

**Доступ.** Job выполняется, только если автор комментария — `OWNER`, `MEMBER` или
`COLLABORATOR`; остальные получают `skipped`. Комментарий бота `opencode-agent[bot]`
этому условию не соответствует, поэтому агент не запускает сам себя. Токен GitHub App
`opencode-agent` выдаётся через OIDC: `id-token: write` объявлен на уровне job,
`contents: read` — на уровне workflow.

**Модель.** `opencode/deepseek-v4.1-flash-free`, ключ хранится в секрете
`OPENCODE_API_KEY`. Сессия приватная (`share: "false"`), хотя репозиторий публичный.
Версия CLI закреплена через `VERSION: "1.19.6"`: action v1.2.28 вызывает
`opencode github run`, который удалён в opencode 2.x.

**Ограничения запуска.** `timeout-minutes: 30`; `concurrency` — по номеру issue или PR,
без отмены уже начатого запуска. Оба action закреплены полными SHA с версией в
комментарии. `opencode.json` в корне запрещает агенту обращаться к путям вне checkout
(`permission.external_directory: "deny"`).

**Лимит запусков на PR.** Перед checkout и вызовом модели шаг `Check run limit` считает
запускающие комментарии (`/oc` или `/opencode`) от `OWNER`/`MEMBER`/`COLLABORATOR` в
обычных и review-комментариях PR. По умолчанию разрешено не больше 3 запусков на PR;
порог задаётся переменной репозитория `OPENCODE_MAX_RUNS_PER_PR` (целое положительное
число). При превышении лимита шаг проверки получает head SHA PR через API GitHub, пишет
причину отказа («лимит запусков OpenCode на PR исчерпан»), счётчик, лимит, head SHA и
ссылку на логи запуска в лог, аннотацию `::error` и summary job, затем завершается с
ошибкой. Checkout и `Run OpenCode` пропускаются: модель не вызывается. На обычные issue
лимит не распространяется.

**Команды (`mentions`).** Action реагирует на два триггера без учёта регистра:
`/opencode` и `/oc`. Текст после упоминания — задача агенту. Набор явно:

| Команда                  | Где                           | Что делает                                  |
| ------------------------ | ----------------------------- | ------------------------------------------- |
| `/oc explain this issue` | issue или комментарий в PR    | разбирает задачу и отвечает объяснением     |
| `/opencode fix this`     | issue                         | создаёт ветку, вносит правки и открывает PR |
| `/oc <задача>`           | комментарий к строкам в PR    | правит код с учётом файла, строк и диффа    |
| `/opencode <задача>`     | issue, PR, review-комментарий | общая форма: любой запрос агенту            |

Упоминание может стоять и в конце фразы, например
`Delete the attachment from S3 when the note is removed /oc`.

**Результаты проверки.**

| Событие                                 | Запуск                                                                                            | Итог                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `/oc explain this issue` в issue #2     | [49117394666](https://github.com/ZaitsevY/ai-for-developers-project-387/actions/runs/49117394666) | success, 2m37s                      |
| повтор после добавления `opencode.json` | [49119369076](https://github.com/ZaitsevY/ai-for-developers-project-387/actions/runs/49119369076) | success, 3m03s                      |
| комментарий агента, а не человека       | [49117656047](https://github.com/ZaitsevY/ai-for-developers-project-387/actions/runs/49117656047) | skipped — сработала проверка автора |

Ответы агента: [issuecomment-7673477500](https://github.com/ZaitsevY/ai-for-developers-project-387/issues/2#issuecomment-7673477500)
и [issuecomment-7673806277](https://github.com/ZaitsevY/ai-for-developers-project-387/issues/2#issuecomment-7673806277).
В обоих случаях он назвал верные файлы и границы транзакции: `db.runExclusive` в
`booking-service.ts`, `Mutex` в `database.ts`, полуинтервалы `rangesOverlap` в `slots.ts`.

Сам workflow проверяется `jactionlint` в составе `mise run lint:workflows` и
`mise run check`. Единственная неизбежная находка `dangerous-triggers` (триггер по
комментарию) принята узким исключением в [`.github/jactionlint.yaml`](.github/jactionlint.yaml)
до 2027-06-30.

## Соглашение о коммитах

Сообщения коммитов следуют [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <краткое описание>
```

- `type` — один из `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`,
  `ci`, `chore`, `revert`;
- `scope` необязателен: `api`, `web`, `spec`, `client`, `docs`, `ci`, `docker`, `deps`;
- описание — в повелительном наклонении, строчными буквами, без точки в конце;
- заголовок желательно укладывать в 72 символа.

Примеры:

```text
feat(api): add global overlap check for bookings
fix(web): refresh availability after a taken slot
docs: describe the booking window
ci: run checks on ubuntu and windows
```

Проверка выполняется `commit-msg` hook'ом hk после `mise run hooks`. Неверное сообщение
блокирует коммит. Обходить hook через `--no-verify` не рекомендуется.

## Релизы

Релизы автоматизированы через [release-please](https://github.com/googleapis/release-please):
`.github/workflows/release-please.yml` на каждый push в `main` создаёт или обновляет release
pull request. В нём release-please поднимает версию в `package.json`, обновляет `CHANGELOG.md`
и публикует изменения по Conventional Commits. После merge release PR создаются Git-тег
`vX.Y.Z` и GitHub Release.

- конфигурация — `release-please-config.json` (стратегия `node`, разделы changelog на
  русском языке);
- текущая версия — `.release-please-manifest.json`;
- `feat` поднимает minor, `fix` и `perf` — patch, `!` или `BREAKING CHANGE` — major;
- токен — секрет `RELEASE_PLEASE_TOKEN`, без него используется `GITHUB_TOKEN`. Чтобы CI
  запускался на release PR, нужен personal access token в `RELEASE_PLEASE_TOKEN` и включённая
  настройка «Allow GitHub Actions to create and approve pull requests».

## Переменные окружения

| Переменная     | По умолчанию                 | Описание                     |
| -------------- | ---------------------------- | ---------------------------- |
| `HOST`         | `127.0.0.1`                  | Адрес прослушивания API      |
| `PORT`         | `3000`                       | Порт API (в Docker и деплое) |
| `DATA_DIR`     | `apps/api/data`              | Каталог JSON-базы            |
| `SEED_FILE`    | `apps/api/seed/db.seed.json` | Seed для первого запуска     |
| `WEB_DIST_DIR` | `apps/web/dist`              | Каталог собранного SPA       |
| `LOG_LEVEL`    | `info`                       | Уровень логов Fastify        |

Часовой пояс (`Europe/Moscow`) и длина окна (14 дней) заданы в коде и покрыты тестами.

## Docker

`Dockerfile` в корне репозитория собирает образ в два этапа: на этапе сборки ставятся
зависимости, генерируется контракт и собираются API и SPA; в рантайм попадают только
production-зависимости API, собранный фронтенд и непривилегированный пользователь `node`.
Контейнер автоматически запускает приложение командой `node api/dist/server.js`, слушает
`HOST=0.0.0.0` и порт из переменной `PORT` (по умолчанию `3000`), не требует внешней БД и
имеет healthcheck на `/api/health`.

```bash
docker compose up --build
```

Приложение будет доступно на http://127.0.0.1:3000. Порт берётся из переменной `PORT`
и для API, и для публикации контейнера; по умолчанию — `3000`. Другой порт:

```bash
PORT=8080 docker compose up --build
# приложение — http://127.0.0.1:8080
```

Данные хранятся в именованном томе `booking-data`; при первом запуске база создаётся из
seed. Контейнер работает от непривилегированного пользователя `node`, имеет healthcheck
на `/api/health`, который проверяет тот же порт из `PORT`.

Без Compose:

```bash
docker build -t call-booking .
docker run --rm -e PORT=8080 -p 8080:8080 -v booking-data:/app/data call-booking
```

Без тома `/app/data` данные живут только внутри контейнера и пропадают при его пересоздании.

## Деплой на Render и MCP

### Публичный стенд

- Приложение: https://call-booking-387-frql.onrender.com
- Проверка здоровья: https://call-booking-387-frql.onrender.com/api/health
- Кабинет организатора: https://call-booking-387-frql.onrender.com/owner

Сервис на Render создан как web service с runtime Docker, веткой `main`, планом `free`,
healthcheck `/api/health` и Dockerfile `./Dockerfile`. Та же конфигурация зафиксирована в
`render.yaml` и может быть применена как Blueprint. Порт на Render задаётся платформой через
переменную `PORT` и не захардкожен в репозитории.

На публичном стенде проверен полный сценарий: гость создал запись на свободный слот, запись
появилась в кабинете организатора в разделе «Предстоящие», повторная заявка на тот же слот и
заявка на пересекающийся слот другого типа звонка отклонены с `409 SLOT_TAKEN`. Браузерный
сценарий Playwright выполнен на публичном URL: главная → выбор слота → подтверждение записи →
запись в кабинете организатора.

### Подключение MCP Render

Проектная конфигурация лежит в `opencode.json` и подключает удалённый MCP-сервер Render
(`https://mcp.render.com/mcp`). Документация: [Render MCP Server](https://render.com/docs/mcp-server)
и [гайд Hexlet по деплою на Render](https://ru.hexlet.io/blog/posts/kak-deploit-prilozhenie-na-render-gayd-dlya-frontenderov-i-bekenderov).
Render не поддерживает dynamic client registration, поэтому OAuth-вход OpenCode с ним не
запускается; используется допустимый вариант с API-ключом из переменной окружения:

1. Создайте API-ключ в Render Dashboard → Account Settings → API Keys.
2. Задайте его в окружении, где запущен OpenCode, вне репозитория:

   ```powershell
   $env:RENDER_API_KEY = "rnd_ваш_ключ"
   ```

   Для постоянного использования можно прописать переменную пользователя Windows или
   экспортировать её в shell-профиле. В `opencode.json` хранится только ссылка
   `{env:RENDER_API_KEY}`, сам ключ в Git не попадает.

3. Перезапустите OpenCode или перечитайте конфигурацию и проверьте статус:

   ```powershell
   opencode.cmd mcp list
   ```

   Должно отображаться `✓ render connected`. В интерфейсе OpenCode список серверов доступен
   через `/mcps`.

Если используется OAuth-совместимый клиент, токены сессии хранятся в профиле клиента вне
репозитория; файлы с сессиями и ключами исключены из Git (`.env*` в `.gitignore`). После
подключения MCP агенту можно поручить создать сервис, проверить деплой и логи.

### Хранение данных на Render

На бесплатном тарифе Render файловая система контейнера эфемерная, постоянный диск не
подключается. Поэтому JSON-база `/app/data/db.json` **сбрасывается к seed-состоянию**:

- после перезапуска или повторного деплоя сервиса;
- после остановки сервиса за 15 минут простоя (бесплатный сервис засыпает).

Созданные на публичном стенде записи и новые типы звонков после этого исчезают. Локально в
Docker Compose данные сохраняются в томе `booking-data`. Для постоянного хранения на Render
нужен платный план с persistent disk, смонтированным в `/app/data`.

## Данные

- База — `apps/api/data/db.json` (в Docker — `/app/data/db.json`), обычный JSON-файл.
- При отсутствии файла он создаётся из `apps/api/seed/db.seed.json`.
- Запись выполняется атомарно: временный файл + переименование, под mutex.
- Чтобы сбросить локальные данные, удалите `apps/api/data/db.json` и перезапустите API.
- На бесплатном Render файловая система эфемерная: база сбрасывается к seed после
  перезапуска, деплоя или засыпания сервиса (см. раздел «Деплой на Render и MCP»).

## Ограничения учебного проекта

- Один организатор, заданный в seed; мультиаккаунтности и авторизации нет.
- Endpoint'ы организатора намеренно публичны.
- Нет отмены и переноса записи, уведомлений и интеграции с внешними календарями.
- Гость не оставляет контактных данных — запись идентифицируется по слоту и id.
- Поддерживается только часовой пояс `Europe/Moscow`.

## Проверка перед сдачей

```bash
mise run check
```

Команда должна завершиться успешно. Файл `.github/workflows/hexlet-check.yml` не
редактируется — он принадлежит проверяющей системе.

---

<details>
<summary>Автоматические тесты Хекслета</summary>

Тесты запускаются на каждый коммит. За запуск отвечает файл `.github/workflows/hexlet-check.yml` — не удаляйте и не переименовывайте ни его, ни репозиторий.

</details>

## О Хекслете

[Хекслет](https://ru.hexlet.io/) — школа программирования: авторские программы обучения с практикой, поддержкой наставников и реальными проектами, которые остаются в резюме. Этот репозиторий — один из таких проектов.
