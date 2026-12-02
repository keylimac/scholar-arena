// Smoke tests for schedule upload parsing (ScheduleImporter) and the dashboard
// view model (DashboardBuilder). No MongoDB, no web host. Exits non-zero on failure.
//   dotnet run --project tests/ScheduleDashboardSmoke
using ScholarArena.Models;
using ScholarArena.Services;

int passed = 0, failed = 0;
void Check(string name, bool ok, string? detail = null)
{
    if (ok) { passed++; Console.WriteLine("  PASS  " + name); }
    else { failed++; Console.WriteLine("  FAIL  " + name + (detail is null ? "" : "  → " + detail)); }
}
string Days(IEnumerable<string> d) => string.Join(",", d);

Console.WriteLine("ScheduleImporter — CSV");
{
    var csv = "Course Code,Course Name,Days,Start Time,End Time,Instructor,Room\n" +
              "CSCI 4250,Software Engineering I,TTh,9:30 AM,10:45 AM,Dr. Rivera,Gilbert 109\n" +
              "BIOL 1110,\"General Biology, Lecture\",MWF,13:00,13:50,Dr. Hollis,Science Hall 120\n" +
              "\n" +
              "MATH 2010,Calculus II,Mon/Wed,2:00 PM,3:15 PM,,\n";
    var r = ScheduleImporter.Parse("fall.csv", csv);
    Check("parses 3 rows with no errors", r.Rows.Count == 3 && r.Errors.Count == 0, $"rows={r.Rows.Count} errors={string.Join(" | ", r.Errors)}");
    var se = r.Rows[0];
    Check("code/name/instructor/location mapped from header aliases",
        se.Code == "CSCI 4250" && se.Name == "Software Engineering I" && se.Instructor == "Dr. Rivera" && se.Location == "Gilbert 109");
    Check("TTh → Tue,Thu", Days(se.Days) == "Tue,Thu", Days(se.Days));
    Check("12-hour times → HH:mm", se.Start == "09:30" && se.End == "10:45", $"{se.Start}-{se.End}");
    Check("quoted field with comma", r.Rows[1].Name == "General Biology, Lecture", r.Rows[1].Name);
    Check("MWF → Mon,Wed,Fri", Days(r.Rows[1].Days) == "Mon,Wed,Fri");
    Check("PM times", r.Rows[2].Start == "14:00" && r.Rows[2].End == "15:15", $"{r.Rows[2].Start}-{r.Rows[2].End}");
    Check("Mon/Wed", Days(r.Rows[2].Days) == "Mon,Wed");
}
{
    var csv = "Name,Code,Time,Days\nChemistry,CHEM 1110,9:00-10:15 AM,TR\nHistory,HIST 2010,11:00 - 12:15 PM,TR\nArt,,1:00-2:15 PM,F\n";
    var r = ScheduleImporter.Parse("s.csv", csv);
    Check("single Time range column", r.Rows.Count == 3 && r.Rows[0].Start == "09:00" && r.Rows[0].End == "10:15",
        $"{r.Rows.FirstOrDefault()?.Start}-{r.Rows.FirstOrDefault()?.End} {string.Join(" | ", r.Errors)}");
    Check("11:00 - 12:15 PM keeps 11:00 as morning", r.Rows[1].Start == "11:00" && r.Rows[1].End == "12:15", $"{r.Rows[1].Start}-{r.Rows[1].End}");
    Check("1:00-2:15 PM borrows PM for the start", r.Rows[2].Start == "13:00" && r.Rows[2].End == "14:15", $"{r.Rows[2].Start}-{r.Rows[2].End}");
    Check("TR → Tue,Thu", Days(r.Rows[0].Days) == "Tue,Thu");
}
{
    var csv = "Name,Days,Start,End\nGood,MW,09:00,10:00\nBad days,XYZ,09:00,10:00\nBackwards,MW,11:00,10:00\n,MW,09:00,10:00\nOnly start,F,09:00,\n";
    var r = ScheduleImporter.Parse("s.csv", csv);
    Check("only the valid row is kept", r.Rows.Count == 1 && r.Rows[0].Name == "Good");
    Check("one error per bad row, with line numbers", r.Errors.Count == 4 &&
        r.Errors.Any(e => e.StartsWith("Line 3:") && e.Contains("days")) &&
        r.Errors.Any(e => e.StartsWith("Line 4:") && e.Contains("end time")) &&
        r.Errors.Any(e => e.StartsWith("Line 5:") && e.Contains("name")) &&
        r.Errors.Any(e => e.StartsWith("Line 6:") && e.Contains("start and an end")), string.Join(" | ", r.Errors));
}
{
    var csv = "Name,Code,Days,Start,End\nPhysics,PHYS 2110,MW,10:00,11:00\nPhysics,PHYS 2110,F,10:00,11:00\n";
    var r = ScheduleImporter.Parse("s.csv", csv);
    Check("same course on separate rows merges into one class", r.Rows.Count == 1 && Days(r.Rows[0].Days) == "Mon,Wed,Fri", $"rows={r.Rows.Count}");
}
{
    Check("rejects unsupported extension", ScheduleImporter.Parse("schedule.pdf", "x").Errors.Single().Contains("Unsupported"));
    Check("rejects empty file", ScheduleImporter.Parse("a.csv", "  ").Errors.Single().Contains("empty"));
    Check("rejects oversized file", ScheduleImporter.Parse("a.csv", new string('a', ScheduleImporter.MaxFileChars + 1)).Errors.Single().Contains("too large"));
    Check("rejects binary content", ScheduleImporter.Parse("a.csv", "Name\n\0\0").Errors.Single().Contains("text"));
    Check("rejects CSV without a usable header", ScheduleImporter.Parse("a.csv", "foo,bar\n1,2\n").Errors.Single().Contains("header"));
    var many = "Name,Days,Start,End\n" + string.Join("\n", Enumerable.Range(1, 60).Select(i => $"Course {i},M,09:00,10:00"));
    var rm = ScheduleImporter.Parse("a.csv", many);
    Check("caps at MaxRows", rm.Rows.Count == ScheduleImporter.MaxRows && rm.Errors.Any(e => e.Contains("first")));
}

Console.WriteLine("ScheduleImporter — day/time helpers");
foreach (var (text, want) in new[] { ("MWF", "Mon,Wed,Fri"), ("TTh", "Tue,Thu"), ("Tu/Th", "Tue,Thu"), ("Mon, Wed", "Mon,Wed"),
             ("Monday Wednesday Friday", "Mon,Wed,Fri"), ("M W F", "Mon,Wed,Fri"), ("Sa", "Sat"), ("MTWRF", "Mon,Tue,Wed,Thu,Fri"), ("Mo,We", "Mon,Wed") })
{
    Check($"days \"{text}\"", ScheduleImporter.TryParseDays(text, out var d) && Days(d) == want, Days(d));
}
Check("days TBA = valid, no meetings", ScheduleImporter.TryParseDays("TBA", out var tba) && tba.Count == 0);
Check("days garbage rejected", !ScheduleImporter.TryParseDays("Xq", out _));
foreach (var (text, want) in new[] { ("9:00", "09:00"), ("9am", "09:00"), ("12:00 PM", "12:00"), ("12:30 a.m.", "00:30"), ("1330", "13:30"), ("11:59pm", "23:59") })
{
    Check($"time \"{text}\"", ScheduleImporter.TryParseTime(text, out var t) && t == want, t);
}
Check("time 25:00 rejected", !ScheduleImporter.TryParseTime("25:00", out _));
Check("time 13pm rejected", !ScheduleImporter.TryParseTime("13pm", out _));

Console.WriteLine("ScheduleImporter — ICS");
{
    var ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" +
              "BEGIN:VEVENT\r\nSUMMARY:CSCI 4250 - Software Engineering I\r\nDTSTART;TZID=America/New_York:20260825T093000\r\n" +
              "DTEND;TZID=America/New_York:20260825T104500\r\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261205T000000Z\r\n" +
              "LOCATION:Gilbert 109\r\nDESCRIPTION:Instructor: Dr. Rivera\\nSection 002\r\nEND:VEVENT\r\n" +
              "BEGIN:VEVENT\r\nSUMMARY:Calculus II\r\nDTSTART:20260824T140000\r\nDTEND:20260824T151500\r\nLOCATION:Math 3\r\nEND:VEVENT\r\n" +
              "BEGIN:VEVENT\r\nSUMMARY:Calculus II\r\nDTSTART:20260826T140000\r\nDTEND:20260826T151500\r\nLOCATION:Math 3\r\nEND:VEVENT\r\n" +
              "BEGIN:VEVENT\r\nSUMMARY:Long title that is folded\r\n  across two lines\r\nDTSTART:20260828T080000\r\nDTEND:20260828T070000\r\nEND:VEVENT\r\n" +
              "END:VCALENDAR\r\n";
    var r = ScheduleImporter.Parse("Schedule.ICS", ics);
    Check("2 classes (one invalid event reported)", r.Rows.Count == 2 && r.Errors.Count == 1, $"rows={r.Rows.Count} errors={string.Join(" | ", r.Errors)}");
    var se = r.Rows[0];
    Check("SUMMARY split into code + name", se.Code == "CSCI 4250" && se.Name == "Software Engineering I", $"{se.Code}|{se.Name}");
    Check("BYDAY → Tue,Thu and times from DTSTART/DTEND", Days(se.Days) == "Tue,Thu" && se.Start == "09:30" && se.End == "10:45");
    Check("instructor from DESCRIPTION, location from LOCATION", se.Instructor == "Dr. Rivera" && se.Location == "Gilbert 109", se.Instructor);
    Check("separate single events merged (Mon 24 Aug + Wed 26 Aug)", Days(r.Rows[1].Days) == "Mon,Wed" && r.Rows[1].Name == "Calculus II", Days(r.Rows[1].Days));
    Check("bad event reported with folded name", r.Errors[0].Contains("end time"), r.Errors.FirstOrDefault());
    Check("ics without VCALENDAR rejected", ScheduleImporter.Parse("a.ics", "BEGIN:VEVENT\nEND:VEVENT").Errors.Single().Contains("VCALENDAR"));
}

Console.WriteLine("ScheduleImporter — duplicates + confirm");
{
    var existing = new List<ClassItem>
    {
        new() { Name = "Software Engineering I", Code = "csci 4250", Color = "#2F7DC4", Days = new() { "Tue", "Thu" }, Start = "09:30" },
        new() { Name = "Art", Code = "", Color = "#2FA36B", Days = new() { "Fri" }, Start = "13:00" },
    };
    var rows = new List<ScheduleRow>
    {
        new() { Name = "Software Eng", Code = "CSCI 4250", Days = new() { "Mon" }, Start = "08:00", End = "09:00" }, // same code
        new() { Name = "art", Days = new() { "Fri" }, Start = "13:00", End = "14:15" },                         // same name+pattern
        new() { Name = "Art", Days = new() { "Mon" }, Start = "13:00", End = "14:15" },                         // different pattern
        new() { Name = "Physics", Code = "PHYS 2110", Days = new() { "Mon", "Wed", "Bogus" }, Start = "10:00", End = "11:00" },
        new() { Name = "Physics again", Code = "phys 2110", Days = new() { "Fri" }, Start = "10:00", End = "11:00" }, // dup within import
        new() { Name = "  ", Days = new() { "Mon" }, Start = "10:00", End = "11:00" },
        new() { Name = "Bad time", Days = new() { "Mon" }, Start = "9am", End = "11:00" },
        new() { Name = "Backwards", Days = new() { "Mon" }, Start = "12:00", End = "11:00" },
        new() { Name = "No times", Days = new(), Workload = 9 },
    };
    ScheduleImporter.MarkDuplicates(rows, existing);
    Check("preview flags duplicates", rows[0].Duplicate && rows[1].Duplicate && !rows[2].Duplicate && !rows[3].Duplicate);

    var (create, skipped) = ScheduleImporter.PlanImport(rows, existing);
    Check("creates the 3 valid new classes", create.Select(c => c.Name).SequenceEqual(new[] { "Art", "Physics", "No times" }),
        string.Join(",", create.Select(c => c.Name)));
    Check("skips 6 with reasons", skipped.Count == 6 &&
        skipped.Count(s => s.Reason.Contains("Already")) == 3 && skipped.Any(s => s.Reason.Contains("name")) &&
        skipped.Any(s => s.Reason.Contains("HH:mm")) && skipped.Any(s => s.Reason.Contains("after")),
        string.Join(" | ", skipped.Select(s => s.Name + ": " + s.Reason)));
    Check("unknown day labels dropped", Days(create[1].Days!) == "Mon,Wed");
    Check("workload clamped to 1–5", create[2].Workload == 5);
    Check("new classes get colors not already used", create.All(c => c.Color != "#2F7DC4" && c.Color != "#2FA36B") &&
        create.Select(c => c.Color).Distinct().Count() == create.Count, string.Join(",", create.Select(c => c.Color)));
    Check("null input is safe", ScheduleImporter.PlanImport(null, existing).ToCreate.Count == 0);
}

Console.WriteLine("ScheduleImporter — docs/samples");
{
    // Walk up from the build output to find the repo's docs/samples folder.
    var dir = new DirectoryInfo(AppContext.BaseDirectory);
    while (dir != null && !Directory.Exists(Path.Combine(dir.FullName, "docs", "samples"))) dir = dir.Parent;
    Check("found docs/samples", dir != null);
    if (dir != null)
    {
        var samples = Path.Combine(dir.FullName, "docs", "samples");
        var csv = ScheduleImporter.Parse("sample-schedule.csv", File.ReadAllText(Path.Combine(samples, "sample-schedule.csv")));
        Check("sample CSV → 4 classes, no errors", csv.Rows.Count == 4 && csv.Errors.Count == 0, string.Join(" | ", csv.Errors));
        var ics = ScheduleImporter.Parse("sample-schedule.ics", File.ReadAllText(Path.Combine(samples, "sample-schedule.ics")));
        Check("sample ICS → 2 classes, no errors", ics.Rows.Count == 2 && ics.Errors.Count == 0 &&
            Days(ics.Rows[1].Days) == "Mon,Wed,Fri" && ics.Rows[1].Code == "BIOL 1110", string.Join(" | ", ics.Errors));
    }
}

Console.WriteLine("DashboardBuilder");
{
    // Wednesday 2026-11-25 10:30 local.
    var now = new DateTime(2026, 11, 25, 10, 30, 0);
    var classes = new List<ClassItem>
    {
        new() { Id = "c1", Name = "Biology", Code = "BIOL 1110", Color = "#2FA36B", Days = new() { "Mon", "Wed", "Fri" }, Start = "09:00", End = "09:50" },
        new() { Id = "c2", Name = "Calculus", Color = "#7B5BC6", Days = new() { "Wed" }, Start = "10:00", End = "11:15", Location = "Math 3" },
        new() { Id = "c3", Name = "History", Color = "#E7A700", Days = new() { "Wed", "Thu" }, Start = "14:00", End = "15:15" },
        new() { Id = "c4", Name = "Old class", Archived = true, Days = new() { "Wed" }, Start = "16:00", End = "17:00" },
        new() { Id = "c5", Name = "Online seminar", Days = new() },
    };
    var assignments = new List<Assignment>
    {
        new() { Id = "a1", Title = "Lab report", Class = "biology", Due = "2026-11-24", Importance = 3 },                 // overdue
        new() { Id = "a2", Title = "Problem set", Class = "Calculus", Due = "2026-11-25", DueTime = "09:00" },             // overdue (time passed)
        new() { Id = "a3", Title = "Essay", Class = "History", Due = "2026-11-25", DueTime = "23:59",
                Subtasks = new() { new() { Text = "outline", Done = true }, new() { Text = "draft" } } },               // due today
        new() { Id = "a4", Title = "Quiz prep", Class = "Unknown", Due = "2026-12-01" },                                    // in range (last day)
        new() { Id = "a5", Title = "Final", Class = "History", Due = "2026-12-02" },                                        // out of range
        new() { Id = "a6", Title = "Done thing", Class = "History", Due = "2026-11-26", Status = "completed" },
        new() { Id = "a7", Title = "No due date", Class = "History" },
    };
    var events = new List<CalEvent>
    {
        new() { Id = "e1", Title = "Study: Essay", Type = "study", Source = "planner", Class = "History", Date = "2026-11-25", Start = "18:00", End = "18:45", AssignmentId = "a3" },
        new() { Id = "e2", Title = "Study: old", Type = "study", Source = "planner", Date = "2026-11-25", Start = "08:00", End = "08:45" },    // finished
        new() { Id = "e3", Title = "Weekly review", Type = "study", Date = "2026-11-20", Start = "19:00", End = "20:00", Repeat = "weekly" },  // Fridays
        new() { Id = "e4", Title = "Dentist", Type = "personal", Date = "2026-11-26", Start = "12:00", End = "13:00" },                         // not study
        new() { Id = "e5", Title = "Study far away", Type = "study", Date = "2026-12-10", Start = "10:00", End = "11:00" },
    };

    var vm = DashboardBuilder.Build(now, 7, classes, assignments, events);
    Check("today + range", vm.Today == "2026-11-25" && vm.Days == 7);

    var todays = vm.Classes.Where(c => c.Date == "2026-11-25").ToList();
    Check("today's finished class dropped, in-progress + later kept", todays.Select(c => c.Name).SequenceEqual(new[] { "Calculus", "History" }),
        string.Join(",", todays.Select(c => c.Name)));
    Check("in-progress flag", todays[0].InProgress && !todays[1].InProgress);
    Check("archived + day-less classes excluded", vm.Classes.All(c => c.Name != "Old class" && c.Name != "Online seminar"));
    // Wed: Calc, Hist | Thu: Hist | Fri: Bio | Mon: Bio | Tue: – → 5 meetings through Tue 12/1
    Check("meetings over 7 days", vm.Classes.Count == 5 && vm.Classes.Last().Date == "2026-11-30", $"count={vm.Classes.Count}");
    Check("meetings sorted by date then time", vm.Classes.Select(c => c.Date + c.Start).SequenceEqual(vm.Classes.Select(c => c.Date + c.Start).OrderBy(x => x, StringComparer.Ordinal)));

    Check("assignments: overdue + due in range, unfinished only", vm.Assignments.Select(a => a.Id).SequenceEqual(new[] { "a1", "a2", "a3", "a4" }),
        string.Join(",", vm.Assignments.Select(a => a.Id)));
    Check("overdue by date and by time", vm.Assignments[0].Overdue && vm.Assignments[1].Overdue && !vm.Assignments[2].Overdue);
    Check("days until due", vm.Assignments[0].DaysUntilDue == -1 && vm.Assignments[3].DaysUntilDue == 6);
    Check("class color matched case-insensitively", vm.Assignments[0].Color == "#2FA36B" && vm.Assignments[3].Color == "");
    Check("subtask progress", vm.Assignments[2].SubtasksDone == 1 && vm.Assignments[2].SubtasksTotal == 2);

    Check("study sessions: future today + weekly repeat; finished/non-study/out-of-range excluded",
        vm.StudySessions.Select(s => s.Id + "@" + s.Date).SequenceEqual(new[] { "e1@2026-11-25", "e3@2026-11-27" }),
        string.Join(",", vm.StudySessions.Select(s => s.Id + "@" + s.Date)));
    Check("study minutes", vm.StudySessions[0].Minutes == 45 && vm.StudySessions[1].Minutes == 60);

    var s = vm.Summary;
    Check("summary counts", s.ClassesToday == 2 && s.AssignmentsDueToday == 1 && s.AssignmentsDueThisRange == 2 &&
        s.OverdueAssignments == 2 && s.StudySessionsPlanned == 2 && s.StudyMinutesPlanned == 105,
        $"{s.ClassesToday}/{s.AssignmentsDueToday}/{s.AssignmentsDueThisRange}/{s.OverdueAssignments}/{s.StudySessionsPlanned}/{s.StudyMinutesPlanned}");

    Check("timeline: overdue first, then chronological", vm.Timeline.Take(4).Select(i => i.Kind + ":" + i.Id).SequenceEqual(
        new[] { "assignment:a1", "assignment:a2", "class:c2", "class:c3" }), string.Join(",", vm.Timeline.Take(4).Select(i => i.Kind + ":" + i.Id)));
    Check("timeline contains every item when under the cap", vm.Timeline.Count == vm.Classes.Count + vm.Assignments.Count + vm.StudySessions.Count);

    var one = DashboardBuilder.Build(now, 1, classes, assignments, events);
    Check("days=1 → only today", one.Classes.All(c => c.Date == "2026-11-25") && one.Assignments.All(a => a.Due.CompareTo("2026-11-25") <= 0));
    var clamp = DashboardBuilder.Build(now, 999, classes, assignments, events);
    Check("days clamped to MaxDays", clamp.Days == DashboardBuilder.MaxDays);
    var empty = DashboardBuilder.Build(now, 7, new List<ClassItem>(), new List<Assignment>(), new List<CalEvent>());
    Check("empty stores → empty view model", empty.Classes.Count == 0 && empty.Assignments.Count == 0 && empty.Timeline.Count == 0 && empty.Summary.StudyMinutesPlanned == 0);
    var many = Enumerable.Range(0, 30).Select(i => new Assignment { Id = "m" + i, Title = "T" + i, Due = "2026-11-26" }).ToList();
    Check("timeline capped", DashboardBuilder.Build(now, 7, classes, many, events).Timeline.Count == DashboardBuilder.TimelineLimit);
}

Console.WriteLine($"\n{passed} passed, {failed} failed");
return failed == 0 ? 0 : 1;
