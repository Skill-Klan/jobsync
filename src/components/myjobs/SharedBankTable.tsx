import Link from "next/link";
import { ArrowDown, ArrowRight, ExternalLink } from "lucide-react";
import { StatusBadge } from "../StatusBadge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { getJobStatusBadgeColor } from "@/lib/badge-colors";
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

// The shared job bank as a table (D209). The student column is left out when
// one student's bank is open — every row is theirs.
export async function SharedBankTable({ rows, recordings, showStudent, sort }: {
  rows: BankRow[];
  recordings: Map<string, number>;
  showStudent: boolean;
  sort: SortLinks;
}) {
  const [t, format, label] = await Promise.all([getTranslations("jobs"), getFormatDate(), getLabel()]);
  if (!rows.length) return <p className="py-6 text-center text-muted-foreground">{t("sharedBank.empty")}</p>;
  const sortHead = (column: "date" | "company", text: string) => (
    <Link href={sort[column]} className="inline-flex items-center gap-1 hover:underline">
      {text}
      {sort.current === column && <ArrowDown className="h-3 w-3" aria-hidden="true" />}
    </Link>
  );
  return (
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
          const { status, date } = stageOf(row);
          const posting = postingUrl(row.jobUrl);
          const link = recordingsLink(row.company, recordings);
          return (
            <TableRow key={row.id}>
              {showStudent && <TableCell>{row.firstName ?? ""}</TableCell>}
              <TableCell className="font-medium">
                <span className="inline-flex items-center gap-1.5">
                  {row.company}
                  {posting && (
                    <a
                      href={posting}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      title={t("sharedBank.posting")}
                      aria-label={`${t("sharedBank.posting")}: ${row.company}`}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">{row.title}</TableCell>
              <TableCell>
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <StatusBadge label={label("jobStatus", status)} color={getJobStatusBadgeColor(status.value)} />
                  {date && <span className="text-xs text-muted-foreground">{format(date, DATE_PATTERNS.date)}</span>}
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">{format(dateOf(row), DATE_PATTERNS.date)}</TableCell>
              <TableCell>
                {link ? (
                  <Link href={link.href} className="inline-flex items-center gap-1 whitespace-nowrap text-primary hover:underline">
                    {t("sharedBank.recordings", { count: link.count })}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

// «By company» (D209): how many applied, how many students, how far they got.
// The company name searches the table for that company.
export async function SharedBankCompanies({ groups, recordings, companyHref }: {
  groups: CompanyGroup[];
  recordings: Map<string, number>;
  companyHref: (name: string) => string;
}) {
  const [t, format] = await Promise.all([getTranslations("jobs"), getFormatDate()]);
  if (!groups.length) return <p className="py-6 text-center text-muted-foreground">{t("sharedBank.empty")}</p>;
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
        {groups.map((group) => {
          const link = recordingsLink(group.name, recordings);
          return (
            <TableRow key={group.key}>
              <TableCell className="font-medium">
                <Link href={companyHref(group.name)} className="hover:underline">{group.name}</Link>
              </TableCell>
              <TableCell className="text-right">{group.jobs}</TableCell>
              <TableCell className="text-right">{group.students}</TableCell>
              <TableCell className="text-right">{group.interviews || "—"}</TableCell>
              <TableCell className="text-right">{group.offers || "—"}</TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">{format(group.last, DATE_PATTERNS.date)}</TableCell>
              <TableCell>
                {link ? (
                  <Link href={link.href} className="inline-flex items-center gap-1 whitespace-nowrap text-primary hover:underline">
                    {t("sharedBank.recordings", { count: link.count })}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
