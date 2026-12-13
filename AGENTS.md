# Project

Fullstack-приложение для записи на звонки: Fastify API, React SPA и контракт TypeSpec.
Текст интерфейса — на русском. Время хранится и передаётся в UTC, отображается и
рассчитывается в `Europe/Moscow`.

## Build and test

- `mise run setup` — установить зависимости и Git hooks.
- `mise run dev` — поднять API и web через mise daemons.
- `mise run check` — полная проверка перед коммитом.

## Единая проверка

- Перед завершением изменения запускай `mise run check`. Это тот же набор, который
  вызывают `hk` pre-commit и GitHub Actions.
- Не обходи хуки через `--no-verify` и не отключай проверки, чтобы «прошло».
- `mise run audit` проверяет зависимости через OSV; он входит в `check` и дополнительно
  запускается по расписанию в workflow `Security`.

## Сгенерированные файлы

Никогда не редактируй вручную:

- `packages/api-spec/openapi/**`;
- `packages/api-client/src/generated/**`.

Источник правды — `packages/api-spec/main.tsp`. После изменения контракта запусти
`mise run codegen`; `mise run verify:codegen` падает, если артефакты устарели.

## Инварианты

- Записи не пересекаются глобально, включая разные типы звонков и одновременные запросы.
  Проверки и вставка должны оставаться внутри `db.runExclusive`.
- Сетка слотов: 09:00–18:00 МСК, шаг равен длительности; интервалы полуоткрытые
  `[start, end)`; окно — с завтрашнего дня на 14 календарных дней.
- В записи хранятся снимки `meetingTypeTitle`, `durationMinutes` и `end`.
- API — ESM/NodeNext: относительные импорты в `apps/api` требуют расширение `.js`.
- Не добавляй base URL в сгенерированный клиент: маршруты TypeSpec уже содержат `/api`,
  иначе получится `/api/api`.
- База API создаётся при запуске из `apps/api/seed/db.seed.json`; runtime-файл БД
  не коммить, для сброса удали его.

## Правила репозитория

- Коммиты — Conventional Commits; формат проверяет `commit-msg` hook.
- Не редактируй `.github/workflows/hexlet-check.yml` и не переименовывай репозиторий.
- Исключение для линтера допустимо только узкое (путь + правило), с причиной и решением
  человека. Исключения, скрывающие security-находку, обязаны иметь дату пересмотра.
- Приложение должно собираться и запускаться в Docker; локальная сборка образа не
  заменяет Docker job в CI.
- Контейнер слушает порт из `PORT` (по умолчанию `3000`). Не хардкодь порт в
  healthcheck, Compose и CI: деплой и автоматическая проверка передают свой `PORT`.

## Agent skills

### Issue tracker

Задачи живут в GitHub Issues этого репозитория, через `gh` CLI. См. `docs/agents/issue-tracker.md`.

### Triage labels

Пять канонических ролей, строки меток совпадают с именами ролей. См. `docs/agents/triage-labels.md`.

### Domain docs

Single-context: один `GLOSSARY.md` в корне плюс `docs/adr/`. См. `docs/agents/domain.md`.
