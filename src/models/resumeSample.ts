import { SectionType, type Resume } from "./profile.model";

// The made-up resume the template gallery draws every template on (resume
// builder R3), so a template can be seen before a single field is filled.
// No real person: the e-mail and links are on the reserved example.com and
// the phone is all zeros. English, as every resume is (D169). Every section a
// student can fill in has something in it, so a template shows its whole
// layout, and it fits one page in each, as a junior's resume should.
const d = (s: string) => new Date(s);
const place = (label: string) => ({ id: label, label, value: label });
const skill = (order: number, category: string, label: string) => ({
  order,
  category,
  tagId: `sample-skill-${order}`,
  Tag: { id: `sample-skill-${order}`, label, value: label.toLowerCase() },
});

export const SAMPLE_RESUME: Resume = {
  id: "sample-resume",
  title: "Sample resume",
  ContactInfo: {
    id: "sample-contact",
    resumeId: "sample-resume",
    firstName: "Alex",
    lastName: "Sample",
    headline: "Junior QA Engineer",
    email: "alex.sample@example.com",
    phone: "+380 00 000 00 00",
    address: "Kyiv, Ukraine",
    url1: "https://example.com/in/alex-sample",
    url2: "https://portfolio.example.com",
  },
  ResumeSections: [
    {
      resumeId: "sample-resume",
      sectionType: SectionType.SUMMARY,
      sectionTitle: "Summary",
      summary: {
        content:
          "<p>Junior QA engineer moving from retail into software testing: clear test cases, API checks, reproducible bug reports.</p>",
      },
    },
    {
      resumeId: "sample-resume",
      sectionType: SectionType.SKILLS,
      sectionTitle: "Skills",
      skills: [
        skill(0, "Testing", "Test design"),
        skill(1, "Testing", "API testing"),
        skill(2, "Testing", "Regression testing"),
        skill(3, "Tools", "Postman"),
        skill(4, "Tools", "Jira"),
      ],
    },
    {
      resumeId: "sample-resume",
      sectionType: SectionType.EXPERIENCE,
      sectionTitle: "Experience",
      workExperiences: [
        {
          id: "sample-job-1",
          jobTitle: place("QA Intern"),
          Company: place("Example Apps"),
          location: place("Kyiv"),
          startDate: d("2026-01-01"),
          endDate: d("2026-06-01"),
          description:
            "<ul><li>Wrote 120 test cases for a shopping app; found 45 bugs, 12 blocking the release.</li></ul>",
        },
        {
          id: "sample-job-2",
          jobTitle: place("Store Supervisor"),
          Company: place("Example Retail"),
          location: place("Lviv"),
          startDate: d("2022-03-01"),
          endDate: d("2025-12-01"),
          description:
            "<ul><li>Led a team of six; cut stock-count errors by a third.</li></ul>",
        },
      ],
    },
    {
      resumeId: "sample-resume",
      sectionType: SectionType.EDUCATION,
      sectionTitle: "Education",
      educations: [
        {
          id: "sample-education",
          institution: "Example State University",
          degree: "BSc",
          fieldOfStudy: "Economics",
          location: place("Lviv"),
          startDate: d("2017-09-01"),
          endDate: d("2021-06-01"),
        },
      ],
    },
    {
      resumeId: "sample-resume",
      sectionType: SectionType.CERTIFICATION,
      sectionTitle: "Certifications",
      licenseOrCertifications: [
        {
          id: "sample-course",
          title: "Manual QA Course",
          organization: "Example Academy",
          issueDate: d("2025-11-01"),
        },
      ],
    },
    {
      resumeId: "sample-resume",
      sectionType: SectionType.PROJECT,
      sectionTitle: "Projects",
      projects: [
        {
          id: "sample-project",
          name: "Bookstore API tests",
          role: "Author",
          startDate: d("2025-09-01"),
          endDate: d("2025-11-01"),
          description: "- Automated 40 API checks in Postman.",
        },
      ],
    },
    {
      resumeId: "sample-resume",
      sectionType: SectionType.LANGUAGE,
      sectionTitle: "Languages",
      languages: [
        { id: "sample-language", name: "English", level: "B2" },
      ],
    },
    {
      resumeId: "sample-resume",
      sectionType: SectionType.VOLUNTEERING,
      sectionTitle: "Volunteering",
      volunteering: [
        {
          id: "sample-volunteering",
          organization: "Example Food Bank",
          role: "Coordinator",
          startDate: d("2024-05-01"),
          endDate: null,
          description: null,
        },
      ],
    },
  ],
} as Resume;
