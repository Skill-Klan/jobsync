# Feature switches («Функції»)

The admin or the QA moderator turns parts of SkillKlan Job on or off **for everyone** — themselves included, so
they see what students see — in Settings → «Функції» (owner's decisions D53–D56, D73–D76).

Code: [`src/skillklan/features.ts`](../src/skillklan/features.ts), [`src/skillklan/featureFlags.ts`](../src/skillklan/featureFlags.ts),
[`src/actions/featureToggles.actions.ts`](../src/actions/featureToggles.actions.ts).

## How it works

- **The list and the defaults live in code** (`FEATURES`). The `FeatureToggle` table keeps only the admin's choices
  (`updatedByCabinetUserId` — who). No row → the default. Adding a switch is a code change, not a seed row.
- **Who may switch:** `managesSkillklanJob` — roles `admin` and `qa_moderator`, as the SkillKlan backend says. The role
  lives only in the session token, refreshed by the ≤ 5-minute access re-check. A change asks the backend again at
  that moment (`confirmCabinetAdmin`): a token minted before a demotion is not enough.
- **Hidden, not deleted.** A switched-off part disappears from the menus, its pages answer 404, other pages drop its
  blocks, and **every server action that changes it refuses**. A page opened before the switch went off keeps its
  buttons until reloaded — that is why the actions check too. Data stays; switched back on, it is all there.
- The scheduler runs outside a request: it reads `readFeatureFlags()`, not `getFeatureFlags()`, and does nothing while
  `automations` is off.

## The catalog in Settings

Settings → «Функції» is grouped (`FEATURE_GROUPS` in `features.ts`; each switch names its `group`): **Jobs and search**
(automations, catalog, library, contacts, cover letters, resume templates), **Preparation and study** (tasks, activities, plans, documents, questions),
**AI**. A group shows how many of its switches are on; a switch shows a one-line summary, and the longer text
(what it turns on, what is hidden, what is kept) opens under «Докладніше». Texts live in `settings.features.items.<key>`
(`label`, `summary`, `description`) in both languages; `__tests__/skillklan/featureCatalog.spec.tsx` fails when a switch
lacks a group or any of the three texts.

## The switches

| Switch | Default | Off means |
|---|---|---|
| `automations` | off | no Automations tab or pages, no "Add Automation" on the dashboard, no discovered-jobs filters; the scheduler runs nothing; notifications (all about automation runs) go too — no bell, no Notifications page; the actions and API routes that change automations or notifications refuse (`run`, `cancel`, `logs/clear` → 403) |
| `tasks` | **on** | no «Завдання» menu item; the page answers 404; no «Add task» on the dashboard (its sentence stops naming tasks); every action that changes a task refuses (add, edit, change status, delete, start an activity from a task). Tasks already written stay in the database and come back when the switch is on. The only switch that is on at launch: it closes something students already have, so the admin picks the moment |
| `activities` | off | no Activities tab, no running-activity banner, no "Start activity" in Tasks; the dashboard shows applications only (no hours card, activity chart or calendar, hours goal); goal days and streaks count applications alone; the actions that change activities refuse |
| `library` | off | no Library («Довідники») tab, company pages answer 404, company names in job lists are plain text; the actions only the Library uses (edit, delete, watch) refuse. Creating a company, title, skill, role or activity type on the fly from a form stays open |
| `catalog` | off | no «Каталог» menu item (admin, QA moderator); the page answers 404; every catalog action refuses. Off, the job form lets a student create a skill, company, title, location or source on the fly as before. On, the pickers show the catalog **and the student's own values**: a student who lacks one creates it and has it at once, and a copy goes to the admin («Каталог» → «Запити», one per person and value). The admin corrects the spelling («Raifeisen Bank» → «Raiffeisen Bank»), replaces it with an existing entry, or leaves it as it is; correcting or replacing moves every student's jobs, work records, contacts and skill links (read from the Prisma schema, so a new relation is moved too) onto the right row and drops the wrong one (SKD-59) |
| `plans` | off | no «Навчальний план» (student) and «Плани студентів» (admin, QA moderator) menu items; both pages answer 404; every plan action refuses (tick, note, hand out). Plans already handed out stay in the database and come back when the switch is on |
| `documents` | off | no «Документи» menu item; the list and every document answer 404; the stream and the edits of a document answer 404; starting or renaming a document refuses; in «Навчальний план» homeworks show no document, tag or «Здати завдання», and those actions refuse. Documents stay in the database and come back when the switch is on ([shared-documents.md](./shared-documents.md)) |
| `questions` | off | no «Питання» menu item; the page answers 404; no «Add question» on the dashboard (its sentence stops naming questions); editing and deleting a question refuse. Reading, and adding a question from an interview's prep list (create on the fly), stay open, like the Library. Questions already written stay in the database and come back when the switch is on |
| `ai` | off | no AI chat button or panel; no match button, tab or on-arrival match; no resume review, «Структурувати з AI» or «fill with AI» offer; no cover-letter generation (a letter already written is shown); no hint about AI functions on resumes; no AI, usage or API-key sections in Settings. The server refuses to call a model: `/api/ai/*` and `/api/settings/api-keys/verify` answer 403 (after the 401 for nobody signed in), a found job's on-demand match refuses, **a run of an automation answers 403 and the scheduler runs nothing** (every run matches jobs with AI). Saved matches, reviews and usage records stay |
| `coverLetters` | off | the profile lists resumes only («New» becomes «Add New Resume», letters are not read); no «cover letter» choice on the job form; no letter tab or «cover letter» button on a job; create, edit, delete and generate refuse (reading stays). Letters already written stay in the database and come back when the switch is on |
| `contacts` | off | no «Add Contact» shortcut on the dashboard, and the sentence above the shortcuts stops naming contacts. Only the shortcut goes: a job's contacts tab and the contacts already saved are untouched |
| `resumeTemplates` | off | the Template list of the resume PDF export offers «Простий» and «Професійний» only, not the 30 catalog templates (D170, D171); a catalog template saved in the browser, or asked for by a page opened before the switch went off, falls back to «Простий». Export runs in the browser, so there is no server action to refuse and nothing is stored on the server. It also brings the Projects, Languages and Volunteering resume sections (R1): off, «Додати розділ» does not offer them, the resume page and the PDF do not show them, and their actions (`src/actions/profile/resumeExtras.ts`) refuse; the entries stay in the database. And the resume editor (R2): on a screen ≥ 1024 px the resume page shows a live PDF preview beside the sections, and each resume keeps its own look in `Resume.exportSettings` (`src/actions/profile/resumeLook.ts`, which refuses when off); off, there is no preview and the look stays the browser's, as before. R2b: an entry opens for editing in the page under its section and saves by itself once typing stops (`src/components/profile/form-shell/`), and the page says how ready the resume is (`src/lib/resumeReadiness.ts`); off, entries are edited in dialogs with a Save button and there is no readiness line. Adding a new entry is a dialog either way |

## Adding a switch

1. Add the key, its default and its `group` to `FEATURES`; `label`, `summary` and `description` for Settings → «Функції» in both languages.
2. Hide the menu items and page blocks, answer 404 on its pages, and make **every** server action that changes the
   area refuse while it is off.
3. Tests: "off" switches off **only this key** (the others on), with a paired "on" case — a mock that answers "off"
   for any key stays green when the code checks the wrong switch. Typed `FeatureFlags` literals in older tests will
   need the new key (`npx tsc --noEmit` shows them).
