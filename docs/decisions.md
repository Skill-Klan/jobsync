# Owner's decisions that shape the code

The owner of SkillKlan decided these; the numbers are the owner's (`D…`). Follow them **literally** — don't
reinterpret, and don't "improve" one in passing. Changing a decision is the owner's call: ask in the PR.
Only decisions that matter for code are listed.

## Product and access

| # | Decision |
|---|---|
| D4, D22 | Users are SkillKlan **students and graduates**: every account with role `student` that is not excluded, whatever the stage of study. |
| D5a | Served at its own origin, `jobs.skillklan.com.ua` — never under a path of the cabinet. |
| D5b | **One sign-in** with the cabinet: the cabinet's one-time code; own sign-up and passwords are off in production. |
| D23, D81 | The admin and the **QA moderator** come in too, and both manage SkillKlan Job (Settings → «Функції»). Since 2026-11-25 students and mentors come in as well (D48, D89), without those rights; other roles don't — except the test accounts (D99). |
| D48 | Students get the cabinet button **last**, after everything else is done. **Done 2026-11-25** — the owner: «Відкривай доступ для студентів і менторів». |
| D99 | Two **test accounts** — a test mentor and a test student — come in whatever their role; the backend keeps their ids in its configuration. |
| D100 | **The backend decides who sees the cabinet button**, by the same rule as sign-in. |
| D101 | Until D48 the backend **refused students too**, not only the cabinet hiding the button — until 2026-11-25, when D48 was done. |
| D71, D72 | The cabinet opens SkillKlan Job **in the same tab**; the menu item «Кабінет» goes back to `CABINET_URL`. |
| Rule | Revoked access takes effect **within 5 minutes**. |
| D14 | An excluded student loses access at once (≤ 5 min); their data is **deleted 30 days later**; until then they may ask for an export. |
| D217 | **Signing in goes through the cabinet, and comes back** (2026-12-21, «А + В»). No session → `/signin` hops straight to the cabinet's `/job`, which signs in there if needed and returns with a one-time code. The menu has the same «Кабінет \| Job» switcher as the cabinet. Implementation, not part of the decision: the page stays put after a failed sign-in (`?error=`) and after signing out (`?signedout`, a cookie until the next sign-in), so it never loops and never signs the person straight back in. |

## Admin

| # | Decision |
|---|---|
| D12a | The admin may see everything of one person, resumes included; **every view is logged** in the backend. |
| D41, D45 | The admin views (in the cabinet, a «SkillKlan Job» tab of the student card; resumes as PDF), exports, switches access — **never edits** a student's data. |
| D44 | Students are not notified that the admin can view their data. |
| D42, D43 | Statistics count everyone with access, including those who never came in (zeros); the admin's own account separately. A daily snapshot gives history from the launch day. |
| D49 | **One identifier** of a student in the admin pages — the cabinet's student card id; the account id stays between the backend and this app. |

## AI (J4 — not connected yet)

| # | Decision |
|---|---|
| D6 | Cloud models only; no local models (no Ollama). |
| D6a, D8 | The owner's key with the school's **markup**; students **top up a balance** in advance; at zero, AI stops. The markup size is open. |
| D31 | The language of AI answers — decided later; prompts stay as they are. |

## Interface

| # | Decision |
|---|---|
| D18 | The app is called **«SkillKlan Job»**. |
| D29, D30 | Ukrainian interface with an English switch; one term — one translation (`docs/glossary.md`). |
| D33, D38 | Fonts with Cyrillic in the interface and in PDFs (Inter, Tinos, Cousine — bundled, OFL). |
| D34, D35 | «AI», not «ШІ»; «навички», not «теги». |
| D36, D37 | 24-hour time in Ukrainian; PDF headings and dates stay in English, the student's text as it is. |
| D53–D56, D73–D76 | **Feature switches** («Функції»): Activities, Automations (with notifications) and the Library are off; only the admin / QA moderator switches them; switched off is hidden from everyone, the admin included; with the Library off, company names are plain text. |

## Interview recordings («Співбесіди»)

| # | Decision |
|---|---|
| D57, D59, D60 | A library of **all reviewed** recordings, for everyone this app lets in; not tied to people. |
| D58, D63 | **Listening only** — no download anywhere; uploads stay with the Telegram bot. |
| D62, D64 | «Співбесіди» is only this library (no «my interviews» tab). |
| D65–D70 | Everything under the shared QA and BA folders except «pending review»; grouped by company, then stage; filters: direction, stage, company, search — kept in the page address. |
| D61 | The uploader's name from the file name is shown. |
| D77–D80 | Attachments next to a recording only when the match is certain, otherwise on its folder; pictures, PDFs and other files are **viewed, not downloaded**; for everyone, like the recordings. |
| D104 | **Transcripts through ElevenLabs** (Scribe), not a local model; with limits — one job per person waiting, the queue pauses when the credits run out — and a Telegram alert when what is left covers about two interviews (the alert is not built yet). |
| D105 | The approved look: «Транскрибувати» beside a recording → a spinner → the panel below it opens by itself with the text and **«Копіювати»**; afterwards the button is «Текст». Anyone signed in may press it; the transcript is kept and shared — made once per recording. Copying the text is the owner's explicit wish, unlike the recordings (D63). |
| D106 | The text shows **who speaks and when** — «Спікер 1 / Спікер 2» with the time — not one block. |
| D107 | The ElevenLabs key comes from **the same account** that voices the videos: one pool of credits for both. |
| D108 | Alerts about the credits go to **the managers' group**, «Алерти» topic, through the SkillKlan bot (a narrow endpoint with its own secret) — not to the owner personally, not with a bot token in this app. |
| D109 | Billing above the plan is **switched off** in ElevenLabs; if this app sees it on (or already billed), it alerts and stops new transcripts. |
| D110 | Recordings may be sent to ElevenLabs (zero retention is Enterprise-only). |
| D111 | The four alert texts — low (with the time left), out (new transcripts stopped), topped up, overage on — word for word, kept in the bot. |
| D112 | The balance can't be read (the key may not read the account, ElevenLabs is down) → **the log only**, no alert; transcripts go on. |
| D114 | **Asked before transcribing** (2026-11-21): a recruiter interview — «Це рекрутерська співбесіда. Точно хочете її транскрибувати?»; a technical one — one question to confirm (a manager one the same — the agent's assumption); a recording already transcribed asks nothing and shows its text. |

## Onboarding video

| # | Decision |
|---|---|
| D115 | The onboarding is a **recorded video** (2026-11-24), one for a student and one for a mentor, voiced, the parts being talked about highlighted in the picture — not a tour over the live interface. |
| D118 | **The first sign-in: the person's video ~~must be watched to the end~~** (→ changed by D208: it can be skipped) — no way to close it ~~or skip it before~~; then **«Все зрозуміло» in the middle of the screen** closes it. **Never again by itself** after that (2026-11-24). Which video: the mentor's for a mentor (the backend's answer, as for the study plans), the student's for anyone else; the admin and the QA moderator are not made to watch (the agent's assumption, not objected to). Watched again any time from the menu, «Відео-огляд». |
| D208 | **The onboarding video can be skipped** (2026-12-16, the owner: «зроби можливість пропустити вступне відео») — changes D118's «to the end». The agent's reading, confirmed by the owner on 2026-12-17 («Так, саме так»): «Пропустити» in the first-sign-in window from the start until the video ends; a skip is recorded like watching (`skipped: true` beside it), so it does not open by itself again; still no close button, Escape or seeking ahead; the replay from the menu is unchanged. |

## Study plans («Навчальний план»)

| # | Decision |
|---|---|
| D89 | ~~Mentors don't sign in yet~~ — **mentors sign in since 2026-11-25** (with students, D48) and see only themselves: their own students and their plans, no other mentor, no mentor list, no «Без ментора». The first stage was for the admin and the QA moderator: mentor → their students → a student's plan. |
| D90, D95 | The admin sees every mentor and every student without a mentor; the QA moderator — **QA mentors and QA students without a mentor only**. |
| D91 | Students without a mentor are a separate entry, «Без ментора». |
| D92 | The admin, the QA moderator and a mentor **work in** a student's plan like the student: they tick points and write notes in the same fields, no author is kept (changed 2026-11-18 from view-only; usually only the mentor does it, for the student it is optional). |
| D93 | Giving and taking back a plan stays on «Плани студентів»; the mentor path only ticks and annotates, it never gives or takes back. |
| D98 | An admin or a QA moderator who is a mentor sees **their own students** and their plans («My students»); since 2026-11-25 every mentor does (D89). |
| D102 | The colleague builds this app's side of «My students» and the test mentor's sign-in; the agent — the backend, the cabinet and the contracts. |

## Shared documents («Документи»)

| # | Decision |
|---|---|
| D119 | **Our own editor inside SkillKlan Job** (2026-12-02: «A») — TipTap with Yjs, not ONLYOFFICE and not Google Docs. |
| D120 | **Both a mentor and a student start documents.** Stage 1 was the mentor's only (D129); students start their own since stage 1b (2026-12-02), with the backend's «mentors of a student». |
| D121 | Who else sees documents: **the admin — of BA students; the admin and the QA moderator — of QA students** (the QA part as in D90). View only, each view logged by the backend (rules §5.5, as D12a). Not built yet. |
| D122 | **A BPMN diagram is edited by one person at a time**, both may edit it; **the mentor leaves comments**. Text documents are written together, live (the owner's first request). |
| D123 | **A document is one student's, with their mentor** — no group documents; a mentor sees the documents of all of their students. |
| D124 | **A student excluded: their documents stay, for the admin only** — an exception to D14 (2026-12-02: «Зберігати далі»): they are not deleted on day 31. |
| D125 | **A new mentor gets older documents only when the admin attaches them**; until then the student and the admin see them, the previous mentor loses them at once. |
| D126 | **A student with two mentors**: both mentors see and edit the student's documents. |
| D127 | The packages `yjs`, `y-prosemirror`, `y-protocols`, `@tiptap/extension-collaboration`, `@tiptap/extension-collaboration-cursor` (2026-12-02: «Так, ставити»). |
| D128 | **The live part stays inside SkillKlan Job** (2026-12-02: «Усе в Job»): no separate server and no change on Server2 — a stream and POSTs, not WebSocket ([shared-documents.md](./shared-documents.md)). |
| D129 | **The first release: the mentor starts documents** (2026-12-02: «Спершу створює ментор»); a student's own came in stage 1b with the backend's «mentors of a student». |
| D133 | **A student without a mentor starts a document too, and only they see it** (2026-12-02: «Створюємо, бачить лише він»); a mentor named later gets it when the admin attaches it (D125). |
| D134 | **Comments on a fragment are started by both the mentor and the student** (2026-12-02: «Так, обоє починають») — a student may ask, e.g. «Не зрозумів, що тут писати». |
| D135 | **Both reply under a comment** (2026-12-02: «Так, обоє відповідають») — one thread of replies, as in Google Docs. |
| D136 | **Only the mentor marks a comment «Виправлено»** (2026-12-02: «Лише ментор») — the student fixes the text and may reply; a resolved comment leaves the text and stays in the list of closed ones. |
| D137 | ~~**Each deletes only their own comments and replies** (2026-12-02: «Так, лише свій») — never another's.~~ → replaced by D140. |
| D140 | **The mentor and the student delete no comments, not even their own; only the admin and the QA moderator delete, with a confirmation** (2026-12-03: «прибери можливість видаляти коментарі. ця можливість має бути тільки в адміна і модератора для тесутвальників і тільки з додатковим апрувом на видалення»; then «Спершу прибрати в учасників», «Підтвердження тим самим»). First step: nobody in the document can delete; the admin's and QA moderator's deleting comes with their view of documents (D121). |
| D141 | **A document with the work goes only under a homework** of the student's plan (2026-12-03: «Лише «Домашнє завдання»») — not under a point, a topic or a pointer to a homework. |
| D142 | **One document per homework** (2026-12-03: «Один»); «Здати завдання» hands in that one. |
| D143 | **After «Здати завдання» the mentor marks «Прийнято» or «На доопрацювання»** (2026-12-03: «Прийняти / На допрацювання»); after rework the student hands it in again. |
| D144 | **«Прийнято» counts as done** in the plan's progress, automatically (2026-12-03: «Так, автоматично»). |
| D145 | **«Прийнято» ticks every task of that homework** (2026-12-03: «Так, усі підзавдання»); the homework itself has no tick. Taking «Прийнято» back to «На доопрацювання» unticks them (agent's default). |
| D146 | **The student may still edit after handing in; the mentor sees «змінено після здачі»** (2026-12-03: «Так, ментор бачить дату правки»). |
| D147 | **A student without a mentor adds the document but cannot hand it in** (2026-12-03: «Додати — так, здати — ні»); a hint says no mentor is assigned yet. |
| D148 | **The admin and the QA moderator see the tags only** (2026-12-03: «Лише теги зараз»); opening the work comes with their view of documents (D121). |
| D149 | **A homework's document opens right under the homework in the plan** (2026-12-03: «реалізуй відкривання документу відразу в поточному вікні і можливіть згортати відображення і розгортати» → «Під ДЗ прямо в плані»): «Відкрити документ» shows the editor with its comments there, «Згорнути» hides it; for the student and the mentor; one at a time; no «На всю сторінку» link (2026-12-03, after looking at it: «прибери На всю сторінку»). |
| D150 | **The mentor picks a student in a bar above a full-width plan** (2026-12-03: «запропонуй візуал у якому список студентів не буде займати місце збоку, щоб можна було план дивитись на всю ширину екрану» → «А: список + стрілки»): the student's name opens a list with a search, ‹ › go to the previous / next student, «N з M», and «На перевірці: N» — homeworks whose newest hand-in is «submitted». No column of students beside the plan. |
| D151 | **A mentor sees their students and the first plan at once** (2026-12-03: «при вході на навчальні плани для ментора, відразу відображай список стужентів для вибору» → «Список і план першого»): «Мої студенти» load with no click and the first student's plan opens; the list goes from most homeworks waiting to none, equal counts in the backend's order. |
| D152 | **Tables first, then BPMN** (2026-12-04, asked «чи є можливість малювати схеми як роблять бізнес аналітики і створювати різні таблиці?» → «Таблиці, далі BPMN»): a text document gets tables in its own PR; BPMN (D122) comes after. Mermaid and a free-form board stay in the requirements for later. |
| D153 | **The four TipTap table packages are approved** (2026-12-04: «Так, додати»): `@tiptap/extension-table`, `-table-row`, `-table-cell`, `-table-header`, 2.27.3 like the rest of TipTap, MIT, no dependencies of their own (D87). |
| D154 | **A BPMN diagram is a kind of shared document** (2026-12-04, «Окремий вид документа»): «Новий документ» offers «Текст» or «Схема BPMN»; the diagram opens full width with the palette, in the same list, under the same access (D120–D126). |
| D155 | **The first BPMN release has no comments** (2026-12-04, «Без коментарів»): create, edit with the pencil (D122), others see it live, download BPMN XML and PNG, open a `.bpmn` file; mentor comments on elements come later. |
| D156 | **The pencil comes free after 5 minutes without an edit** (2026-12-04, «Через 5 хвилин»); a closed tab or a lost connection — in about a minute. |
| D157 | **`bpmn-js` 18.33.1 is approved** (2026-12-04, «Так, додати»; D87): 18 dependencies, MIT / Apache-2.0 / ISC, no install scripts; the bpmn.io logo stays visible (its licence). |
| D158 | **«Попросити правку» — the holder decides** (2026-12-04, «Той вирішує»): the holder sees who asks and «Віддати»; otherwise D156; nobody takes the pencil from its holder. |
| D159 | **Homework documents stay text** (2026-12-04, «Ні, поки лише текст»): «Додати документ» under a homework starts a text, as now. |
| D160 | **A shared document is deleted by whoever created it** (2026-12-04, asked «а документ видалити не можна?» → «Той, хто створив»): the student their own, the mentor the ones they made for the student; nobody deletes someone else's. |
| D161 | **Deleted documents wait 30 days in «Кошик»** (2026-12-04, «У кошик на 30 днів»): gone from every list and opens for nobody; the creator restores it within 30 days; then it is gone for good. |
| D162 | **A homework's document is deleted only before it is handed in** (2026-12-04, «Ні, лише до здачі»): «Є робота» — yes; «На перевірці», «Прийнято», «На доопрацювання» — no. |
| D163 | **Both start comments on a BPMN diagram's elements** (2026-12-04, «наступне — коментарі ментора на елементах схеми» → «Обоє, як у тексті»): the mentor and the student pick an element and start a thread on it (as D134). Replaces D155's «no comments yet». |
| D164 | **Diagram comments on the right, with «Сховати коментарі»** (2026-12-04, «Справа, з «Сховати»»): hiding gives the diagram the whole width; the element badges stay. |
| D165 | **A thread on a removed element stays, marked** (2026-12-04, «Лишається з позначкою»): «Елемент видалено зі схеми»; the mentor closes it with «Виправлено»; the element brought back — the badge is on it again. |
| D166 | **The rest as on a text** (2026-12-04, «Так, як у тексті»): both reply (D135), only a mentor marks «Виправлено» (D136), nobody in the document deletes (D140). |

### A test after every topic of the study plan (owner 2026-12-10)

| # | Decision |
|---|---|
| D190 | **A topic counts as passed by its ticks or its accepted homework**; a topic with no ticks is not asked. Made exact by D193. |
| D191 | ~~The exam is assigned on the plan's monthly anniversary~~ → replaced by D192. |
| D192 | **A mandatory test after every closed topic; the student does not move on until it is passed** (replaces the monthly exam, D191). |
| D193 | A topic is closed when all its points are ticked **or** its homework is accepted — then its test appears. |
| D194 | Until the test is passed, the next topics refuse ticks and «Здати завдання»; they stay visible. |
| D195 | Passed at **70 %**. |
| D196 | Attempts without a limit, **15 minutes** between them; every attempt and its percentage stay under the topic in the plan. |
| D197 | Unlocking without a test: **the admin for anyone, the QA moderator for QA students**; not the mentor. |
| D198 | Every test adds 1–2 questions from topics passed before; they do not count towards passing. |
| D199 | Topics closed before the release: a red «Тестування по темі не пройдено» under each, «Натисніть, щоб пройти» and a small slowly blinking dot, gone once the test is passed. |
| D200 | A topic with no questions in the bank has no test and no lock. |
| D201 | Topics closed before the release do not lock anything — the red label only. |

## Shared job bank

Contract: [`contracts/shared-job-bank.md`](contracts/shared-job-bank.md).

| # | Decision |
|---|---|
| D180 | **Students see other students' applications, interviews and offers — signed with the first name only** (2026-12-10): no last name, no Telegram; no first name — no signature. |
| D181 | **A mentor opens the complete bank of any active student** (2026-12-10, «Будь-якого»), not only their own; read-only, without notes, contacts and resumes. |
| D182 | **No Telegram username in the shared bank** (2026-12-10, «Не показувати»). |
| D183 | **The admin and the QA moderator see the shared bank** too, mentors or not (2026-12-10, «Так, бачать»). |
| D184 | **The admin and the QA moderator have the mentor's scope** (2026-12-10, «Як ментор»): every active student, and any student's complete bank. |
| D185 | **Opening a student's bank is not written to an audit log** (2026-12-10, «Не записувати»). |
| D186 | **Test accounts are not listed as students** in the shared bank (2026-12-10). A mentor whose account role is `student` stays listed. |
| D209 | **The shared job bank is a table** (2026-12-17, «Так, за макетом»): student · company · position · stage · applied · interview recordings; a search over company and position, stage chips with counts, a period, a student picker, a «by company» view. |
| D210 | **A student filters the shared bank by another student's first name** too (2026-12-17, «Так, і студент») — among the first names already on the rows they see. |
| D211 | **The employer's posting link is shown to everyone** in the shared bank (2026-12-17, «Так, усім») — web addresses only. |
| D212 | **«N recordings →» only on an exact company-key match** with the recordings library (2026-12-17, «Лише точний збіг»); it opens «Співбесіди» on that company. |

## Engineering

| # | Decision |
|---|---|
| D7a | **MCP is removed** from the code; bringing it back is the owner's decision. |
| D16 | Own code base: nothing is taken from upstream JobSync; `LICENSE` and attribution stay (MIT). |
| D19 | Node 24 in the image and CI. |
| D21 | The repository and the image are public during development and become private at the end. |
| D11 | **A copy of `/data` lives off Server2, on the owner's Mac** (2026-11-25: «На Mac, як прод» — like the backups of the main production server; not Contabo's storage). The Mac pulls it every day with a key of its own that can take the copy and nothing else; the deploy keys cannot take it. Taken without stopping the app, proved whole on arrival — [backups.md](./backups.md). |
| D82 | **A push into `main` is a release**: tests and the image in parallel → production. The owner's pushes deploy without a button; anyone else's wait for the owner's approval in Telegram. |
| D84 | Contributors don't push to `main`: pull requests only. Ordinary PRs the contributor merges after green checks; ~~PRs touching CODEOWNERS paths need the owner's review~~ — replaced by D103. |
| D85 | Agent instructions, commits and PRs are in **English**. |
| D87 | **New npm packages only with the owner's approval.** |
| D88 | **Only the head of `main` is deployed.** A run whose commit is no longer the head of `main` deploys nothing (checked before the Telegram button and after it). A manual deploy of a digest — a deliberate redeploy or rollback — is not checked. |
| D103 | **The contributor merges every pull request after green checks**, CODEOWNERS paths included (2026-11-10). Those PRs still ask the owner for a review, but it is not required; pushing to `main` and force-pushing stay closed. |
