# Shared job bank directory (SKD-61)

**Status:** in production on both sides: the backend since 2026-12-10 (Skill-Klan/skill-klan-srm-backend #174), this app since #139 (2026-12-12). **Direction:** SkillKlan Job → SkillKlan backend.
**Owner's decisions:** D180–D186, D209–D212 ([decisions](../decisions.md#shared-job-bank)).

## Need

The shared job bank shows students each other's progress: applications, interviews and offers. A student
sees other students' jobs signed with a **first name only** — no last name, no Telegram, nothing when the
first name is unknown (D180, D182). Mentors, the admin and the QA moderator may also open the complete bank
of **any** active student, read-only (D181, D183, D184).

SkillKlan Job keeps no copy of who is an active student or who is a mentor (rule 8 in the
[README](./README.md)), so it asks the backend once for the directory below and joins it to its own jobs by
cabinet user ID.

## Request

`GET /api/jobsync/users/:viewerId/job-bank-directory`

- The machine secret in `X-Jobsync-Secret`, as in the other `/api/jobsync/*` requests; a missing or wrong
  secret follows the [sign-in contract](./backend-login.md).
- `viewerId` is the cabinet user ID of the signed-in viewer.
- `Cache-Control: no-store`: the response carries people's names.

## Response

```json
{
  "success": true,
  "data": {
    "canViewStudentBanks": true,
    "students": [
      { "userId": 1001, "firstName": "Олена", "fullName": "Олена Коваль" },
      { "userId": 1005, "firstName": null, "fullName": "Петренко" }
    ]
  },
  "error": null
}
```

A viewer who may not open individual banks gets the same shape without `fullName`:

```json
{ "userId": 1001, "firstName": "Олена" }
```

| Field | Meaning |
|---|---|
| `canViewStudentBanks` | `true` for a mentor (the school's mentor directory, whatever the account role), the `admin` and the `qa_moderator` (D181, D183, D184); `false` for anyone else |
| `students` | every active student, see below; the same list for every viewer |
| `userId` | the student's cabinet user ID |
| `firstName` | the student's first name, trimmed; `null` when empty. The only name a student viewer is shown (D180) |
| `fullName` | first and last name, **only** when `canViewStudentBanks` is `true`, so the viewer can tell students apart when picking one; `null` when the student has neither (an account with no record). Job uses the first name when the full name is unavailable, or a numbered unnamed-student label when both are unavailable. For such a viewer the key is always present: a missing `fullName` is a malformed answer and the whole directory is rejected |

**Who is a student here.** Every cabinet account with role `student` that passes the sign-in rule (active,
not on a temporary password): students assigned to any mentor and students without one. Accounts in the
backend's test-account list (`JOBSYNC_TEST_ACCOUNT_IDS`) are **not** listed (D186). A mentor whose account
role is `student` stays listed, studying or not. Names come from the school's record of the student; two
records of one person give one entry, named from the record that has a name; an account with no record is
listed with `firstName: null` (and `fullName: null` for a viewer who gets it). Order: last name, then first name, then user ID.

**Never in the response:** last name for a student viewer, Telegram username or ID (D182), email, phone,
contact records.

**A viewer the sign-in contract would not let in** (unknown, malformed, excluded, on a temporary password)
gets HTTP 200 with `canViewStudentBanks: false` and `students: []` — not 403 or 404, like every other
`/api/jobsync/users/:viewerId/*` request, so IDs cannot be probed.

## What SkillKlan Job does with it

- **Shared list** (everyone signed in): applied jobs and jobs with an interview or an offer of the students in
  the directory, signed with `firstName`, or unsigned when it is `null`. Never a last name or a Telegram link,
  for any viewer. Shown as a table with filters (D209); a student may filter it by a first name already on the
  rows they see — never a list of the whole roster (D210). The employer's posting link is shown to everyone,
  web addresses only (D211).
- **A student's complete bank** (only `canViewStudentBanks: true`): every job of the picked student and its
  stage dates. The picker and the page title may use `fullName`. Notes, resumes and private contacts are
  never shown. Opening a student's bank is not written to an audit log (D185).
- **Fail closed:** a missing, malformed or failed response turns the shared views off. The viewer's own jobs —
  including the dashboard's personal list for today — do not depend on this request.
- The response may be cached on the server for at most 30 seconds, as the study-plan lists are.

## Backend acceptance cases

- An active student gets `canViewStudentBanks: false` and the roster with `userId` and `firstName` only.
- An active mentor whose account role is `student` gets `canViewStudentBanks: true` and `fullName` on every
  entry, and is listed as a student whether or not they study.
- The `admin` and the `qa_moderator`, mentors or not, get `canViewStudentBanks: true`, the same roster and
  `fullName` (D183, D184).
- The roster includes students of other mentors and students without a mentor.
- An excluded student, a student on a temporary password and a test account are absent from the roster.
- An excluded viewer, an unknown ID and a malformed ID get 200 with `canViewStudentBanks: false` and
  `students: []`.
- A student with an empty first name is listed with `firstName: null`.
- An account with no record is listed with `firstName: null`; a viewer with `canViewStudentBanks: true` gets
  `fullName: null` for it — the key present, never left out.
- No response contains a Telegram field, email or phone.
