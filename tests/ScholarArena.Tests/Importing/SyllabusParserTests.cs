using ScholarArena.Tests.TestSupport;

namespace ScholarArena.Tests.Importing;

/// <summary>Syllabus parsing: dates, kinds, titles, weights, years, header info, and the demo files.</summary>
public class SyllabusParserTests
{
    private static readonly DateTime Today = new(2026, 12, 2);

    private static SyllabusParseResult Parse(string text, DateTime? today = null) => SyllabusParser.Parse(text, today ?? Today);

    [Fact]
    public void Reads_course_header_instructor_term_and_meeting()
    {
        var r = Parse("""
            CSCI 4310 - Database Systems
            Course Syllabus, Spring 2027
            Instructor: Dr. Maria Santos (msantos@example.edu)
            Meets: TR 9:30 AM - 10:45 AM in Gilbert 109
            Homework 1 due Jan 21
            """);
        Assert.Equal("CSCI 4310", r.Code);
        Assert.Equal("Database Systems", r.Name);
        Assert.Equal("Spring 2027", r.Term);
        Assert.Equal("Dr. Maria Santos", r.Instructor);
        Assert.NotNull(r.ClassRow);
        Assert.Equal(new[] { "Tue", "Thu" }, r.ClassRow!.Days);
        Assert.Equal("09:30", r.ClassRow.Start);
        Assert.Equal("10:45", r.ClassRow.End);
        Assert.Equal("Gilbert 109", r.ClassRow.Location);
    }

    [Theory]
    [InlineData("Homework 3 due Feb 4", "2027-02-04")]
    [InlineData("Homework 3 due February 4, 2027", "2027-02-04")]
    [InlineData("Homework 3 due Feb 4th", "2027-02-04")]
    [InlineData("Homework 3 due 2/4", "2027-02-04")]
    [InlineData("Homework 3 due 2/4/27", "2027-02-04")]
    [InlineData("Homework 3 due 2/4/2027", "2027-02-04")]
    [InlineData("2027-02-04 Homework 3", "2027-02-04")]
    [InlineData("Week 5 | Thu, Feb 4 | Homework 3 due", "2027-02-04")]
    public void Understands_the_common_date_styles(string line, string expected)
    {
        var r = Parse("Spring 2027\n" + line);
        var item = Assert.Single(r.Items);
        Assert.Equal(expected, item.Date);
        Assert.Equal("assignment", item.Kind);
    }

    [Fact]
    public void Fall_dates_in_January_to_May_belong_to_the_next_year()
    {
        var r = Parse("Fall 2026\nHomework 1 due Sep 10\nTake-home final exam due Jan 12\n");
        Assert.Contains(r.Items, i => i.Date == "2026-09-10");
        Assert.Contains(r.Items, i => i.Date == "2027-01-12");
    }

    [Fact]
    public void Without_a_term_the_current_year_is_used_and_old_dates_roll_forward()
    {
        var r = Parse("Quiz 1 on Dec 10\nQuiz 2 on Mar 4\n", new DateTime(2026, 12, 2));
        Assert.Equal("2026-12-10", r.Items.First(i => i.Title.Contains("1")).Date);
        Assert.Equal("2027-03-04", r.Items.First(i => i.Title.Contains("2")).Date);
    }

    [Theory]
    [InlineData("Homework 2 due Feb 4", "assignment")]
    [InlineData("Lab 3 report Feb 4", "project")]          // "report" makes it a bigger piece of work
    [InlineData("Quiz 1 Feb 4", "quiz")]
    [InlineData("Midterm exam Feb 4", "exam")]
    [InlineData("Final exam Feb 4", "exam")]
    [InlineData("Final project due Feb 4", "project")]     // project beats final
    [InlineData("Research paper due Feb 4", "project")]
    [InlineData("Problem Set 4 due Feb 4", "assignment")]
    [InlineData("Reading response 2 Feb 4", "assignment")]
    public void Classifies_the_kind_of_work(string line, string kind)
    {
        var item = Assert.Single(Parse("Spring 2027\n" + line).Items);
        Assert.Equal(kind, item.Kind);
    }

    [Theory]
    [InlineData("No class Feb 4 (holiday)")]
    [InlineData("Spring break March 8-12")]
    [InlineData("Office hours moved to Feb 4")]
    [InlineData("Last day to withdraw Feb 4")]
    [InlineData("Feb 4 - Lecture: Joins")]
    [InlineData("Homework due soon")]                       // keyword but no date
    public void Ignores_lines_that_are_not_graded_work(string line)
    {
        var r = Parse("Spring 2027\n" + line);
        Assert.Empty(r.Items);
        Assert.NotEmpty(r.Errors);
    }

    [Fact]
    public void Cleans_the_title_and_reads_time_and_weight()
    {
        var item = Assert.Single(Parse("Spring 2027\nWeek 5 | Thu, Feb 4 | Homework 3 - joins and subqueries due 11:59 PM (5%)").Items);
        Assert.Equal("Homework 3 - joins and subqueries", item.Title);
        Assert.Equal("23:59", item.Time);
        Assert.Equal(5, item.Weight);
        Assert.Equal(1, item.Importance);   // small homework weight
    }

    [Fact]
    public void Importance_follows_the_kind_and_the_weight()
    {
        var r = Parse("Spring 2027\nMidterm exam Feb 4 (25%)\nQuiz 1 Feb 5 (5%)\nHomework 1 Feb 6 (20%)\nHomework 2 Feb 7\n");
        Assert.Equal(3, r.Items.Single(i => i.Title.StartsWith("Midterm")).Importance);
        Assert.Equal(2, r.Items.Single(i => i.Title.StartsWith("Quiz")).Importance);
        Assert.Equal(3, r.Items.Single(i => i.Title == "Homework 1").Importance);
        Assert.Equal(2, r.Items.Single(i => i.Title == "Homework 2").Importance);
    }

    [Fact]
    public void Items_are_sorted_by_date_and_duplicates_are_dropped()
    {
        var r = Parse("Spring 2027\nHomework 2 due Mar 1\nHomework 1 due Feb 1\nHomework 1 due Feb 1\n");
        Assert.Equal(new[] { "2027-02-01", "2027-03-01" }, r.Items.Select(i => i.Date));
    }

    [Fact]
    public void Marks_past_dates()
    {
        var r = Parse("Fall 2026\nHomework 1 due Sep 10\nHomework 2 due Dec 10\n");
        Assert.True(r.Items.Single(i => i.Date == "2026-09-10").Past);
        Assert.False(r.Items.Single(i => i.Date == "2026-12-10").Past);
    }

    [Fact]
    public void Impossible_dates_are_not_items()
    {
        Assert.Empty(Parse("Spring 2027\nHomework 1 due Feb 30\nHomework 2 due 13/40\n").Items);
    }

    [Fact]
    public void Empty_or_oversized_input_gives_a_clear_error()
    {
        Assert.Contains("empty", Parse("   ").Errors[0], StringComparison.OrdinalIgnoreCase);
        Assert.Contains("too large", SyllabusParser.Parse(new string('a', SyllabusParser.MaxChars + 1), Today).Errors[0]);
    }

    // ───────────────────────────── confirm step ─────────────────────────────

    [Fact]
    public void PlanImport_makes_assignments_for_work_and_exam_events_for_tests()
    {
        var items = new List<SyllabusItem>
        {
            new() { Title = "Homework 1", Kind = "assignment", Date = "2027-02-04", Time = "23:59", Importance = 2, EstimatedMinutes = 90 },
            new() { Title = "Final project", Kind = "project", Date = "2027-04-20", Importance = 3, EstimatedMinutes = 240 },
            new() { Title = "Quiz 1", Kind = "quiz", Date = "2027-02-09" },
            new() { Title = "Midterm exam", Kind = "exam", Date = "2027-02-23", Time = "18:00" },
        };
        var (asg, ev, skipped) = SyllabusParser.PlanImport(items, "Database Systems", new List<Assignment>(), new List<CalEvent>());
        Assert.Empty(skipped);
        Assert.Equal(2, asg.Count);
        Assert.All(asg, a => Assert.Equal("Database Systems", a.Class));
        Assert.Equal("23:59", asg[0].DueTime);
        Assert.Equal(3, asg[1].Importance);
        Assert.Equal(2, ev.Count);
        Assert.All(ev, e => Assert.Equal("exam", e.Type));
        Assert.Equal("18:00", ev[1].Start);
        Assert.Equal("19:00", ev[1].End);     // exams default to one hour on the calendar
        Assert.Null(ev[0].Start);             // no time known → all-day entry
    }

    [Fact]
    public void PlanImport_rejects_bad_rows_and_skips_what_already_exists()
    {
        var items = new List<SyllabusItem>
        {
            new() { Title = "", Kind = "assignment", Date = "2027-02-04" },
            new() { Title = "Bad kind", Kind = "party", Date = "2027-02-04" },
            new() { Title = "Bad date", Kind = "assignment", Date = "02/04/2027" },
            new() { Title = "Bad time", Kind = "assignment", Date = "2027-02-04", Time = "9pm" },
            new() { Title = "Homework 1", Kind = "assignment", Date = "2027-02-04" },
            new() { Title = "Midterm exam", Kind = "exam", Date = "2027-02-23" },
            new() { Title = "Fresh", Kind = "assignment", Date = "2027-03-01", Importance = 99, EstimatedMinutes = -5 },
        };
        var have = new List<Assignment> { new() { Title = "homework 1", Due = "2027-02-04" } };
        var haveEv = new List<CalEvent> { new() { Title = "Midterm exam", Date = "2027-02-23" } };
        var (asg, ev, skipped) = SyllabusParser.PlanImport(items, "X", have, haveEv);
        Assert.Equal(6, skipped.Count);
        var fresh = Assert.Single(asg);
        Assert.Equal("Fresh", fresh.Title);
        Assert.Equal(3, fresh.Importance);          // clamped
        Assert.Equal(60, fresh.EstimatedMinutes);   // bad estimate → default
        Assert.Empty(ev);
    }

    [Fact]
    public void PlanImport_does_not_create_the_same_item_twice_in_one_import()
    {
        var items = new List<SyllabusItem>
        {
            new() { Title = "Homework 1", Kind = "assignment", Date = "2027-02-04" },
            new() { Title = "Homework 1", Kind = "assignment", Date = "2027-02-04" },
        };
        var (asg, _, skipped) = SyllabusParser.PlanImport(items, "X", new List<Assignment>(), new List<CalEvent>());
        Assert.Single(asg);
        Assert.Single(skipped);
    }

    [Fact]
    public void MarkDuplicates_flags_items_already_on_the_calendar()
    {
        var items = new List<SyllabusItem>
        {
            new() { Title = "Homework 1", Kind = "assignment", Date = "2027-02-04" },
            new() { Title = "Homework 2", Kind = "assignment", Date = "2027-02-11" },
        };
        SyllabusParser.MarkDuplicates(items, new[] { new Assignment { Title = "HOMEWORK 1", Due = "2027-02-04" } }, new List<CalEvent>());
        Assert.True(items[0].Duplicate);
        Assert.False(items[1].Duplicate);
    }

    // ───────────────────────────── the live-demo files ─────────────────────────────

    private static string Demo(string name) => RepoPaths.At("docs", "demo-data", name);

    private static string TextOf(string file)
    {
        var path = Demo(file);
        if (file.EndsWith(".docx"))
        {
            Assert.True(DocumentText.TryExtract(file, null, Convert.ToBase64String(File.ReadAllBytes(path)), out var t, out var err), err);
            return t;
        }
        return File.ReadAllText(path);
    }

    [Theory]
    [InlineData("syllabus-CSCI4310-Spring2027.txt", "CSCI 4310", 11)]
    [InlineData("syllabus-MATH2020-Spring2027.docx", "MATH 2020", 9)]
    [InlineData("syllabus-BIOL1120-Spring2027.docx", "BIOL 1120", 8)]
    [InlineData("syllabus-PSYC1310-Spring2027.txt", "PSYC 1310", 9)]
    [InlineData("syllabus-CSCI4250-Fall2026.docx", "CSCI 4250", 8)]
    public void Demo_syllabi_parse_into_the_expected_work(string file, string code, int expectedItems)
    {
        var r = Parse(TextOf(file));
        Assert.Empty(r.Errors);
        Assert.Equal(code, r.Code);
        Assert.NotNull(r.ClassRow);
        Assert.Equal(expectedItems, r.Items.Count);
        Assert.All(r.Items, i => Assert.True(DateTime.TryParse(i.Date, out _)));
        Assert.Contains(r.Items, i => i.Kind == "exam");
    }

    [Fact]
    public void Demo_fall_syllabus_has_both_past_and_upcoming_items()
    {
        var r = Parse(TextOf("syllabus-CSCI4250-Fall2026.docx"), new DateTime(2026, 12, 2));
        Assert.Contains(r.Items, i => i.Past);
        Assert.Contains(r.Items, i => !i.Past);
    }
}
