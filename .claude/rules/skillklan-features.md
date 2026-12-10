---
paths:
  - "src/skillklan/features.ts"
  - "src/skillklan/featureFlags.ts"
  - "src/actions/featureToggles.actions.ts"
  - "src/app/dashboard/plan/**"
  - "src/app/dashboard/student-plans/**"
  - "src/components/plans/**"
  - "src/actions/plan.actions.ts"
  - "src/app/dashboard/documents/**"
  - "src/app/api/documents/**"
  - "src/components/documents/**"
  - "src/actions/document*.actions.ts"
  - "src/skillklan/documents/**"
  - "src/app/dashboard/interviews/**"
  - "src/components/interviews/**"
  - "src/skillklan/transcripts/**"
  - "src/components/onboarding/**"
  - "src/skillklan/onboarding/**"
---

# SkillKlan features: switches, plans, documents, recordings, onboarding

Read the area's doc before the first edit — it holds the owner's decisions and the invariants the tests guard:

| Area | Doc |
|---|---|
| Feature switches («Функції») | `docs/feature-switches.md` |
| Study plans, mentors and their students | `docs/contracts/study-plans-mentors.md` |
| Shared documents («Документи») | `docs/shared-documents.md` |
| Interview recordings and transcripts («Співбесіди») | `docs/interview-recordings.md` |
| Onboarding video | `docs/onboarding.md` |

- **A new part ships behind a switch, off.** Off means hidden from menus, 404 on its pages **and** refused by every
  server action that changes it — follow «Adding a switch» in `docs/feature-switches.md`, with the paired
  "off / on" tests it asks for.
- **Who mentors whom is the backend's answer, never stored here.** A mentor is a flag in the school's records, not an
  account role (see the contract); ask the backend through `src/skillklan/cabinetApi.ts`, shared 30 s, fail closed.
- **Revocation within 5 minutes** holds here too: a document stream re-checks access every 4 minutes plus the 30 s
  shared answer (`documentsAccess.spec.ts` keeps the sum). A new long-lived connection must re-check the same way.
- **Documents:** edits are Yjs updates over SSE + POST (no WebSocket — nginx on Server2 passes plain HTTP); POST is
  JSON, same-origin, ≤ 512 KB; a document belongs to the student's `cabinetUserId` with no foreign key to `User`
  (D124).
- **A homework's document** (D141–D148): only under a `homework`, one per homework; «Здати завдання» needs a mentor
  attached to the document; «Прийнято» / «На доопрацювання» — only that mentor, «Прийнято» ticks the homework's tasks;
  the admin and the QA moderator see tags only. Needs both `plans` and `documents` on. A plan-template migration must keep
  a homework with a document or hand-ins.
- **Topic keys** (D192, 2026-12-10): every `topic` of a template has a `key` (lowercase words joined by `-`, unique in
  the track, unique in a plan); a copy stores it in `PlanItem.templateKey`. The topic tests and the question bank hang
  on it. A language-free subject (SDLC, SQL, AI, the résumé) shares its key across tracks; a topic taught in the track's
  language or tool has a key of its track (`java-oop`). A key is never changed or reused — renaming a topic keeps its
  key; a split or merged topic gets new keys and its migration says where the old key's attempts go. The register of
  issued keys is the 2026-12-10 migration (`planTemplate.spec.ts` keeps them in the templates). A plan-template
  migration finds topics by key, not by title, and carries `templateKey` over.
- **Document comments** (D134–D136, D140): both the mentor and the student start threads and reply; «Виправлено» and
  «Повернути» — the mentor only; nobody in the document deletes, not even their own (D140) — don't add a delete action
  for participants; the admin's and QA moderator's deleting, with a confirmation, comes with their view (D121). Every action in `document-comment.actions.ts` re-checks
  the document's access and takes the author from the session, never from the browser — keep it so in a new action,
  with a negative test (`documentsComments.spec.ts`, `documentsCommentsPanel.spec.tsx`).
- **Recordings: listening only** (D58, D63) — no download anywhere, `inline`, Drive read-only; transcripts cost
  money: one per recording for everyone, queued outside a request, behind the «Транскрибація» switch.
- A decision number you cite must exist in `docs/decisions.md`. A new decision is the owner's: ask, then add it there
  with the next free number, re-reading the table right before you write (parallel sessions pick numbers too).
