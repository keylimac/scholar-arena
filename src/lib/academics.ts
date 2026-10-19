// Demo course dataset for Scholar Arena.
//
// This is sample/placeholder data for a fictional "Fall 2026" term so the app
// runs out of the box. Swap these consts for your own classes (or wire them to
// your LMS) — nothing here is real and no personal information is included.

export interface AcademicClass {
  id: string;
  name: string;      // course code, e.g. "CSCI 2200"
  title: string;
  time: string;      // short display time, or "ONLINE"
  days: string;      // "T/R" | "M/W" | "—"
  room: string;
  prof: string;
  crn: string;
  credits: number;
  grade: number | null; // null until real marks exist
  letter: string;
  risk: boolean;
  trend: number[];
}

export const TERM = {
  name: "Fall 2026",
  school: "Demo University",
  starts: "Aug 24",
  ends: "Dec 10",
  creditHours: 16,
};

export const CLASSES: AcademicClass[] = [
  { id: "unix",    name: "CSCI 2200", title: "Unix Fundamentals",       time: "12:40p", days: "T/R", room: "Science Hall 120", prof: "Prof. A. Rivera",  crn: "10001", credits: 3, grade: null, letter: "", risk: false, trend: [] },
  { id: "web",     name: "CSCI 3110", title: "Advanced Web Development", time: "10:10a", days: "T/R", room: "Science Hall 125", prof: "Prof. J. Chen",    crn: "10002", credits: 3, grade: null, letter: "", risk: false, trend: [] },
  { id: "net",     name: "CSCI 3400", title: "Networking Fundamentals",  time: "5:00p",  days: "M/W", room: "Science Hall 137", prof: "Dr. M. Osei",      crn: "10003", credits: 3, grade: null, letter: "", risk: false, trend: [] },
  { id: "data",    name: "CSCI 4047", title: "Data Analytics & Viz",     time: "ONLINE", days: "—",   room: "Online · async",   prof: "Prof. L. Park",    crn: "10004", credits: 3, grade: null, letter: "", risk: false, trend: [] },
  { id: "softeng", name: "CSCI 4250", title: "Software Engineering I",   time: "12:35p", days: "M/W", room: "Science Hall 215", prof: "Dr. S. Nasser",    crn: "10005", credits: 3, grade: null, letter: "", risk: false, trend: [] },
  { id: "biology", name: "BIOL 1110", title: "General Biology I",        time: "ASYNC",  days: "—",   room: "Online · lecture + lab", prof: "Dr. B. Hollis", crn: "10006", credits: 4, grade: null, letter: "", risk: false, trend: [] },
];

// Life events layered onto the calendar alongside classes + coursework. Sample
// data only — generic study blocks, shifts, and a biweekly "payday" marker, with
// no employer, amounts, or personal schedule. `date` is ISO (YYYY-MM-DD).
export interface LifeEvent {
  date: string;
  kind: "payday" | "work" | "assignment";
  title: string;
  sub?: string;
  time?: string;      // shift window, e.g. "3 – 11p"
  amount?: number;    // payday only, USD
}

export const LIFE_EVENTS: LifeEvent[] = [
  // Biweekly payday markers (no amount / employer — just to show the calendar).
  { date: "2026-08-26", kind: "payday", title: "Payday" },
  { date: "2026-09-09", kind: "payday", title: "Payday" },
  { date: "2026-09-23", kind: "payday", title: "Payday" },
  { date: "2026-10-07", kind: "payday", title: "Payday" },
  { date: "2026-10-21", kind: "payday", title: "Payday" },
  { date: "2026-11-04", kind: "payday", title: "Payday" },

  // Sample work shifts — generic, so the "plan study around work" view has data.
  { date: "2026-08-29", kind: "work", title: "Work shift", sub: "Part-time job", time: "9:00a – 5:00p" },
  { date: "2026-09-05", kind: "work", title: "Work shift", sub: "Part-time job", time: "9:00a – 5:00p" },
  { date: "2026-09-12", kind: "work", title: "Work shift", sub: "Part-time job", time: "9:00a – 5:00p" },
];

// Grouped for a weekly view.
export const WEEK: { day: string; classes: { code: string; title: string; time: string; room: string }[] }[] = [
  { day: "Monday", classes: [
    { code: "CSCI 4250", title: "Software Engineering I", time: "12:35 – 2:35p", room: "Science Hall 215" },
    { code: "CSCI 3400", title: "Networking Fundamentals", time: "5:00 – 6:50p", room: "Science Hall 137" },
  ]},
  { day: "Tuesday", classes: [
    { code: "CSCI 3110", title: "Advanced Web Development", time: "10:10a – 12:10p", room: "Science Hall 125" },
    { code: "CSCI 2200", title: "Unix Fundamentals", time: "12:40 – 2:40p", room: "Science Hall 120" },
  ]},
  { day: "Wednesday", classes: [
    { code: "CSCI 4250", title: "Software Engineering I", time: "12:35 – 2:35p", room: "Science Hall 215" },
    { code: "CSCI 3400", title: "Networking Fundamentals", time: "5:00 – 6:50p", room: "Science Hall 137" },
  ]},
  { day: "Thursday", classes: [
    { code: "CSCI 3110", title: "Advanced Web Development", time: "10:10a – 12:10p", room: "Science Hall 125" },
    { code: "CSCI 2200", title: "Unix Fundamentals", time: "12:40 – 2:40p", room: "Science Hall 120" },
  ]},
  { day: "Online", classes: [
    { code: "CSCI 4047", title: "Data Analytics & Visualization", time: "async", room: "Online" },
    { code: "BIOL 1110", title: "General Biology I", time: "async", room: "Online · lecture + lab" },
  ]},
];

// Per-course quick facts keyed by the course code used in WEEK. Powers the
// day-detail view in the schedule section.
export interface CourseInfo {
  instructor: string;
  email?: string;
  office?: string;
  meeting: string;        // full window, e.g. "Mon/Wed 12:35 – 2:35p"
  room?: string;
  format?: string;
  grading: { component: string; weight: string }[];  // weight = "%" or points
  note?: string;          // the one policy that bites — late/attendance/rounding
}

export const COURSE_INFO: Record<string, CourseInfo> = {
  "CSCI 2200": {
    instructor: "Prof. A. Rivera", email: "instructor@university.edu", office: "Science Hall 110",
    meeting: "Tue/Thu 12:40 – 2:40p", room: "Science Hall 120",
    format: "In-person · Unix/Linux command line + bash scripting",
    grading: [
      { component: "Labs / Homework", weight: "~400 pts" },
      { component: "In-class exercises", weight: "~120 pts" },
      { component: "Exams (midterm + final)", weight: "300 pts" },
      { component: "Quizzes", weight: "~50 pts" },
    ],
    note: "Work-heavy — labs/homework outweigh exams. Late labs are not accepted.",
  },
  "CSCI 3400": {
    instructor: "Dr. M. Osei", email: "instructor@university.edu", office: "Science Hall 152",
    meeting: "Mon/Wed 5:00 – 6:50p", room: "Science Hall 137",
    format: "In-person lecture · OSI + TCP/IP, protocol-analyzer labs",
    grading: [
      { component: "Exams (3)", weight: "70%" },
      { component: "Lab Exploration", weight: "15%" },
      { component: "Conceptual Exercises", weight: "15%" },
    ],
    note: "Exam-heavy — the 3 exams are 70%. No rounding; late work not accepted.",
  },
  "CSCI 3110": {
    instructor: "Prof. J. Chen", email: "instructor@university.edu", office: "Science Hall 158",
    meeting: "Tue/Thu 10:10a – 12:10p", room: "Science Hall 125",
    format: "In-person · server-side framework, a scripting language, and SQL",
    grading: [
      { component: "Tests (3 · in-class)", weight: "60%" },
      { component: "Labs", weight: "20%" },
      { component: "Term Project", weight: "20%" },
    ],
    note: "Tests are in-class with no make-ups.",
  },
  "CSCI 4047": {
    instructor: "Prof. L. Park", email: "instructor@university.edu", office: "Online",
    meeting: "Online · asynchronous", room: "Online",
    format: "Fully online · data acquisition, analysis, visualization",
    grading: [
      { component: "Quizzes (~11)", weight: "30%" },
      { component: "Exercises (~11)", weight: "30%" },
      { component: "Final Exam", weight: "20%" },
      { component: "Midterm Exam", weight: "10%" },
      { component: "Project", weight: "10%" },
    ],
    note: "Weekly grind — everything due Monday night. Steep late penalty.",
  },
  "CSCI 4250": {
    instructor: "Dr. S. Nasser", email: "instructor@university.edu", office: "Science Hall 215",
    meeting: "Mon/Wed 12:35 – 2:35p", room: "Science Hall 215",
    format: "In-person · full SDLC, team web-app project (Agile, git)",
    grading: [
      { component: "Exams (midterm + final)", weight: "40%" },
      { component: "Team Project", weight: "20%" },
      { component: "Class activities", weight: "20%" },
      { component: "Quizzes", weight: "10%" },
      { component: "Homework", weight: "10%" },
    ],
    note: "Attendance enforced — misses cost a letter grade. Late work by prior approval only.",
  },
  "BIOL 1110": {
    instructor: "Dr. B. Hollis", email: "instructor@university.edu", office: "By appointment",
    meeting: "Online · asynchronous", room: "Online · lecture + kit lab",
    format: "Online · 8-week session · lecture + at-home kit lab",
    grading: [
      { component: "Lecture Tests (4)", weight: "50%" },
      { component: "Lecture Assignments", weight: "20%" },
      { component: "Lab Quizzes (6)", weight: "15%" },
      { component: "Lab Assignments", weight: "15%" },
    ],
    note: "Lecture 70% / Lab 30%, but a lab average below 60% is an automatic F. Fast pace — late = zero.",
  },
};

// Rich course content — overview, objectives, modules, schedule. Powers the
// course-detail view and gives the tutor real material to build study decks from.
// Keyed by class id. Sample content for the demo subjects.
export interface CourseDetail {
  school?: string;
  term?: string;
  overview: string;
  format: string;
  objectives: string[];
  instructor?: string;
  keyDates?: { label: string; date: string }[];
  grading?: { component: string; weight: string; note?: string }[];
  gradingRule?: string;
  modules?: { title: string; topics?: string[] }[];
  assessments?: { name: string; due?: string; weight?: string }[];
  materials?: string[];
  files?: { name: string; url: string; kind: "pdf" | "ppt" | "csv" | "doc" | "link" | "html" }[];
  latePolicy?: string;
  schedule?: { week: number; items: { name: string; due: string; kind: "test" | "quiz" | "lab" | "journal" | "assignment" }[] }[];
}

export const COURSE_DETAIL: Record<string, CourseDetail> = {
  unix: {
    school: "Demo University",
    term: "Fall 2026 · In-person · Tue/Thu 12:40–2:40p",
    overview:
      "The usage of UNIX and UNIX-like command environments — core command-line tools, the file system, and a UNIX scripting language (bash). The core of the class is hands-on practice: walk-throughs and problem-solving on a remote Linux server.",
    format: "In-person lecture + lab. Heavy weekly lab/homework cadence; quizzes + exams online.",
    instructor: "Prof. A. Rivera",
    objectives: [
      "Apply the basic UNIX command set (ssh, man, pwd, cd, ls, cat, cp, mv, rm, mkdir).",
      "Navigate the file system: permissions, hard & symbolic links, mount points.",
      "Edit files with common UNIX editors (nano & vim).",
      "Transform output with pipes and filters (cut, grep, sort, uniq, wc, tr, awk).",
      "Write bash: variables, selection, looping, functions.",
      "Use regular expressions and recursive directory traversal (find).",
    ],
    keyDates: [
      { label: "Term starts", date: "Aug 24, 2026" },
      { label: "Term ends", date: "Dec 10, 2026" },
    ],
    grading: [
      { component: "Labs / Homework (~10)", weight: "~400 pts", note: "the biggest chunk — practice-driven" },
      { component: "In-class exercises (~5)", weight: "~120 pts" },
      { component: "Exams (midterm + final)", weight: "300 pts" },
      { component: "Quizzes (~10)", weight: "~50 pts" },
    ],
    gradingRule: "Work-heavy — labs/homework outweigh exams.",
    modules: [
      { title: "Command environment", topics: ["Intro to Unix", "Directories", "Working with files", "Common commands"] },
      { title: "Text processing", topics: ["Pipes / filters", "Regular expressions", "find", "awk", "vim"] },
      { title: "Scripting", topics: ["bash scripting", "Formatting CLI output", "Intro to system administration"] },
    ],
    materials: ["The Linux Command Line (Shotts)", "How Linux Works (Ward)"],
    latePolicy: "Late labs/homework are not accepted. Missed quizzes can't be made up.",
  },
  web: {
    school: "Demo University",
    term: "Fall 2026 · In-person · Tue/Thu 10:10a–12:10p",
    overview:
      "Advanced web coding: building accessible, modern web applications that integrate current web standards, with a server-side framework, a client-side scripting language, and a relational database.",
    format: "In-person lecture + lab. Labs every other week; a multi-deliverable term project.",
    instructor: "Prof. J. Chen",
    objectives: [
      "Understand advanced web coding concepts.",
      "Implement web applications using advanced web-development concepts.",
      "Add usability to a page using a current scripting language or tool.",
      "Create an accessible, modern web application that integrates current web standards.",
    ],
    keyDates: [
      { label: "Term starts", date: "Aug 24, 2026" },
      { label: "Term ends", date: "Dec 10, 2026" },
    ],
    grading: [
      { component: "Tests (3 · in-class)", weight: "60%", note: "no make-ups" },
      { component: "Labs", weight: "20%" },
      { component: "Term Project", weight: "20%" },
    ],
    modules: [
      { title: "Prerequisites", topics: ["Object-oriented programming", "Database concepts", "HTML, CSS"] },
      { title: "Development", topics: ["Server-side framework", "Client-side scripting", "SQL", "An editor/IDE"] },
    ],
    materials: ["Lectures + labs (no textbook)."],
    latePolicy: "Tests are in-class with no make-ups.",
  },
  net: {
    school: "Demo University",
    term: "Fall 2026 · In-person · Mon/Wed 5:00–6:50p",
    overview:
      "Study of computer network operation: the OSI and TCP/IP models, network media, LAN theory & practice, switching/routing, and TCP/IP operation. A protocol analyzer is used extensively.",
    format: "In-person lecture, organized around module-based learning with online content + assessment.",
    instructor: "Dr. M. Osei",
    objectives: [
      "Describe the basic hardware and software components of networking.",
      "Describe the OSI networking model and each layer's responsibilities.",
      "Demonstrate operation of selected applications/hardware for running networks.",
      "Use network utilities like protocol analyzers to illustrate network operations.",
    ],
    keyDates: [
      { label: "Term starts", date: "Aug 24, 2026" },
      { label: "Term ends", date: "Dec 10, 2026" },
    ],
    grading: [
      { component: "Exams (3 · 2 chapters each)", weight: "70%" },
      { component: "Lab Exploration Activities", weight: "15%" },
      { component: "Conceptual Application Exercises", weight: "15%" },
    ],
    gradingRule: "No rounding of calculated grades.",
    modules: [
      { title: "Foundations", topics: ["Networking overview", "OSI & Internet models"] },
      { title: "Upper layers", topics: ["Application (HTTP, DNS)", "Transport (TCP vs UDP)"] },
      { title: "Lower layers", topics: ["Network (IP addressing/routing)", "Data link (Ethernet)", "Physical media"] },
    ],
    materials: ["A standard top-down computer networking textbook.", "A free protocol analyzer (e.g. Wireshark)."],
    latePolicy: "Exam-heavy. No rounding; late work not accepted.",
  },
  softeng: {
    school: "Demo University",
    term: "Fall 2026 · In-person · Mon/Wed 12:35–2:35p",
    overview:
      "Software systems development as an engineering discipline. All phases of the SDLC are examined — requirements, design, construction, testing, maintenance — with a realistic team project, automated tooling, and written & oral communication.",
    format: "In-person. Team project is a web app managed with Agile practices and git.",
    instructor: "Dr. S. Nasser",
    objectives: [
      "Understand the software development lifecycle and lifecycle models.",
      "Create, evaluate, and use project artifacts in each SDLC phase.",
      "Participate on project teams across the SDLC activities.",
      "Show awareness of legal, professional, and ethical issues in software engineering.",
      "Use tools to track requirements, model design, write code, test, and manage progress.",
    ],
    keyDates: [
      { label: "Term starts", date: "Aug 24, 2026" },
      { label: "Quiz 1 available", date: "Aug 31, 2026" },
      { label: "Term ends", date: "Dec 10, 2026" },
    ],
    grading: [
      { component: "Exams (midterm + final)", weight: "40%" },
      { component: "Class activities", weight: "20%" },
      { component: "Team Project", weight: "20%" },
      { component: "Quizzes", weight: "10%" },
      { component: "Homework", weight: "10%" },
    ],
    modules: [
      { title: "Process & modeling", topics: ["SDLC & lifecycle models", "Requirements analysis", "UML modeling"] },
      { title: "Build", topics: ["Design", "Implementation & refactoring", "Manual & automated testing"] },
      { title: "Delivery", topics: ["Source control", "CI/CD pipeline", "Process models"] },
    ],
    materials: ["No required textbook."],
    latePolicy: "Attendance is tracked — misses cost a letter grade. Late work needs prior approval.",
    schedule: [
      { week: 1, items: [{ name: "Quiz 1", due: "2026-08-31", kind: "quiz" }] },
    ],
  },
  data: {
    school: "Demo University",
    term: "Fall 2026 · Online · asynchronous",
    overview:
      "Data acquisition, cleaning, analysis, and visualization using readily available tools to discover trends and inform decisions. No prior programming required. Topics: data exploration, preprocessing, model selection and evaluation, classification, clustering, and presentation.",
    format: "Fully online, asynchronous. Lecture videos per module; weekly quizzes + exercises due Monday night.",
    instructor: "Prof. L. Park",
    objectives: [
      "Define basic concepts in data analytics and list state-of-the-art technologies.",
      "Design applications to conduct data analytics using scientific methods.",
      "Critique data mining techniques and their suitability to a given problem.",
      "Interpret and visualize knowledge extracted from data.",
      "Draw reasonable conclusions and argue for trends in a dataset.",
    ],
    keyDates: [
      { label: "Term starts", date: "Aug 24, 2026" },
      { label: "Week 1 quiz + Exercise 1 due", date: "Aug 31, 2026" },
      { label: "Term ends", date: "Dec 10, 2026" },
    ],
    grading: [
      { component: "Quizzes (~11)", weight: "30%" },
      { component: "Exercises (~11)", weight: "30%" },
      { component: "Final Exam", weight: "20%" },
      { component: "Midterm Exam", weight: "10%" },
      { component: "Project", weight: "10%" },
    ],
    modules: [
      { title: "Foundations", topics: ["What is data analytics", "R vs Python"] },
      { title: "Techniques", topics: ["Classification", "Clustering", "Model evaluation"] },
      { title: "Communication", topics: ["Visualization", "Reporting"] },
    ],
    materials: ["Optional: a standard data-mining / data-analysis textbook."],
    latePolicy: "Steep late penalty, scaling per day. Everything due Monday night.",
    schedule: [
      { week: 1, items: [
        { name: "Quiz 1 — What is Data Analytics", due: "2026-08-31", kind: "quiz" },
        { name: "Exercise 1", due: "2026-08-31", kind: "assignment" },
      ]},
    ],
  },
  biology: {
    school: "Demo University",
    term: "Fall 2026 · 8-week online session",
    overview:
      "Principles and concepts of biology — basic biological chemistry, molecular and cellular biology, metabolism and energy, genetics, evolution, and ecology. On completion you should understand life at the molecular and cellular levels.",
    format: "100% online, asynchronous. Includes an online lab with hands-on kit work (photo-documented submissions).",
    instructor: "Dr. B. Hollis",
    objectives: [
      "Summarize the role of chemistry in basic biological sciences.",
      "Characterize the role of major molecular groups in biology.",
      "Recognize the components of cells and compare the major cell types.",
      "Apply the rules of energy transfer to metabolism and photosynthesis.",
      "Explain genetic inheritance and its role in evolution.",
      "Demonstrate the basic principles of ecology.",
    ],
    keyDates: [
      { label: "Course starts", date: "Aug 17, 2026" },
      { label: "Withdrawal deadline", date: "Sep 21, 2026" },
      { label: "Course ends", date: "Oct 12, 2026" },
    ],
    grading: [
      { component: "Lecture — Tests (4)", weight: "50%" },
      { component: "Lecture — Assignments", weight: "20%" },
      { component: "Lab — Quizzes (6)", weight: "15%" },
      { component: "Lab — Assignments", weight: "15%" },
    ],
    gradingRule: "Lecture = 70%, Lab = 30%. A lab average below 60% is an automatic F.",
    materials: ["Required textbook / lab manual + an at-home lab kit."],
    latePolicy: "The course moves fast — late submissions receive a zero.",
    schedule: [
      { week: 1, items: [
        { name: "Course Entry Assignment", due: "2026-08-20", kind: "assignment" },
        { name: "Mindset Journal", due: "2026-08-24", kind: "journal" },
        { name: "Week 1 Quizzes", due: "2026-08-24", kind: "quiz" },
        { name: "Lab 1 — Getting Started & Lab Safety", due: "2026-08-31", kind: "lab" },
        { name: "Lab 2 — The Scientific Method", due: "2026-08-31", kind: "lab" },
      ]},
      { week: 2, items: [
        { name: "Week 2 Quizzes", due: "2026-08-31", kind: "quiz" },
        { name: "Lab Quiz 1", due: "2026-08-31", kind: "quiz" },
        { name: "Lab 3 — Biological Macromolecules", due: "2026-08-31", kind: "lab" },
      ]},
      { week: 3, items: [
        { name: "Lecture 1 Test", due: "2026-09-08", kind: "test" },
        { name: "Lab 5 — Cell Membrane Transport", due: "2026-09-08", kind: "lab" },
        { name: "Lab 6 — Diffusion & Osmosis", due: "2026-09-08", kind: "lab" },
      ]},
      { week: 4, items: [
        { name: "Lab 8 — Cellular Respiration", due: "2026-09-14", kind: "lab" },
        { name: "Lab 9 — Photosynthesis", due: "2026-09-14", kind: "lab" },
      ]},
      { week: 5, items: [
        { name: "Lecture 2 Test", due: "2026-09-21", kind: "test" },
        { name: "Lab 10 — Mitosis & Meiosis", due: "2026-09-21", kind: "lab" },
      ]},
      { week: 6, items: [
        { name: "Lab 11 — Mendelian Genetics", due: "2026-09-28", kind: "lab" },
        { name: "Lab 12 — Population Genetics", due: "2026-09-28", kind: "lab" },
      ]},
      { week: 7, items: [
        { name: "Lecture Test 3", due: "2026-10-05", kind: "test" },
        { name: "Case Study", due: "2026-10-05", kind: "assignment" },
      ]},
      { week: 8, items: [
        { name: "End of Class Journal", due: "2026-10-12", kind: "journal" },
        { name: "Lecture Test 4", due: "2026-10-12", kind: "test" },
      ]},
    ],
  },
};
