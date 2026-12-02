# Live demo data

Everything here is invented (people, courses, dates) and safe to show. Regenerate the files with
`python docs/demo-data/make_demo_files.py` (needs `pip install python-docx`).

## Before the demo

1. Start MongoDB, then create the demo student (level 50, 6,000 coins, empty calendar):

   ```powershell
   $env:ALLOW_DEMO_SEED = "1"
   dotnet run -- --seed-demo
   ```

   It prints the login. The email and the throwaway password live in `Services/DemoSeeder.cs`
   (set `DEMO_PASSWORD` to use your own). Running it again resets the demo student's coins, XP and
   history, so you can repeat the demo. It refuses to run without `ALLOW_DEMO_SEED=1`, and it only
   ever touches the demo account. **Never point it at a production database.**
2. `dotnet run`, open the app, sign in as the demo student, go to **My Classes**.

## What to drop where

| File | Drop on | What the audience sees |
|---|---|---|
| `class-schedule.txt` | Class schedule | A plain registrar printout becomes 5 classes with days, times, rooms and instructors |
| `class-schedule.docx` | Class schedule | The same 5 classes read from a Word table |
| `class-schedule.csv`, `class-schedule.ics` | Class schedule | The same 5 classes from a spreadsheet export and a calendar export |
| `syllabus-CSCI4310-Spring2027.txt` | Syllabus | 11 items: homework, quizzes, a midterm, a project and a final. The course is offered as a new class |
| `syllabus-MATH2020-Spring2027.docx` | Syllabus | 9 items read out of a Word **table** |
| `syllabus-BIOL1120-Spring2027.docx` | Syllabus | 8 items with dates like "Friday, February 5" |
| `syllabus-PSYC1310-Spring2027.txt` | Syllabus | 9 items with ISO dates (2027-02-05) |
| `syllabus-CSCI4250-Fall2026.docx` | Syllabus | Mixed past and upcoming dates: **past items start unticked** |

Suggested 3-minute run: drop `class-schedule.txt` (show the preview, import) → drop
`syllabus-CSCI4310-Spring2027.txt` (point out the tick boxes, fix a title, add) → open **Calendar**
and go to January 2027 → open **Character Shop** and buy a companion with the demo coins.

Lines that are not graded work (lectures, holidays, office hours, "no class") are ignored on purpose.
Every file is also covered by an automated test, so the demo can't silently break:
`dotnet test tests/ScholarArena.Tests`.

## Limits worth knowing

- PDFs are not read yet. The drop box says so and asks for `.docx` or `.txt`.
- Dates without a year use the term in the syllabus header ("Spring 2027"); fall dates in
  January to May belong to the next year.
