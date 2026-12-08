# Shared job bank directory (SKD-61)

Proposed cabinet endpoint: `GET /api/jobsync/users/:viewerId/job-bank-directory`.
It uses the existing machine secret in `X-Jobsync-Secret`. The cabinet checks the
viewer is active and is a student or is listed as a mentor. For other viewers
it returns HTTP 403. A missing or invalid machine secret follows the existing JobSync API contract. Responses use `Cache-Control: no-store`. Mentor membership is determined by the school directory,
including mentors whose account has another role.

Successful response:

```json
{
  "success": true,
  "data": {
    "canViewStudentBanks": true,
    "students": [
      { "userId": 1001, "name": "Test Student", "telegramUsername": "test_student" }
    ]
  }
}
```

Return all active students, including those assigned to a different mentor or
without one. `userId` is the cabinet auth user ID. `canViewStudentBanks` is true
only for mentors. The handle is the bare Telegram username, or null when
unavailable. Name and handle are visible to authorized viewers when the student
appears in the shared bank. The directory does not include email, phone numbers
or private contact records.

JobSync joins this directory to its own jobs by cabinet user ID. The shared list
shows applications, offers and interview history. Mentors can read the complete
list of a selected student's jobs and stage dates. The read projection excludes
notes, resumes, and private contacts. Missing, malformed or rejected responses
disable shared access without affecting the personal bank. The local backend
implements this contract for development.

## Backend acceptance cases

- An active student receives the directory with `canViewStudentBanks: false`.
- An active mentor receives `canViewStudentBanks: true` and the same active student roster, including students assigned to other mentors and students without a mentor.
- An excluded student is absent from the roster and cannot retrieve the directory as a viewer.
- An active viewer who is neither a student nor a mentor receives HTTP 403.
- Students with no Telegram username remain visible by name, with `telegramUsername: null`. No separate consent flag is required for this feature.
