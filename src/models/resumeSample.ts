import { SectionType, type Resume } from "./profile.model";

// The made-up resume the template gallery draws every template on (resume
// builder R3) — in the headings, dates and levels of the resume's own language
// (R7, D177); the made-up text itself stays English, so a template can be seen before a single field is filled.
// No real person: the e-mail and links are on the reserved example.com and
// the phone is all zeros. Every section a student can fill in has something in
// it, so a template shows its whole layout, and it fits one page in each. It
// reads like the candidate SkillKlan students are — applying for middle roles —
// and names no grade (D178).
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
    headline: "QA Engineer",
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
          "<p>QA engineer with three years of testing web and mobile products: test design, API and regression testing, bug reports developers act on.</p>",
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
          jobTitle: place("QA Engineer"),
          Company: place("Example Apps"),
          location: place("Kyiv"),
          startDate: d("2024-02-01"),
          endDate: null,
          description:
            "<ul><li>Owned testing of a shopping app: 300 test cases, escaped bugs down by 40%.</li></ul>",
        },
        {
          id: "sample-job-2",
          jobTitle: place("QA Engineer"),
          Company: place("Example Soft"),
          location: place("Lviv"),
          startDate: d("2022-01-01"),
          endDate: d("2024-01-01"),
          description:
            "<ul><li>Automated 150 API checks in Postman; regression down from 3 days to 1.</li></ul>",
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
          title: "Test Automation Course",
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
