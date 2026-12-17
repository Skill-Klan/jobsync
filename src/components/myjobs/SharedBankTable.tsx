import Link from "next/link";
import { ArrowDown, ArrowRight, ExternalLink } from "lucide-react";
import { StatusBadge } from "../StatusBadge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { getJobStatusBadgeColor } from "@/lib/badge-colors";
import { cn } from "@/lib/utils";
import { DATE_PATTERNS } from "@/i18n/dates";
import { getFormatDate, getLabel, getTranslations } from "@/i18n/server";
import {
  dateOf,
  postingUrl,
  recordingsLink,
  stageOf,
  type BankRow,
  type CompanyGroup,
} from "@/skillklan/jobBankView";

type SortLinks = { date: string; company: string; current: "date" | "company" };

// «N recordings →» (D212), or nothing when the library has no exact match.
function RecordingsLink({ company, recordings, text, back, className }: {
  company: string;
  recordings: Map<string, number>;
  text: (count: number) => string;
  back: string;
  className?: string;
}) {
  const link = recordingsLink(company, recordings, back);
  if (!link) return null;
  return (
    <Link href={link.href} className={cn("inline-flex items-center gap-1 whitespace-nowrap text-primary hover:underline", className)}>
      {text(link.count)}
      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

// The employer's posting (D211); the padding gives a finger a 30 px target
// around the 14 px icon without moving the text.
function PostingLink({ company, href, text }: { company: string; href: string; text: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      title={text}
      aria-label={`${text}: ${company}`}
      className="-m-2 inline-flex p-2 text-muted-foreground hover:text-foreground"
    >
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
    </a>
  );
}

// The shared job bank as a table (D209). The student column is left out when
// one student's bank is open — every row is theirs. On a phone the same rows
// are cards: six columns do not fit, and the stage and the recordings link —
// what the page is for — would sit off screen.
export async function SharedBankTable({ rows, recordings, showStudent, sort, back }: {
  rows: BankRow[];
  recordings: Map<string, number>;
  showStudent: boolean;
  sort: SortLinks;
  back: string; // this page's own address — the library's way back
}) {
  const [t, format, label] = await Promise.all([getTranslations("jobs"), getFormatDate(), getLabel()]);
  const recordingsText = (count: number) => t("sharedBank.recordings", { count });
  // A sortable column shows a faint arrow; the one sorted by, a solid one.
  const sortHead = (column: "date" | "company", text: string) => (
    <Link href={sort[column]} className="inline-flex items-center gap-1 hover:underline">
      {text}
      <ArrowDown className={cn("h-3 w-3", sort.current !== column && "opacity-30")} aria-hidden="true" />
    </Link>
  );
  const stage = (row: BankRow) => {
    const { status, date } = stageOf(row);
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <StatusBadge className="whitespace-nowrap" label={label("jobStatus", status)} color={getJobStatusBadgeColor(status.value)} />
        {date && <span className="whitespace-nowrap text-xs text-muted-foreground">{format(date, DATE_PATTERNS.date)}</span>}
      </span>
    );
  };

  return (
    <>
      <ul className="divide-y rounded-md border sm:hidden" data-testid="shared-job-cards">
        {rows.map((row) => {
          const posting = postingUrl(row.jobUrl);
          return (
            <li key={row.id} className="space-y-2 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 font-medium">
                    {row.company}
                    {posting && <PostingLink company={row.company} href={posting} text={t("sharedBank.posting")} />}
                  </p>
                  <p className="text-sm text-muted-foreground">{row.title}</p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">{format(dateOf(row), DATE_PATTERNS.date)}</span>
              </div>
              {stage(row)}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm empty:hidden">
                {showStudent && row.firstName && <span className="text-muted-foreground">{row.firstName}</span>}
                {/* No column header on a card: the link says what it counts. 40 px tall — a finger's target. */}
                <RecordingsLink
                  company={row.company}
                  recordings={recordings}
                  text={(count) => t("sharedBank.recordingsLong", { count })}
                  back={back}
                  className="ml-auto min-h-10"
                />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="hidden sm:block">
        <Table data-testid="shared-job-table">
          <TableHeader>
            <TableRow>
              {showStudent && <TableHead>{t("sharedBank.colStudent")}</TableHead>}
              <TableHead aria-sort={sort.current === "company" ? "ascending" : undefined}>{sortHead("company", t("sharedBank.colCompany"))}</TableHead>
              <TableHead>{t("sharedBank.colPosition")}</TableHead>
              <TableHead>{t("sharedBank.colStage")}</TableHead>
              <TableHead aria-sort={sort.current === "date" ? "descending" : undefined}>{sortHead("date", t("sharedBank.colApplied"))}</TableHead>
              <TableHead>{t("sharedBank.colRecordings")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const posting = postingUrl(row.jobUrl);
              return (
                <TableRow key={row.id}>
                  {showStudent && <TableCell>{row.firstName ?? ""}</TableCell>}
                  <TableCell className="font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      {row.company}
                      {posting && <PostingLink company={row.company} href={posting} text={t("sharedBank.posting")} />}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{row.title}</TableCell>
                  <TableCell>{stage(row)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{format(dateOf(row), DATE_PATTERNS.date)}</TableCell>
                  <TableCell>
                    {recordingsLink(row.company, recordings) ? (
                      <RecordingsLink company={row.company} recordings={recordings} text={recordingsText} back={back} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

// «By company» (D209): how many applied, how many students, how far they got.
// The company name opens the table on that company's key — the same rows the
// line counts.
export async function SharedBankCompanies({ groups, recordings, companyHref, back }: {
  groups: CompanyGroup[];
  recordings: Map<string, number>;
  companyHref: (key: string) => string;
  back: string;
}) {
  const [t, format] = await Promise.all([getTranslations("jobs"), getFormatDate()]);
  const recordingsText = (count: number) => t("sharedBank.recordings", { count });
  return (
    <Table data-testid="shared-job-companies">
      <TableHeader>
        <TableRow>
          <TableHead>{t("sharedBank.colCompany")}</TableHead>
          <TableHead className="text-right">{t("sharedBank.colJobs")}</TableHead>
          <TableHead className="text-right">{t("sharedBank.colStudents")}</TableHead>
          <TableHead className="text-right">{t("sharedBank.colInterviews")}</TableHead>
          <TableHead className="text-right">{t("sharedBank.colOffers")}</TableHead>
          <TableHead>{t("sharedBank.colLast")}</TableHead>
          <TableHead>{t("sharedBank.colRecordings")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group) => (
          <TableRow key={group.key}>
            <TableCell className="font-medium">
              <Link href={companyHref(group.key)} className="hover:underline">{group.name}</Link>
            </TableCell>
            <TableCell className="text-right">{group.jobs}</TableCell>
            <TableCell className="text-right">{group.students}</TableCell>
            <TableCell className="text-right">{group.interviews || "—"}</TableCell>
            <TableCell className="text-right">{group.offers || "—"}</TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{format(group.last, DATE_PATTERNS.date)}</TableCell>
            <TableCell>
              {recordingsLink(group.name, recordings) ? (
                <RecordingsLink company={group.name} recordings={recordings} text={recordingsText} back={back} />
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
