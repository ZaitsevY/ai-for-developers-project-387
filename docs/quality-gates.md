# Качество и безопасность

`mise run check` — единая точка входа для локальной разработки, Git hooks и CI. Она
последовательно запускает все проверки ниже и завершается ошибкой при первой неудаче.

## Что входит в check

| Проверка       | Задача                    | Инструмент                              | Что ловит                                                                                                |
| -------------- | ------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Контракт       | `mise run codegen`        | TypeSpec, Orval                         | Рассинхронизацию `main.tsp`, OpenAPI и SDK                                                               |
| Drift          | `mise run verify:codegen` | `scripts/verify-codegen.mjs`            | Незакоммиченные изменения сгенерированных файлов                                                         |
| Линтер         | `mise run lint`           | hk, ESLint, Prettier                    | Ошибки стиля и форматирования                                                                            |
| Типы           | `mise run typecheck`      | TypeScript                              | Несовпадения типов между пакетами                                                                        |
| Тесты          | `mise run test`           | Vitest                                  | Регрессии API и web                                                                                      |
| Мёртвый код    | `mise run knip`           | Knip                                    | Неиспользуемые файлы, экспорты и зависимости                                                             |
| Версии         | `mise run deps`           | syncpack                                | Разные версии одной зависимости в workspace                                                              |
| Workflows      | `mise run lint:workflows` | jactionlint + ShellCheck                | Ошибки GitHub Actions, дубли trigger'ов, незапиненные actions                                            |
| Dockerfile     | `mise run lint:docker`    | Hadolint                                | Опасные и неоптимальные инструкции образа                                                                |
| Секреты        | `mise run secrets`        | Betterleaks                             | Токены и ключи в Git-истории                                                                             |
| Agent-файлы    | `mise run agnix`          | agnix                                   | Проблемы структуры `AGENTS.md`                                                                           |
| Уязвимости     | `mise run audit`          | OSV-Scanner                             | Известные CVE в `pnpm-lock.yaml`                                                                         |
| Сборка         | `mise run build`          | TypeScript, Vite                        | Ошибки production-сборки                                                                                 |
| Smoke          | `mise run smoke`          | `scripts/smoke.mjs`                     | Не работает собранное приложение и основной сценарий записи                                              |
| Браузерный E2E | `mise run test:browser`   | Playwright + `scripts/browser-test.mjs` | Гость не доходит до подтверждения записи, тема не сохраняется, негативный сценарий не блокирует отправку |
| Скорость       | `mise run perf`           | `scripts/performance.mjs`               | Деградацию p95 отклика страниц, статики и API                                                            |

`pre-commit` через hk сначала проверяет staged-изменения Betterleaks, затем запускает
весь `mise run check`. `commit-msg` проверяет Conventional Commits. Обходить hooks через
`--no-verify` нельзя.

## CI

- `.github/workflows/ci.yml` запускает `mise run check` на Ubuntu и Windows, затем
  собирает Docker-образ и проверяет, что контейнер на порту из `PORT` (в CI — не
  стандартном) отвечает на `/api/health` и отдаёт SPA. На Linux перед проверкой ставятся
  системные зависимости Chromium для браузерного E2E. Linux-джоба также загружает
  `browser-artifacts` (trace, скриншоты, `summary.md`/`summary.json` с head SHA) как
  артефакт `browser-e2e-<head-sha>` через `actions/upload-artifact` с `if: always()`, чтобы
  артефакт оставался доступен и при падении проверки. Для PR в `BROWSER_ARTIFACT_SHA`
  передаётся `github.event.pull_request.head.sha`, для push в `main` — `github.sha`.
- `.github/workflows/security.yml` раз в неделю запускает OSV-скан, проверку Git-истории
  на секреты и валидацию конфигурации Renovate.
- `.github/workflows/performance.yml` раз в сутки в 17:00 UTC (и вручную через
  `workflow_dispatch`) запускает `mise run perf`: измеряет p95 отклика страниц SPA, статики
  и ключевых API-маршрутов собранного приложения. Параметры проверки заданы в
  `scripts/performance.mjs`. Параллельные запуски запрещены через `concurrency`. При
  деградации создаёт issue с меткой `performance` только по новым находкам и переиспользует
  уже открытые issues с этой меткой по маркеру маршрута.
- `.github/workflows/release-please.yml` на push в `main` поддерживает release pull request:
  release-please поднимает версию в `package.json` и `CHANGELOG.md` по Conventional Commits.
- `.github/workflows/opencode.yml` обрабатывает команды `/oc` и `/opencode` в issue и PR,
  включает защиту автора, fork-guard, лимит запусков на PR и агентские правки с созданием PR.
- `.github/workflows/agent-triage.yml` автоматически триажит новые и обновлённые issues по
  пяти каноническим меткам; `.github/workflows/agent-review.yml` публикует авторевью PR с
  inline-замечаниями по diff; `.github/workflows/agent-report.yml` раз в сутки формирует
  артефакт отчёта и заводит issues по новым находкам с меткой `agent-finding`.
- `.github/workflows/hexlet-check.yml` принадлежит проверяющей системе и не редактируется.

В `ci.yml`, `security.yml`, `performance.yml`, `release-please.yml`, `opencode.yml` и
агентских workflows actions запинены полными SHA. Обновляет их Renovate вместе с
зависимостями. Устройство агентских workflows и промпты описаны в
[docs/agents/workflows.md](docs/agents/workflows.md).

## Релизы

Release-please настроен через `release-please-config.json` и `.release-please-manifest.json`
(текущая версия — в `.release-please-manifest.json`, синхронизированном с `package.json`;
теги вида `v1.2.3`). После merge release PR создаются Git-тег и
GitHub Release, а `CHANGELOG.md` обновляется разделами на русском языке. Типы `ci`, `chore`,
`refactor` и `style` в changelog не попадают.

## PR и независимое ревью

- Шаблон PR — `.github/PULL_REQUEST_TEMPLATE.md`: Summary, связи с issue, спецификацией и
  тикетами, Evidence, Проверки (выбор по последствиям ошибки), Merge Danger (Door, Blast
  Radius), Откат и чек-лист человека перед merge.
- Изменения правил календаря и бронирования проходят независимое ревью по критериям из
  `REVIEW.md`. Все замечания разбираются с исправлением или обоснованным отклонением, хотя бы
  одно превращается в тест, правило линтера или уточнение инструкций; журнал ревью ведётся в
  `REVIEW.md`.

Workflow использует секрет `RELEASE_PLEASE_TOKEN`, а без него — `GITHUB_TOKEN`. Для запуска
CI на release PR нужен personal access token в `RELEASE_PLEASE_TOKEN` (ресурсы, созданные
`GITHUB_TOKEN`, не запускают другие workflows). В настройках репозитория должно быть включено
«Allow GitHub Actions to create and approve pull requests».

## Исключения

Исключения должны быть узкими: конкретный путь или пакет, причина и решение человека.
Для security-исключений обязательна дата пересмотра.

| Файл                       | Исключение                                                                                                                                                                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `osv-scanner.toml`         | `tar@7.5.24` игнорируется до 2027-01-31: TypeSpec 1.18 импортирует удалённый в tar 8 subpath `tar/extract`, исправленной 7.x нет.                                                                                                                                                    |
| `knip.config.ts`           | `@typespec/*` импортируются из `.tsp`, `pino-pretty` указан строкой в transport, экспорты shadcn/ui нужны для переиспользования; `scripts/agent/*.mjs` перечислены в `workspaces["."].entry`, потому что Knip не видит запуск скриптов из workflow с checkout PR в подкаталог `pr/`. |     |
| `.github/jactionlint.yaml` | `dangerous-triggers` только для `.github/workflows/opencode.yml` до 2027-06-30: триггер по комментарию — сама фича; job проверяет `OWNER`/`MEMBER`/`COLLABORATOR`, trust-скрипты из default branch, preflight и не передаёт секреты дочернему процессу.                              |

При обновлении TypeSpec или появлении исправленного tar исключение нужно пересмотреть.
Исключение jactionlint пересматривается до указанной даты или при изменении триггеров.

## Renovate

`renovate.json` включает `config:recommended`, пиннинг GitHub Actions по digest и
`minimumReleaseAge: 3 days`. Major-обновления требуют подтверждения через Dependency
Dashboard. Renovate работает как GitHub App; конфиг валидируется в `Security` workflow.

## Лицензии

Hadolint и ShellCheck распространяются под GPL-3.0, Renovate — под AGPL-3.0. Они
используются как локальные и CI-инструменты, не входят в поставляемое приложение.
Остальные гейты используют MIT, Apache-2.0 или ISC.
