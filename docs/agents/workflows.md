# Агентские workflows

В репозитории четыре GitHub Actions workflow с OpenCode: интерактивные команды, автотриаж
issues, авторевью PR и плановый отчёт. Все они используют закреплённый OpenCode CLI
`1.19.6` (Linux x64) и модель `opencode/deepseek-v4.1-flash-free`. Модель вызывается только
через `opencode run --auto --format json`, промпт передаётся через stdin, ответ — через
JSONL-события (`text`, `error`).

## Карта workflows

| Workflow                             | Триггер                                                                  | Что делает                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `.github/workflows/opencode.yml`     | `issue_comment`, `pull_request_review_comment` (`created`)               | Отвечает на `/oc` и `/opencode`, с префиксом `fix` вносит правки, коммитит и открывает/обновляет PR |
| `.github/workflows/agent-triage.yml` | `issues` (`opened`, `edited`, `reopened`)                                | Классифицирует issue одной из пяти меток triage, обновляет один комментарий                         |
| `.github/workflows/agent-review.yml` | `pull_request` (`opened`, `synchronize`, `reopened`, `ready_for_review`) | Публикует ревью PR с замечаниями к строкам diff                                                     |
| `.github/workflows/agent-report.yml` | `schedule` (`0 6 * * *`), `workflow_dispatch`                            | Складывает отчёт артефактом и создаёт issues по новым находкам                                      |

При первом PR, который добавляет `agent-review.yml`, GitHub может запустить новый workflow прямо
на merge-ref PR. Шаг «Check trusted review scripts are available» проверяет наличие скриптов
доверенной ветки по умолчанию; пока их там нет, установка OpenCode и вызов модели пропускаются
с notice, поэтому bootstrap-PR не падает. После merge проверка видит скрипты и авторевью
работает на последующих PR.

Промпты: `docs/agents/prompts/answer.md`, `fix.md`, `triage.md`, `review.md`,
`scheduled-report.md`. Их читает доверенный checkout ветки по умолчанию до любого
переключения на код PR.

## Токены и разрешения

| Секрет/токен               | Источник               | Использование                                                                                                                           |
| -------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`             | встроенный токен job   | Комментарии, метки, публикация review, чтение issue/PR/файлов/запусков; права ограничены на уровне job                                  |
| `AGENT_GITHUB_TOKEN`       | секрет репозитория     | `git push` ветки и `POST /pulls` для PR агента; fine-grained PAT: `Contents: read/write`, `Pull requests: read/write`, `Metadata: read` |
| `OPENCODE_API_KEY`         | секрет репозитория     | Ключ модели OpenCode                                                                                                                    |
| `OPENCODE_MAX_RUNS_PER_PR` | переменная репозитория | Лимит запускающих комментариев на PR (целое положительное, по умолчанию `3`)                                                            |

Почему для push/PR нужен отдельный PAT: события, созданные `GITHUB_TOKEN`, не запускают
другие workflows. С `AGENT_GITHUB_TOKEN` push ветки и создание PR запускают CI и авторевью.

Токены `GH_TOKEN`, `GITHUB_TOKEN`, `AGENT_GITHUB_TOKEN`, `RELEASE_PLEASE_TOKEN`,
`RENDER_API_KEY`, `HEXLET_ID` и `GITHUB_EVENT_PATH` удаляются из окружения дочернего процесса
OpenCode; переменная `OPENCODE_API_KEY` остаётся, потому что нужна CLI для вызова модели.

## Безопасность и изоляция

- **Доверенный код отдельно от кода PR.** Workflow сначала выкладывает ветку по умолчанию в
  корень workspace и запускает только её скрипты/промпты. Для PR код выкладывается вторым
  `actions/checkout` в подкаталог `pr/` (`PR_WORKSPACE`), а агент работает в `pr/`. Изменённые
  в PR скрипты, workflow и промпты не исполняются с секретами.
- **Только доверенные авторы.** Интерактивные команды принимаются от `OWNER`, `MEMBER`,
  `COLLABORATOR`; комментарий бота не запускает агента. Автотриаж пропускает issue от ботов.
- **Fork-guard.** Для PR из fork preflight не выкладывает код и не вызывает модель, публикует
  объясняющий комментарий. Авторевью пропускает fork-PR на уровне job `if`.
- **Минимальные права.** `permissions` объявляются на уровне job: `contents: read`,
  `issues: write` (триаж, отчёт, команды), `pull-requests: write` (ревью, команды),
  `actions: read` (отчёт). На верхнем уровне — только `contents: read` или `{}`.
- **Изолированный конфиг OpenCode.** `OPENCODE_DISABLE_PROJECT_CONFIG=true` отключает проектный
  `opencode.json` (Render MCP), `OPENCODE_CONFIG_CONTENT` задаёт `share: disabled` и разрешения:
  read-only агенты получают только `read`/`glob`/`grep`/`list`, fix-режим добавляет `edit`;
  `"*": "deny"` и `external_directory: "deny"` запрещают `bash`, сеть и выход за workspace.
- **Недоверенный ввод.** Тексты issue, PR, комментариев, diff и снимок состояния помечаются в
  промптах как недоверенные данные; агент не может публиковать комментарии или менять метки —
  это делают скрипты после валидации ответа.
- **Защита ветки по умолчанию.** `/opencode fix` не работает для PR, у которых head-ветка
  совпадает с веткой по умолчанию, и не пушит в неё.
- **Лимит и конкурентность.** На PR считаются все запускающие комментарии доверенных ролей
  (обычные и review); при превышении лимита модель не вызывается. Запуски ограничены
  `concurrency` и `timeout-minutes`.
- **Узкое исключение jactionlint.** Единственное исключение `dangerous-triggers` — для
  `opencode.yml`, с причиной и датой пересмотра `2027-06-30` (`.github/jactionlint.yaml`).

## Интерактивные команды

1. `preflight-comment.mjs` проверяет автора, команду, состояние PR, fork, ветку по умолчанию и
   лимит; для `fix` — наличие `AGENT_GITHUB_TOKEN`. Его выводы (`allowed`, `is_pr`,
   `issue_number`, `pr_number`, `head_sha`, `head_ref`, `default_branch`, `mode`) передаются в
   следующие шаги.
2. Для same-repo PR шаг checkout выкладывает head SHA в `pr/`; для issue остаётся корневой
   checkout ветки по умолчанию.
3. `comment.mjs` читает контекст через `gh`, формирует промпт из доверенного шаблона и вызывает
   OpenCode.
4. Без `fix`: ответ публикуется комментарием (или ответом в тред review-комментария).
5. С `fix`:
   - issue: создаётся или переиспользуется ветка `agent/issue-<n>` (при существующей ветке
     она предварительно забирается с remote), агент вносит правки, скрипт делает
     Conventional Commit, пушит и открывает PR с телом по шаблону и `Closes #<n>`;
   - PR/review-комментарий: коммит добавляется в head-ветку PR, пушится, ответ содержит ветку,
     SHA коммита и ссылку на PR; для review-комментария контекст включает `path`, `line` и
     `diff_hunk`, ответ уходит в тред.
   - Если агент не изменил файлы, коммит и PR не создаются, публикуется объяснение.
6. Ошибки публикуются комментарием с причиной, job завершается с ошибкой; артефакты с
   промптом, событиями и ответом загружаются всегда (`if: always()`).

Для issue fix рабочий каталог перед веткой должен быть чистым; ветка создаётся до вызова
модели, чтобы агент видел актуальное состояние существующей ветки `agent/issue-<n>`.

## Автотриаж

Workflow `agent-triage.yml` выкладывает ветку по умолчанию, запускает `triage.mjs`. Скрипт
передаёт агенту заголовок, тело, автора, текущие метки и ссылку issue. Ответ валидируется как
JSON `{label, confidence, comment}`: метка должна быть одной из `needs-triage`, `needs-info`,
`ready-for-agent`, `ready-for-human`, `wontfix`. Перед обновлением меток отсутствующая метка
создаётся через `gh label create`. Метка ставится, остальные метки triage снимаются. Комментарий
обновляется через `PATCH` существующего комментария по маркеру `<!-- agent-triage:start -->`,
поэтому повторный триаж после редактирования issue не создаёт новый комментарий. При любой
ошибке ставится `needs-triage`, публикуется комментарий с причиной, job падает; в артефакт
попадает отчёт `triage-issue-<n>.md`.

Метка `needs-triage` используется как безопасный fallback и при неуверенности агента; не
путать с `needs-info`, если не хватает именно данных от автора.

## Авторевью PR

Workflow `agent-review.yml` пропускает fork-PR, draft, `release-please--*`, `renovate/*`.
`review.mjs`:

1. Проверяет открытый PR, совпадение head SHA с ожидаемым и наличие review с маркером
   `<!-- agent-review: <head-sha> -->` (дедупликация повторного запуска на тот же SHA).
2. Получает diff через `gh pr diff` и список файлов через API; парсит unified diff и собирает
   множество строк новой версии файла (added + context), допустимых для inline-замечаний.
3. Формирует промпт с критериями `REVIEW.md`, описанием, файлами и diff (усечённым до 60 000
   символов).
4. Валидирует JSON `{verdict, summary, comments}`: `verdict` — `ok` или `issues`, `summary` —
   Markdown, `comments` — до 20 записей. Для каждой проверяет путь (относительный, без `..`,
   есть в diff) и строку в допустимом множестве. До 10 валидных замечаний публикуются как
   inline-комментарии к `RIGHT`-стороне; остальные и невалидные по строке переносятся в тело
   отчёта.
5. Публикует один review с `event: COMMENT` (`POST /pulls/<n>/reviews`). Если API отклонил
   inline-комментарии, публикует тело с ними в списке (fallback).
6. При ошибке запускает публикацию комментария об ошибке к PR с маркером
   `<!-- agent-review-error: <head-sha> -->` и падает; артефакт остаётся.

## Плановый отчёт

Workflow `agent-report.yml` запускается раз в сутки в 06:00 UTC и вручную. `report.mjs`:

- собирает контекст: последние 15 коммитов, до 100 открытых issues, до 50 открытых PR с
  проверками, последние 25 запусков workflow; снимок сохраняется в `context.md`;
- запускает агента по `scheduled-report.md`;
- валидирует JSON `{summary, findings}` (до 5 находок, `id` из `[a-z0-9-]` длиной 3–60, `title`
  5–100 символов, `severity` `low`/`medium`/`high`, `body` не короче 20 символов);
- для каждой находки ищет открытые issues с меткой `agent-finding`, содержащие маркер
  `<!-- agent-report-finding: <id> -->`; при отсутствии создаёт issue с этим маркером и меткой
  (метка создаётся при отсутствии);
- пишет `report.md` и `report.json` в `AGENT_REPORT_DIR` (`$RUNNER_TEMP/agent-reports`), не в
  репозиторий; workflow загружает каталог артефактом `agent-report-<run_id>-<attempt>` с
  хранением 30 дней;
- если создать issue не удалось, продолжает обработку остальных, фиксирует ошибку в отчёте и
  завершает job с ненулевым кодом.

## Требования к окружению workflow

- `ubuntu-latest`, системный Node.js (без `mise run setup`) и предустановленный `gh`.
- Actions закреплены полными SHA: `actions/checkout` v7.0.1 и `actions/upload-artifact`
  v4.6.2 (как в `ci.yml`).
- OpenCode устанавливается `scripts/agent/install-opencode.mjs`: скачивает
  `opencode-linux-x64@1.19.6` с npm, сверяет `sha512`, распаковывает только
  `package/bin/opencode` и добавляет `~/.opencode/bin` в `GITHUB_PATH`.
- `OPENCODE_MODEL` можно переопределить переменной окружения; по умолчанию
  `opencode/deepseek-v4.1-flash-free`.
- Все временные файлы агента лежат в `AGENT_REPORT_DIR` (`${{ runner.temp }}/agent-reports`),
  который не коммитится.

## Локальная проверка и ограничения

- `mise run lint:workflows` проверяет YAML через jactionlint; `mise run knip` учитывает
  скрипты, на которые ссылаются workflows; `mise run lint` проверяет ESLint/Prettier; полный
  набор — `mise run check`.
- Для прогона runner без GitHub можно задать `OPENCODE_BIN` на установленный бинарник
  OpenCode, `OPENCODE_API_KEY` и `AGENT_REPORT_DIR` во временный каталог. Для dry-run без
  записи в GitHub `GH_BIN` принимает путь к JS-фикстуре `gh`, а для `OPENCODE_BIN` — путь к
  JS-фикстуре OpenCode; без этих переменных используются штатные `gh` и `opencode`. Живые
  `gh`-вызовы меняют реальные issues/PR, поэтому для экспериментов используйте отдельный
  репозиторий или фикстуру.
- Живые демонстрации `fix` и создание PR требуют секрета `AGENT_GITHUB_TOKEN`; до его
  добавления и merge workflows в `main` они не запускаются. Самооценка и статус — в
  [docs/agent-self-assessment.md](../agent-self-assessment.md).
