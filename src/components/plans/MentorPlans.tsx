"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { getEntryStudents, getStudentPlans, setStudentPlanItemDone, setStudentPlanItemNote, setStudentPlanSectionDone } from "@/actions/plan.actions";
import { openHomeworkDocument, reviewHomework } from "@/actions/plan-homework.actions";
import type { MentorEntry, StudentPlans } from "@/skillklan/mentorPlans";
import type { EntryStudent } from "@/actions/plan.actions";
import type { Mentor } from "@/skillklan/cabinetApi";
import { useTranslations } from "@/i18n/client";
import PlanView from "./PlanView";
import PlanImport from "./PlanImport";
import StudentBar from "./StudentBar";

// «Плани студентів» for the admin, the QA moderator and a mentor: pick a mentor
// (or «Без ментора», or «Мої студенти»), then a student, then look at their
// plan, where they may tick points and write notes like the student. The lists are the backend's answers for the signed-in
// person; a list that could not be loaded says so and shows nothing.
// D151: a mentor gets «Мої студенти» at once, and the first student's plan (most
// homeworks waiting first) is open. D150: the student is picked in a bar above
// the plan (StudentBar), the plan is full width.

type Choice = { key: string; label: string; entry: MentorEntry };
const keyOf = (entry: MentorEntry) => (entry.kind === "none" ? "none" : `mentor-${entry.mentorId}`);

export default function MentorPlans({
  mentors,
  me,
  canPick,
  importTracks = [],
}: {
  // `null` — the list of mentors could not be loaded.
  mentors: Mentor[] | null;
  me: Mentor | null;
  canPick: boolean;
  // The plans an admin may import progress into.
  importTracks?: { track: string; title: string }[];
}) {
  const t = useTranslations("plans");
  const [entry, setEntry] = useState<Choice | null>(null);
  const [students, setStudents] = useState<EntryStudent[] | null>(null);
  const [studentId, setStudentId] = useState<number | null>(null);
  const [plans, setPlans] = useState<StudentPlans | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // The newest request wins: a slower answer for a student left behind is dropped.
  const asked = useRef(0);

  const choices: Choice[] = [
    ...(me ? [{ key: "mine", label: t("mentor.mine"), entry: { kind: "mentor", mentorId: me.mentorId } as MentorEntry }] : []),
    ...(canPick
      ? [
          ...(mentors ?? [])
            .filter((m) => m.mentorId !== me?.mentorId)
            .map((m) => ({
              key: `mentor-${m.mentorId}`,
              label: m.direction ? `${m.name} · ${m.direction}` : m.name,
              entry: { kind: "mentor", mentorId: m.mentorId } as MentorEntry,
            })),
          { key: keyOf({ kind: "none" }), label: t("mentor.noMentor"), entry: { kind: "none" } as MentorEntry },
        ]
      : []),
  ];

  const open = (choice: Choice, student: EntryStudent) => {
    const request = ++asked.current;
    setStudentId(student.userId);
    setPlans(null);
    setError(null);
    startTransition(async () => {
      const result = await getStudentPlans(choice.entry, student.userId).catch(() => null);
      if (request !== asked.current) return;
      if (result?.success) setPlans(result.data);
      else setError(result?.message ?? t("mentor.studentNotAvailable"));
    });
  };

  const pick = (choice: Choice) => {
    const request = ++asked.current;
    setEntry(choice);
    setStudents(null);
    setStudentId(null);
    setPlans(null);
    setError(null);
    startTransition(async () => {
      const result = await getEntryStudents(choice.entry).catch(() => null);
      if (request !== asked.current) return;
      if (!result?.success) {
        setError(result?.message ?? t("mentor.listFailed"));
        return;
      }
      setStudents(result.data.students);
      // D151: the first one (most homeworks waiting) is open at once.
      if (result.data.students.length > 0) open(choice, result.data.students[0]);
    });
  };

  // D151: a mentor's own students at once, no click.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !me) return;
    started.current = true;
    pick(choices[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nameOf = (s: EntryStudent) => s.name || t("mentor.noName", { id: s.userId });

  return (
    <section className="space-y-4" aria-label={t("mentor.title")}>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{t("mentor.title")}</h1>
        <p className="text-sm text-muted-foreground">{t(canPick ? "mentor.intro" : "mentor.introMine")}</p>
      </div>

      {canPick && mentors === null && (
        <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">
          {t("mentor.mentorsFailed")}
        </p>
      )}
      {canPick && importTracks.length > 0 && <PlanImport tracks={importTracks} />}

      {canPick && mentors !== null && mentors.length === 0 && !me && (
        <p className="text-sm text-muted-foreground">{t("mentor.noMentors")}</p>
      )}

      {/* A mentor who cannot pick has one list, already open (D151): no button for it. */}
      {canPick && (
        <div role="group" aria-label={t("mentor.title")} className="flex flex-wrap gap-2">
          {choices.map((choice) => (
            <Button
              key={choice.key}
              type="button"
              variant={entry?.key === choice.key ? "default" : "outline"}
              size="sm"
              aria-pressed={entry?.key === choice.key}
              onClick={() => pick(choice)}
            >
              {choice.label}
            </Button>
          ))}
        </div>
      )}

      {!entry && canPick && <p className="text-sm text-muted-foreground">{t("mentor.pickEntry")}</p>}
      {error && (
        <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {entry && pending && !students && <p className="text-sm text-muted-foreground">{t("mentor.loading")}</p>}

      {students && (
        <div className="space-y-4">
          {students.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("mentor.noStudents")}</p>
          ) : (
            <StudentBar students={students} currentId={studentId} nameOf={nameOf} onPick={(s) => entry && open(entry, s)} />
          )}
          <div>
            {studentId !== null && pending && !plans && <p className="text-sm text-muted-foreground">{t("mentor.loading")}</p>}
            {plans?.applications && (
              <div className="mb-4 space-y-2">
                <div>
                  <h2 className="text-sm font-medium">{t("mentor.applications")}</h2>
                  <p className="text-xs text-muted-foreground">{t("mentor.applicationsHint")}</p>
                </div>
                <dl aria-label={t("mentor.applications")} className="grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ["today", plans.applications.today],
                      ["last7", plans.applications.last7],
                      ["last30", plans.applications.last30],
                    ] as const
                  ).map(([key, count]) => (
                    <div key={key} className="rounded-md border p-3">
                      <dd className="text-2xl font-semibold">{count}</dd>
                      <dt className="text-xs text-muted-foreground">{t(`mentor.applied.${key}`)}</dt>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            {plans && !plans.hasAccount && <p className="text-sm text-muted-foreground">{t("mentor.noAccount")}</p>}
            {plans && plans.hasAccount && plans.plans.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("mentor.noPlans")}</p>
            )}
            {plans && plans.plans.length > 0 && (
              <PlanView
                key={studentId}
                plans={plans.plans}
                writer={{
                  done: (itemId, done) => setStudentPlanItemDone(entry!.entry, studentId, itemId, done),
                  note: (itemId, note) => setStudentPlanItemNote(entry!.entry, studentId, itemId, note),
                  section: (sectionId, done) => setStudentPlanSectionDone(entry!.entry, studentId, sectionId, done),
                  homework: {
                    review: (itemId, decision) => reviewHomework(entry!.entry, studentId, itemId, decision),
                    open: openHomeworkDocument,
                  },
                }}
                title={t("mentor.planOf", { name: plans.name || t("mentor.noName", { id: studentId ?? 0 }) })}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
