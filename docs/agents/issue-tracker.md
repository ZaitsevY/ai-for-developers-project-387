# Issue tracker: GitHub

Задачи и спецификации этого репозитория живут как GitHub issues. Все операции — через
`gh` CLI.

Репозиторий — `ZaitsevY/ai-for-developers-project-387`. `gh` определяет его сам по
`git remote -v`, когда запущен внутри клона.

## Соглашения

- **Создать issue**: `gh issue create --title "..." --body "..."`. Многострочное тело —
  через heredoc.
- **Прочитать issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **Список issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'`
  с нужными фильтрами `--label` и `--state`.
- **Сделать issue подзадачей родительской**: `gh issue create --parent <parent> ...` либо
  потом `gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). На старом `gh`:
  `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`
  (именно database id, как в разделе **Блокировки**). Если sub-issues недоступны, ставь
  `Part of #<parent>` в начало тела дочерней задачи.
- **Блокировки**: нативные зависимости issues в GitHub — каноничное и видимое в UI
  представление. Ребро добавляется через `gh issue create --blocked-by <n>,<n> ...` или
  `gh issue edit <child> --add-blocked-by <blocker>` (`gh` 2.94+). На старом `gh`:
  `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`,
  где `<blocker-db-id>` — числовой **database id** блокера
  (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _не_ `#number` и _не_ `node_id`).
  Где зависимости недоступны, пиши строку `Blocked by: #<n>, #<n>` в начало тела дочерней
  задачи. Тикет разблокирован, когда закрыты все блокеры.
- **Посчитать открытые блокеры**: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by`
  (только открытые; 0 — можно начинать). `gh issue view <n> --json blockedBy` отдаёт и
  закрытые блокеры, поэтому фильтруй:
  `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Комментарий к issue**: `gh issue comment <number> --body "..."`.
- **Поставить / снять метки**: `gh issue edit <number> --add-label "..."` /
  `--remove-label "..."`.
- **Закрыть**: сначала объяснение через `gh issue comment <number> --body "..."`, затем
  `gh issue close <number>`. На уже закрытой задаче `gh issue close --comment` молча
  теряет комментарий и всё равно выходит с кодом 0.

Заводи задачи только в собственный репозиторий. Никогда не заводи их в
`mattpocock/skills` (репозиторий, откуда пришли скиллы), если он не ваш. В форке `gh`
может по умолчанию выбрать upstream-родителя, поэтому перед первым `gh issue create` за
сессию проверь цель через `gh repo view --json nameWithOwner` и согласуй с человеком,
если это не его репозиторий.

## PR как поверхность triage

**PRs as a request surface: no.** _(Поставь `yes`, если репозиторий считает внешние PR
запросами на фичу; `/triage` читает этот флаг.)_

Если флаг `yes`, PR проходят те же метки и состояния, что и issues, через аналоги
`gh pr`:

- **Прочитать PR**: `gh pr view <number>`, затем `gh pr view <number> --comments` (вне
  TTY `--comments` печатает только комментарии, без тела), а диф — `gh pr diff <number>`.
- **Список внешних PR для triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Комментарий / метка / закрытие**: `gh pr comment`, `gh pr edit --add-label` /
  `--remove-label`, `gh pr close`.

GitHub использует общее пространство номеров для issues и PR, поэтому голый `#42` может
означать и то и другое: проверяй через `gh pr view 42`, откатывайся к `gh issue view 42`.

## Когда скилл говорит «опубликуй в трекере»

Создай GitHub issue.

## Когда скилл говорит «получи соответствующий тикет»

Читай его, как в разделе **Прочитать issue** выше.

## Операции wayfinder

Используется `/wayfinder`. **Карта** — одна issue, **билеты** — её дочерние issues.

- **Карта**: одна issue с меткой `wayfinder:map`, тело хранит Notes / Decisions-so-far /
  Fog. `gh issue create --label wayfinder:map`.
- **Дочерний билет**: issue, привязанная к карте как GitHub sub-issue (см. **Сделать issue
  подзадачей родительской**). Где sub-issues не включены, добавь билет в task list в теле
  карты и поставь `Part of #<map>` в начало тела билета. Метки: `wayfinder:<type>`
  (`research`/`prototype`/`grilling`/`task`). После взятия билет назначается на ведущего
  разработчика.
- **Блокировки**: см. **Блокировки** в разделе «Соглашения».
- **Запрос фронтира**: открытые sub-issues карты без assignee и без открытого блокера, в
  порядке карты; первый побеждает.
  `gh api --paginate repos/{owner}/{repo}/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`.
  Без sub-issues читай детей из task list карты и выкидывай тех, у кого есть assignee или
  открытая issue в строке `Blocked by`.
- **Взять билет**: `gh issue edit <n> --add-assignee @me` — первая запись в сессии.
- **Закрыть билет**: `gh issue comment <n> --body "<ответ>"`, затем `gh issue close <n>`,
  затем допиши указатель на контекст (суть + ссылка) в Decisions-so-far карты.
