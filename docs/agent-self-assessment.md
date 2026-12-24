# Самооценка агентской интеграции

Дата: 2026-12-24. Основание: требования по интеграции GitHub-агента (14 пунктов) и
фактическое состояние репозитория `ZaitsevY/ai-for-developers-project-387` на ветке `main`
(`8c06616`, release `v1.4.0`). Изменения подготовлены в отдельной ветке и PR; до merge в
`main` новые workflows из PR не активны на ветке по умолчанию.

## Итоговая таблица

| №   | Пункт требования                                                 | Статус                   | Где и как выполнено                                                                                                                                                                                                                                                                                                                                                           | Что осталось / ограничение                                                                                                                                                                                           |
| --- | ---------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Автотриаж новых/обновлённых issues по каноническим ролям         | Готово (код и workflow)  | `.github/workflows/agent-triage.yml`, `scripts/agent/triage.mjs`, `docs/agents/prompts/triage.md`; 5 меток, создание отсутствующих меток, upsert комментария, fallback `needs-triage`                                                                                                                                                                                         | Живой запуск произойдёт после merge workflow в `main`; для fallback-метки `ready-for-human` создана вручную (см. п. 12)                                                                                              |
| 2   | Авторевью PR: вердикт, summary, inline-замечания                 | Готово (код и workflow)  | `.github/workflows/agent-review.yml`, `scripts/agent/review.mjs`, промпт `review.md` + критерии `REVIEW.md`; валидация path/line по diff, fallback в тело, дедуп по head SHA                                                                                                                                                                                                  | Живой запуск на следующем PR после merge; скрипты берутся из checkout ветки по умолчанию. Если PR добавляет workflow впервые, шаг проверки не находит скрипты в default branch и пропускает запуск с notice до merge |
| 3   | Плановый агентский отчёт по расписанию                           | Готово (код и workflow)  | `.github/workflows/agent-report.yml` (`0 6 * * *` + `workflow_dispatch`), `scripts/agent/report.mjs`, промпт `scheduled-report.md`                                                                                                                                                                                                                                            | После merge проверяется `gh workflow run agent-report.yml`; артефакт и issues создаются реальным запуском                                                                                                            |
| 4   | Артефакт отчёта и отсутствие коммитов отчётов в Git              | Готово                   | `AGENT_REPORT_DIR=${{ runner.temp }}/agent-reports`, `actions/upload-artifact@v4.6.2` (`agent-report-<run_id>-<attempt>`), файлы `report.md`, `report.json`, `context.md`, промпт и события                                                                                                                                                                                   | Артефакт будет доступен после первого запуска; каталог отчётов не входит в Git                                                                                                                                       |
| 5   | Автосоздание issue по находкам с дедупликацией                   | Готово                   | `report.mjs`: метка `agent-finding`, маркер `<!-- agent-report-finding: <id> -->`, поиск открытых issues с меткой, создание только новых                                                                                                                                                                                                                                      | Проверка на реальном запуске после merge; метка `agent-finding` создана в репозитории (п. 12)                                                                                                                        |
| 6   | Интерактивные команды `/oc` и `/opencode`, включая `fix`         | Готово (код и workflow)  | `.github/workflows/opencode.yml`, `scripts/agent/preflight-comment.mjs`, `scripts/agent/comment.mjs`, промпты `answer.md` и `fix.md`; issue → ветка/PR с `Closes #N`, PR → коммит в head-ветку, review-комментарий → контекст path/line/diff_hunk и ответ в тред                                                                                                              | Живая демонстрация `fix` заблокирована отсутствием секрета `AGENT_GITHUB_TOKEN` (см. п. 13)                                                                                                                          |
| 7   | Схема токенов: `GITHUB_TOKEN`, `AGENT_GITHUB_TOKEN`, ключ модели | Готово                   | README, `docs/agents/workflows.md`, `AGENTS.md`: `GITHUB_TOKEN` — комментарии/метки/ревью; `AGENT_GITHUB_TOKEN` — push и создание PR (fine-grained PAT); `OPENCODE_API_KEY` — модель; минимальные `permissions` в каждом workflow                                                                                                                                             | В репозитории есть `OPENCODE_API_KEY`, но нет `AGENT_GITHUB_TOKEN` — владелец должен создать PAT и добавить секрет                                                                                                   |
| 8   | Безопасность: доверенные авторы, fork-guard, защита от инъекций  | Готово                   | Проверка `OWNER`/`MEMBER`/`COLLABORATOR`, пропуск ботов, fork-guard в preflight и job `if` авторевью, запрет head-ветки по умолчанию, доверенный checkout в корне + PR в `pr/`, промпты помечают ввод как недоверенный                                                                                                                                                        | Остаточный риск: GitHub Actions выполняет workflow из PR для same-repo PR; защита строится на доверии к коллабораторам и на отсутствии записи секретов вне trusted checkout                                          |
| 9   | Изоляция OpenCode и запрет опасных инструментов                  | Готово                   | `install-opencode.mjs` (1.19.6, sha512), `opencode-runner.mjs`: `OPENCODE_DISABLE_PROJECT_CONFIG=true`, `OPENCODE_CONFIG_CONTENT` с `"*": "deny"`, `external_directory: "deny"`, `share: disabled`; read-only набор `read/glob/grep/list`, для fix добавлен `edit`; из env удалены GitHub-токены и `RENDER_API_KEY`                                                           | Дочерний процесс — сторонний бинарник; версия закреплена и проверяется по sha512                                                                                                                                     |
| 10  | Лимиты, конкурентность, таймауты, идемпотентность                | Готово                   | `OPENCODE_MAX_RUNS_PER_PR` (по умолчанию 3) с подсчётом обычных и review-комментариев, `::error`/summary/комментарий при отказе; `concurrency` и `timeout-minutes: 30` (20 у триажа); маркеры и дедуп по SHA/id                                                                                                                                                               | Лимит учитывает и текущий комментарий; ручной `workflow_dispatch` отчёта не ограничен расписанием, но `concurrency` не допускает параллельных запусков                                                               |
| 11  | Коммиты и PR агента по правилам репозитория                      | Готово                   | Conventional Commits с валидацией `commitMessage`, fallback `fix: ... (#N)`, `Closes #N` в теле PR, тело по разделам `.github/PULL_REQUEST_TEMPLATE.md`, подпись модели и ссылка на логи; `AGENT_GITHUB_TOKEN` для запуска CI/ревью                                                                                                                                           | Коммиты, созданные агентом, не проходят локальный `commit-msg` hook до push; формат проверяется скриптом и CI/авторевью                                                                                              |
| 12  | Метки и документация                                             | Готово                   | Созданы `ready-for-human` и `agent-finding`; README обновлён (команды, токены, workflows, лимиты), добавлены `docs/agents/workflows.md`, промпты, обновлены `AGENTS.md` и `docs/quality-gates.md`                                                                                                                                                                             | Метки создаются и скриптами `ensureLabel` при отсутствии; внешние метки GitHub могли быть созданы вручную                                                                                                            |
| 13  | Демонстрация: агентские PR и правки по комментариям              | Частично / заблокировано | Локально 17 dry-run сценариев с JS-фикстурами `gh` и OpenCode (`GH_BIN`/`OPENCODE_BIN`): preflight, автотриаж, авторевью, отчёт, ответы `/oc`/`/opencode`, issue fix с веткой/коммитом/push/PR в локальный bare-репозиторий и PR fix с коммитом в head-ветку; после merge планируется живая демонстрация `/opencode fix` в issue и PR, авторевью и `workflow_dispatch` отчёта | Нет секрета `AGENT_GITHUB_TOKEN`; создать PAT через API нельзя. Живые прогоны невозможны до добавления секрета владельцем и merge workflows в `main`                                                                 |
| 14  | Проверки и узкие исключения                                      | Готово                   | `mise run check` пройден локально: codegen, lint, typecheck, тесты API (47) и web (22), knip, deps, lint:workflows (jactionlint), lint:docker, secrets, agnix, audit, build, smoke, browser E2E, perf; узкое исключение `.github/jactionlint.yaml` для `dangerous-triggers` в `opencode.yml` с причиной и датой пересмотра `2027-06-30`                                       | В CI полный набор повторяется на Ubuntu/Windows и в Docker; исключение пересмотреть до указанной даты; `hexlet-check.yml` не изменялся                                                                               |

## Что именно проверено локально

- `node --check` / ESLint / Prettier для новых скриптов и workflow-файлов.
- `mise run lint:workflows`: jactionlint проходит с единственным узким исключением
  `dangerous-triggers` для `opencode.yml` (дата пересмотра указана).
- `mise run knip`, `mise run deps`, `mise run agnix`.
- Парсеры `scripts/lib/agent-common.mjs`: команды `/oc` и `/opencode` (границы слова), префикс
  `fix`, извлечение JSON из ответа, события OpenCode (`text`/`error`), unified diff (added,
  context, deleted/added files, строки `+++` внутри хунка).
- Runner `scripts/lib/opencode-runner.mjs` с локальным JS-фикстуром через `OPENCODE_BIN`:
  промпт приходит через stdin, события пишутся в JSONL, `read`/`edit`-права различаются,
  `share: disabled`, а `GH_TOKEN`/`GITHUB_TOKEN`/`AGENT_GITHUB_TOKEN`/`RENDER_API_KEY` не
  попадают в дочернее окружение.
- Синтаксис и структура workflow: контексты `runner`/`secrets`/`vars` только там, где они
  доступны; actions закреплены полными SHA; шаг bootstrap-проверки `agent-review.yml`.
- 17 end-to-end dry-run сценариев на JS-фикстурах `GH_BIN`/`OPENCODE_BIN`: preflight
  (автор, fork, лимит, отсутствие `AGENT_GITHUB_TOKEN`), автотриаж (успех и fallback),
  авторевью (валидация строк diff, дедупликация, ошибка), отчёт (артефакты, дедупликация
  находки, создание issue), `/oc` и `/opencode` (ответ в issue, ответ в тред review,
  issue fix с реальным `git commit`/`push` в локальный bare-репозиторий и созданием PR через
  фикстуру `gh`, PR fix с push в head-ветку). В фикстурах проверено, что `GH_TOKEN`,
  `GITHUB_TOKEN`, `AGENT_GITHUB_TOKEN` и `RENDER_API_KEY` не попадают в окружение OpenCode,
  а PR создаётся с токеном `AGENT_GITHUB_TOKEN`.
- Полный `mise run check` пройден локально: codegen, verify:codegen, hk/ESLint/Prettier,
  typecheck, API 47 тестов и web 22 теста, knip, deps, lint:workflows, lint:docker, secrets,
  agnix, audit, build, smoke, browser E2E и perf. В CI он повторяется на Ubuntu/Windows и
  проверяется Docker-сборкой; ссылка на запуск будет в PR.

## Остаточные ручные шаги владельца

1. Создать fine-grained PAT с правами `Contents: read/write`, `Pull requests: read/write`,
   `Metadata: read` (доступ к репозиторию `ZaitsevY/ai-for-developers-project-387`) и добавить
   его секретом `AGENT_GITHUB_TOKEN`:
   `gh secret set AGENT_GITHUB_TOKEN --repo ZaitsevY/ai-for-developers-project-387`.
   Проверить наличие: `gh secret list --repo ZaitsevY/ai-for-developers-project-387`.
2. При необходимости задать переменную `OPENCODE_MAX_RUNS_PER_PR` (целое положительное,
   по умолчанию `3`):
   `gh variable set OPENCODE_MAX_RUNS_PER_PR --body 3 --repo ZaitsevY/ai-for-developers-project-387`.
3. Смержить PR с workflows в `main`. После merge:
   - автотриаж проверяется новым issue (или редактированием существующего);
   - авторевью — новым PR в `main` (не draft, не fork);
   - отчёт — `gh workflow run agent-report.yml --repo ZaitsevY/ai-for-developers-project-387`,
     затем скачать артефакт `agent-report-<run_id>-<attempt>`;
   - интерактивные команды — `gh issue comment <n> --body "/opencode fix <задача>"` и
     `gh pr comment <n> --body "/opencode fix <уточнение>"`; для проверки ответа без правок —
     `/oc explain this issue`.
4. Проверить, что на PR с `fix` появились ветка `agent/issue-<n>`/новый коммит в head-ветке,
   PR содержит `Closes #<n>` и запускает CI и `Agent review`.

## Остаточные риски

- Отсутствие `AGENT_GITHUB_TOKEN` — единственный блокер живой демонстрации `fix`; команды без
  `fix` работают с `GITHUB_TOKEN` и моделью.
- Для событий `issues`, `issue_comment`, `pull_request_review_comment` и `schedule` GitHub
  использует workflow из ветки по умолчанию; до merge новые триггеры не активны. `agent-review`
  на `pull_request` может запуститься на PR, добавляющем workflow, но проверка доверенных
  скриптов пропускает вызов модели, пока скрипты не появились в default branch.
- Стоимость/время модели не контролируются бюджетом, только лимитом запусков на PR,
  таймаутами и `concurrency`; плановый отчёт запускается раз в сутки и вручную.
- Внешние действия модели (качество триажа/ревью) зависят от `opencode/deepseek-v4.1-flash-free`;
  скрипты валидируют структуру ответа и ограничивают запись, но не гарантируют отсутствие
  ложных замечаний — окончательное решение принимает человек.
