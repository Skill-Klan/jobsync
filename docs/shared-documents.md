# Shared documents («Документи»)

A mentor and their student write a document together and see each other's edits as they happen (owner's
decisions D119–D126 in [decisions.md](./decisions.md)). Behind the `documents` switch, off at launch
([feature-switches.md](./feature-switches.md)).

## What is there (stages 1 and 1b)

- «Документи» in the menu. A student sees their own documents and starts new ones («Новий документ», D120). A mentor
  sees each of their students (the backend's list) with «Новий документ» and the documents of that student they are
  attached to.
- A new document is attached to **all** current mentors of its student — the backend's «mentors of a student», asked
  when it is started — whoever starts it (D126). A student without a mentor starts one too, and only they see it
  (owner 2026-12-02). That answer missing means no document (fail closed).
- The editor: headings, lists, quotes, code, dividers, undo of one's own edits; who is in the document now, with
  their cursors; «Збережено» / «Немає звʼязку» / «Документ недоступний» under the title.

## Comments (stage 2, D134–D136, D140)

- Select a fragment and press «Коментар до виділеного»: the fragment is marked and a thread starts. The mentor and the
  student both start threads (D134) and both reply (D135).
- «Виправлено» — the mentor only (D136), and «Повернути» to open it again. A resolved thread leaves the text and the
  open list and stays behind «Закриті (n)».
- Nobody in the document deletes a comment or a reply, not even their own (D140, replaces D137): there is no delete action
  at all. Deleting is for the admin and the QA moderator, with a confirmation — it comes with their view of documents (D121).
  A first comment deleted before D140 still shows as «Коментар видалено» above its replies.
- Who may do any of it is the editor's own check (the table below), asked again by every action; the author is the
  signed-in person. A change tells everyone in the document to load the comments again.
- `SharedDocumentComment` (a reply points to its thread with `threadId`), `src/actions/document-comment.actions.ts`,
  `src/components/documents/CommentsPanel.tsx`. Tests: `__tests__/skillklan/documentsComments.spec.ts`,
  `documentsCommentsPanel.spec.tsx`.

## A homework's document in the study plan (D141–D148)

- Under a homework («ДЗ») of their own plan the student presses «Додати документ»: a shared document named after the
  homework and its topic, attached to their mentors as any of their documents (D126; none — only they see it). One per
  homework (D142, a unique `SharedDocument.planItemId`). Only under a homework (D141).
- «Здати завдання» (asks first) → the tag «На перевірці»; only when the document is attached to a mentor (D147). The
  document stays editable; the mentor sees «змінено після здачі» (D146) when the work itself changed — its text, structure
  or formatting, compared by a fingerprint taken at hand-in (`src/skillklan/documents/workKey.ts`); a comment (a mark in the
  same document) is not an edit. Hand-ins from before the fingerprint show no mark.
- The mentor attached to the document, of the student in the backend's list for them, marks «Прийнято» — every task of
  the homework is ticked (D144, D145) — or «На доопрацювання»; the student hands it in again (D143). Taking «Прийнято»
  back unticks the tasks. The admin and the QA moderator see the tag only (D148).
- Tags: «Є робота» (a document), then the newest row of `PlanItemSubmission` (submitted / accepted / returned, with who
  and when). Both the «Навчальний план» and the «Документи» switches must be on; with «Документи» off the plan shows no
  homework part. Taking a plan back keeps the document, without its homework; its hand-ins go with the plan.
- The document opens right under the homework (D149): «Відкрити документ» shows the editor with its comments in the
  plan, «Згорнути» hides it; one at a time; «Додати документ» opens the new one there too; no link to another page
  under the homework (the document's own page stays in «Документи»). What the editor needs is asked with the document's own access (`openHomeworkDocument`): the student and an
  attached mentor — not the admin.
- `src/actions/plan-homework.actions.ts`, `src/skillklan/plans/homework.ts`, `src/components/plans/HomeworkBar.tsx`.
  Tests: `__tests__/skillklan/planHomeworkDocuments.spec.ts`, `planHomeworkUi.spec.tsx`, `planHomeworkMigration.spec.ts`.
- A future migration of the plan templates must keep a homework that has a document or hand-ins, as it keeps ticks and
  notes — otherwise the link is lost.

Not yet: BPMN (D122), the admin's and the QA moderator's view (D121), attaching documents to a new mentor (D125),
export.

## Who opens a document

| Who | Opens |
|---|---|
| The student it belongs to | yes, while the backend lets them in |
| A mentor attached to it | yes, while the backend still lists the student as theirs |
| A new mentor of the same student | no, until the admin attaches them (D125) |
| Anyone else | no — the same 404 as for an unknown id |

`src/skillklan/documents/access.ts`. Nothing about mentors or students is stored here beyond which mentors a
document is attached to (`SharedDocumentMentor`); who mentors whom is always the backend's answer, asked for the
signed-in person ([contract](./contracts/study-plans-mentors.md)). No answer means no.

A document belongs to the student's **cabinet id**, not to an account here, and has no foreign key to `User`:
deleting an excluded student's data keeps their documents (D124).

## How edits travel

The owner chose «усе в Job»: no separate server, nothing changed on Server2. nginx there passes plain HTTP, so
there is no WebSocket:

- `GET /api/documents/:id/stream?client=<Yjs client id>` — Server-Sent Events. First `sync` (the whole document and
  who is in it), then `update` (the others' edits) and `awareness` (their cursors). A comment line every 25 s keeps
  Cloudflare (100 s) and nginx (120 s) from closing it. `Cache-Control: no-transform` and `X-Accel-Buffering: no`
  stop compression and proxy buffering from holding events back.
- `POST /api/documents/:id/update` — JSON `{ client, update?, awareness? }`, Yjs updates in base64, up to 512 KB of
  edit and 4 KB of cursor. JSON only and same-origin only (`Sec-Fetch-Site`): `app.` and `jobs.` share cookies, so
  SameSite alone would not stop another page of the school's domain.

Edits are Yjs updates — they merge in any order. A tab that was offline keeps its edits and sends them when the
connection is back; every stream starts with the server's whole document, after which the tab sends what the
server lacks, so a restart before saving loses nothing while the tab is open.

The server keeps an open document in memory (`src/skillklan/documents/hub.ts`) — SkillKlan Job is one process —
and saves it to `SharedDocument.state` a second after the last edit, at most ten seconds after the first unsaved
one. The name next to a cursor is the one the server knows; a tab cannot speak for another.

## Revoked within 5 minutes

Rules §3.4. The stream checks the access each time it opens and ends after 4 minutes, so the browser opens it — and
the check — again. An edit reuses that answer for at most the same 4 minutes. A backend answer is shared for 30 s.
4 min + 30 s < 5 min; `__tests__/skillklan/documentsAccess.spec.ts` holds the sum.

## Tests

`documentsAccess` (who opens, who starts, the 5-minute bound), `documentsSync` (two tabs, offline, a restart,
cursors, refusals), `documentsRoutes` (the two routes over HTTP), `documentsMigration`, `documentsUi`.
