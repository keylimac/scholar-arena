"""Generates the mock schedules and syllabi used in the live demo.

Run from the repo root:   python docs/demo-data/make_demo_files.py
Needs:                    pip install python-docx

Everything here is invented (names, courses, dates). Spring 2027 starts Monday 2027-01-11.
The Fall 2026 syllabus mixes past and upcoming dates on purpose: the preview leaves past
items unticked, which is a nice thing to show.
"""
from datetime import date, timedelta
from pathlib import Path

from docx import Document
from docx.shared import Pt

OUT = Path(__file__).resolve().parent
SPRING = date(2027, 1, 11)   # Monday of week 1
FALL = date(2026, 8, 24)     # Monday of week 1


def day(start, week, weekday):  # weekday: Mon=0
    return start + timedelta(days=7 * (week - 1) + weekday)


def long(d): return d.strftime("%B ") + str(d.day) + d.strftime(", %Y")
def short(d): return d.strftime("%b ") + str(d.day)
def wshort(d): return d.strftime("%a, %b ") + str(d.day)
def num(d): return f"{d.month}/{d.day}"


def write_docx(path, title_lines, paragraphs=(), table=None):
    doc = Document()
    st = doc.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(11)
    for i, t in enumerate(title_lines):
        doc.add_heading(t, level=1 if i == 0 else 2)
    for p in paragraphs:
        doc.add_paragraph(p)
    if table:
        t = doc.add_table(rows=len(table), cols=len(table[0])); t.style = "Table Grid"
        for r, row in enumerate(table):
            for c, v in enumerate(row):
                t.cell(r, c).text = str(v)
    doc.save(path)


# ───────────────────────────── class schedules (Spring 2027) ─────────────────────────────
CLASSES = [
    # code, name, days text, start, end, room, instructor
    ("CSCI 4310-001", "Database Systems", "TR", "9:30 AM", "10:45 AM", "Gilbert 109", "Dr. Maria Santos"),
    ("MATH 2020-002", "Linear Algebra", "MWF", "10:00 AM", "10:50 AM", "Math 3", "Prof. Alan Reyes"),
    ("BIOL 1120-001", "General Biology II", "MW", "1:00 PM", "2:15 PM", "Science Hall 120", "Dr. Priya Nair"),
    ("PSYC 1310-004", "Introduction to Psychology", "TR", "1:00 PM", "2:15 PM", "Johnson 201", "Dr. Lena Park"),
    ("HIST 1120-003", "US History Since 1877", "MWF", "11:00 AM", "11:50 AM", "Humanities 4", "Dr. Omar Hayes"),
]

# 1) registrar-style plain text
lines = ["EAST TENNESSEE STATE UNIVERSITY (MOCK DATA)", "Spring 2027 Class Schedule", "Student: Demo Student    Credit hours: 16", ""]
lines.append("Course          Title                         Days  Time                    Room              Instructor")
for code, name, days, s, e, room, inst in CLASSES:
    lines.append(f"{code:<15} {name:<29} {days:<5} {s} - {e:<10}  {room:<17} {inst}")
lines += ["", "Classes begin Monday, January 11, 2027. Finals week begins April 26, 2027."]
(OUT / "class-schedule.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

# 2) Word table
write_docx(OUT / "class-schedule.docx", ["Spring 2027 Class Schedule", "Demo Student (mock data)"],
           table=[["Course", "Title", "Days", "Time", "Room", "Instructor"]] +
                 [[c, n, d, f"{s} - {e}", r, i] for c, n, d, s, e, r, i in CLASSES])

# 3) CSV
csv = ["Course Code,Course Name,Days,Start Time,End Time,Instructor,Room"]
for c, n, d, s, e, r, i in CLASSES:
    csv.append(f'{c.split("-")[0]},{n},{d},{s},{e},{i},{r}')
(OUT / "class-schedule.csv").write_text("\n".join(csv) + "\n", encoding="utf-8")

# 4) ICS (weekly, BYDAY)
BYDAY = {"M": "MO", "T": "TU", "W": "WE", "R": "TH", "F": "FR"}
def byday(days):
    out, i = [], 0
    while i < len(days):
        out.append(BYDAY[days[i]]); i += 1
    return ",".join(out)
def hhmm(t):
    h, rest = t.split(":"); m, ap = rest.split(" ")
    h = int(h) % 12 + (12 if ap == "PM" else 0)
    return f"{h:02d}{m}00"
ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Scholar Arena Demo//EN"]
for n, (c, name, d, s, e, r, inst) in enumerate(CLASSES):
    ics += ["BEGIN:VEVENT", f"UID:demo-{n}@scholar-arena", f"SUMMARY:{c.split('-')[0]} - {name}",
            f"DTSTART:20270111T{hhmm(s)}", f"DTEND:20270111T{hhmm(e)}",
            f"RRULE:FREQ=WEEKLY;BYDAY={byday(d)};UNTIL=20270430T000000Z",
            f"LOCATION:{r}", f"DESCRIPTION:Instructor: {inst}", "END:VEVENT"]
ics.append("END:VCALENDAR")
(OUT / "class-schedule.ics").write_text("\r\n".join(ics) + "\r\n", encoding="utf-8")

# ───────────────────────────── syllabi ─────────────────────────────

# A) CSCI 4310 Database Systems — plain text, "Week N | Day, Mon D | item"
s = SPRING
rows = [
    (1, 1, "Lecture: What is a database?", None),
    (2, 0, "No class (Martin Luther King Jr. Day)", None),
    (2, 3, "Homework 1 - ER diagrams due (5%)", None),
    (3, 3, "Homework 2 - SQL basics due (5%)", None),
    (4, 1, "Quiz 1 - normal forms (5%)", None),
    (5, 3, "Homework 3 - joins and subqueries due 11:59 PM (5%)", None),
    (6, 1, "Midterm exam 6:00 PM (25%)", None),
    (8, 3, "Project proposal due (5%)", None),
    (9, 0, "Spring break - no class", None),
    (10, 3, "Homework 4 - transactions due (5%)", None),
    (11, 1, "Quiz 2 - indexing (5%)", None),
    (13, 3, "Homework 5 - NoSQL comparison due (5%)", None),
    (14, 3, "Final project presentation (20%)", None),
    (16, 1, "Final exam 8:00 AM (25%)", None),
]
t = ["CSCI 4310 - Database Systems", "Course Syllabus, Spring 2027", "",
     "Instructor: Dr. Maria Santos (msantos@example.edu)",
     "Meets: TR 9:30 AM - 10:45 AM in Gilbert 109",
     "Office hours: Wednesdays 2-3 PM, Gilbert 214", "",
     "Grading: Homework 25%, Quizzes 10%, Midterm 25%, Final 25%, Project 15%.", "",
     "Course schedule", "Week | Date | Topic / Due"]
for w, wd, item, _ in rows:
    t.append(f"Week {w} | {wshort(day(s, w, wd))} | {item}")
(OUT / "syllabus-CSCI4310-Spring2027.txt").write_text("\n".join(t) + "\n", encoding="utf-8")

# B) MATH 2020 Linear Algebra — Word, table with numeric dates (m/d)
rows = [
    (1, 2, "Vectors and matrices", ""), (2, 2, "Gaussian elimination", "Problem Set 1 due"),
    (3, 4, "Vector spaces", "Problem Set 2 due"), (4, 2, "Linear independence", "Quiz 1"),
    (5, 4, "Linear maps", "Problem Set 3 due"), (7, 2, "Review", ""), (7, 4, "Midterm exam, 7:00 PM", "Midterm exam"),
    (9, 2, "Spring break", "No class"), (10, 4, "Determinants", "Problem Set 4 due"),
    (12, 2, "Eigenvalues", "Quiz 2"), (13, 4, "Diagonalization", "Problem Set 5 due"),
    (15, 2, "Review", ""), (16, 2, "Final exam 10:00 AM", "Final exam"),
]
table = [["Week", "Date", "Topic", "Due / Assessment"]]
for w, wd, topic, due in rows:
    d = day(SPRING, w, wd)
    table.append([w, num(d), topic, due])
write_docx(OUT / "syllabus-MATH2020-Spring2027.docx",
           ["MATH 2020 - Linear Algebra", "Syllabus, Spring 2027"],
           ["Instructor: Prof. Alan Reyes", "Meets: MWF 10:00 AM - 10:50 AM, Math 3",
            "Grading: problem sets 30%, quizzes 10%, midterm 25%, final 35%."],
           table=table)

# C) BIOL 1120 General Biology II — Word paragraphs, "Friday, February 5" style
items = [
    (3, 4, "Lab Report 1 - Cell respiration due"), (5, 2, "Exam 1 (20%)"),
    (6, 4, "Lab Report 2 - Photosynthesis due"), (8, 4, "Lab Report 3 - Enzyme activity due"),
    (10, 2, "Exam 2 (20%)"), (12, 4, "Lab Report 4 - Population ecology due"),
    (14, 4, "Research poster presentation (15%)"), (16, 0, "Final exam 1:00 PM (25%)"),
]
paras = ["Instructor: Dr. Priya Nair", "Meets: MW 1:00 PM - 2:15 PM, Science Hall 120", "",
         "Important dates"]
for w, wd, text in items:
    d = day(SPRING, w, wd)
    paras.append(f"{text} - {d.strftime('%A')}, {d.strftime('%B')} {d.day}")
paras += ["Lecture 2: Photosynthesis - January 20 (no deliverable)", "Fall/Spring break: March 8-12, no classes"]
write_docx(OUT / "syllabus-BIOL1120-Spring2027.docx", ["BIOL 1120 General Biology II", "Syllabus - Spring 2027"], paras)

# D) PSYC 1310 — plain text, ISO dates
items = [
    (2, 4, "Reading response 1 (3%)"), (4, 4, "Reading response 2 (3%)"), (6, 1, "Quiz 1 (5%)"),
    (7, 4, "Paper outline due (5%)"), (9, 3, "Midterm test (20%)"), (11, 4, "Reading response 3 (3%)"),
    (13, 4, "Research paper due (20%)"), (15, 1, "Quiz 2 (5%)"), (16, 3, "Final exam (25%)"),
]
t = ["PSYC 1310: Introduction to Psychology", "Spring 2027", "Instructor: Dr. Lena Park",
     "Class meets TR 1:00 PM - 2:15 PM in Johnson 201", "", "Assignments and exams"]
for w, wd, text in items:
    t.append(f"{day(SPRING, w, wd).isoformat()}  {text}")
(OUT / "syllabus-PSYC1310-Spring2027.txt").write_text("\n".join(t) + "\n", encoding="utf-8")

# E) CSCI 4250 Software Engineering I, Fall 2026 — mixes past and upcoming dates
rows = [
    (2, 4, "Team formation and project proposal due (5%)"), (5, 4, "Requirements document due (10%)"),
    (8, 4, "Design document and UML diagrams due (10%)"), (10, 1, "Midterm exam (15%)"),
    (12, 3, "Sprint 1 demo and presentation (10%)"), (14, 3, "Sprint 2 demo and presentation (15%)"),
    (15, 1, "Sprint retrospective report due (5%)"), (16, 2, "Final exam (20%)"),
]
paras = ["Instructor: Dr. Example", "Meets: TR 9:30 AM - 10:45 AM in Gilbert 109", "",
         "Schedule of deliverables"]
for w, wd, text in rows:
    d = day(FALL, w, wd)
    paras.append(f"{long(d)} - {text}")
paras += ["Thanksgiving break: November 25-27, no class"]
write_docx(OUT / "syllabus-CSCI4250-Fall2026.docx", ["CSCI 4250: Software Engineering I", "Syllabus - Fall 2026"], paras)

print("wrote", len(list(OUT.glob("*"))) - 1, "files to", OUT)
