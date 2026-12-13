# Качество и безопасность

`mise run check` — единая точка входа для локальной разработки, Git hooks и CI. Она
последовательно запускает все проверки ниже и завершается ошибкой при первой неудаче.

## Что входит в check

| Проверка    | Задача                    | Инструмент                   | Что ловит                                                     |
| ----------- | ------------------------- | ---------------------------- | ------------------------------------------------------------- |
| Контракт    | `mise run codegen`        | TypeSpec, Orval              | Рассинхронизацию `main.tsp`, OpenAPI и SDK                    |
| Drift       | `mise run verify:codegen` | `scripts/verify-codegen.mjs` | Незакоммиченные изменения сгенерированных файлов              |
| Линтер      | `mise run lint`           | hk, ESLint, Prettier         | Ошибки стиля и форматирования                                 |
| Типы        | `mise run typecheck`      | TypeScript                   | Несовпадения типов между пакетами                             |
| Тесты       | `mise run test`           | Vitest                       | Регрессии API и web                                           |
| Мёртвый код | `mise run knip`           | Knip                         | Неиспользуемые файлы, экспорты и зависимости                  |
| Версии      | `mise run deps`           | syncpack                     | Разные версии одной зависимости в workspace                   |
| Workflows   | `mise run lint:workflows` | jactionlint + ShellCheck     | Ошибки GitHub Actions, дубли trigger'ов, незапиненные actions |
| Dockerfile  | `mise run lint:docker`    | Hadolint                     | Опасные и неоптимальные инструкции образа                     |
| Секреты     | `mise run secrets`        | Betterleaks                  | Токены и ключи в Git-истории                                  |
| Agent-файлы | `mise run agnix`          | agnix                        | Проблемы структуры `AGENTS.md`                                |
| Уязвимости  | `mise run audit`          | OSV-Scanner                  | Известные CVE в `pnpm-lock.yaml`                              |
| Сборка      | `mise run build`          | TypeScript, Vite             | Ошибки production-сборки                                      |
| Smoke       | `mise run smoke`          | `scripts/smoke.mjs`          | Не работает собранное приложение и основной сценарий записи   |

`pre-commit` через hk сначала проверяет staged-изменения Betterleaks, затем запускает
весь `mise run check`. `commit-msg` проверяет Conventional Commits. Обходить hooks через
`--no-verify` нельзя.

## CI

- `.github/workflows/ci.yml` запускает `mise run check` на Ubuntu и Windows, затем
  собирает Docker-образ и проверяет, что контейнер на порту из `PORT` (в CI — не
  стандартном) отвечает на `/api/health` и отдаёт SPA.
- `.github/workflows/security.yml` раз в неделю запускает OSV-скан, проверку Git-истории
  на секреты и валидацию конфигурации Renovate.
- `.github/workflows/hexlet-check.yml` принадлежит проверяющей системе и не редактируется.

В `ci.yml` и `security.yml` actions запинены полными SHA. Обновляет их Renovate вместе с зависимостями.

## Исключения

Исключения должны быть узкими: конкретный путь или пакет, причина и решение человека.
Для security-исключений обязательна дата пересмотра.

| Файл               | Исключение                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `osv-scanner.toml` | `tar@7.5.24` игнорируется до 2027-01-31: TypeSpec 1.18 импортирует удалённый в tar 8 subpath `tar/extract`, исправленной 7.x нет. |
| `knip.config.ts`   | `@typespec/*` импортируются из `.tsp`, `pino-pretty` указан строкой в transport, экспорты shadcn/ui нужны для переиспользования.  |

При обновлении TypeSpec или появлении исправленного tar исключение нужно пересмотреть.

## Renovate

`renovate.json` включает `config:recommended`, пиннинг GitHub Actions по digest и
`minimumReleaseAge: 3 days`. Major-обновления требуют подтверждения через Dependency
Dashboard. Renovate работает как GitHub App; конфиг валидируется в `Security` workflow.

## Лицензии

Hadolint и ShellCheck распространяются под GPL-3.0, Renovate — под AGPL-3.0. Они
используются как локальные и CI-инструменты, не входят в поставляемое приложение.
Остальные гейты используют MIT, Apache-2.0 или ISC.
