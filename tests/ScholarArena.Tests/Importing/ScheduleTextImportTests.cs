using ScholarArena.Tests.TestSupport;

namespace ScholarArena.Tests.Importing;

/// <summary>Plain-text and Word class schedules, Word reading, and the demo schedule files.</summary>
public class ScheduleTextImportTests
{
    [Fact]
    public void Reads_a_registrar_style_line()
    {
        var r = ScheduleImporter.Parse("schedule.txt",
            "CSCI 4250-001  Software Engineering I   TR 9:30 AM - 10:45 AM   Gilbert 109   Dr. Example");
        var row = Assert.Single(r.Rows);
        Assert.Equal("CSCI 4250-001", row.Code);
        Assert.Equal("Software Engineering I", row.Name);
        Assert.Equal(new[] { "Tue", "Thu" }, row.Days);
        Assert.Equal("09:30", row.Start);
        Assert.Equal("10:45", row.End);
        Assert.Equal("Gilbert 109", row.Location);
        Assert.Equal("Dr. Example", row.Instructor);
    }

    [Theory]
    [InlineData("MATH 2010 Calculus II MW 2:00-3:15 PM Math 3", "Calculus II", "Mon,Wed", "14:00", "15:15")]
    [InlineData("BIOL 1110  General Biology  MWF  1:00 PM - 1:50 PM", "General Biology", "Mon,Wed,Fri", "13:00", "13:50")]
    [InlineData("ENGL 1020 | Composition II | TuTh | 10:00 - 11:15 AM", "Composition II", "Tue,Thu", "10:00", "11:15")]
    [InlineData("HIST 1120 US History Mon/Wed/Fri 11:00-11:50 AM", "US History", "Mon,Wed,Fri", "11:00", "11:50")]
    public void Handles_different_day_and_time_styles(string line, string name, string days, string start, string end)
    {
        var row = Assert.Single(ScheduleImporter.Parse("s.txt", line).Rows);
        Assert.Equal(name, row.Name);
        Assert.Equal(days, string.Join(",", row.Days));
        Assert.Equal(start, row.Start);
        Assert.Equal(end, row.End);
    }

    [Fact]
    public void Ignores_headings_and_lines_without_a_meeting_time()
    {
        var r = ScheduleImporter.Parse("s.txt", """
            Spring 2027 Class Schedule
            Student: Demo Student    Credit hours: 16
            Classes begin Monday, January 11, 2027.
            CSCI 4310  Database Systems  TR 9:30 AM - 10:45 AM  Gilbert 109
            """);
        Assert.Single(r.Rows);
        Assert.Empty(r.Errors);
    }

    [Fact]
    public void A_course_code_is_not_mistaken_for_a_time()
    {
        var r = ScheduleImporter.Parse("s.txt", "CSCI 4250-001 Software Engineering I");
        Assert.Empty(r.Rows);
        Assert.NotEmpty(r.Errors);
    }

    [Fact]
    public void Text_with_no_classes_says_so()
    {
        var r = ScheduleImporter.Parse("s.txt", "Hello world, this is not a schedule.");
        Assert.Empty(r.Rows);
        Assert.Contains("No classes", r.Errors[0]);
    }

    [Fact]
    public void Existing_csv_and_ics_import_still_works()
    {
        var csv = ScheduleImporter.Parse("a.csv", "Course Code,Course Name,Days,Start Time,End Time\nCSCI 4250,Software Engineering I,TTh,9:30 AM,10:45 AM\n");
        Assert.Single(csv.Rows);
        Assert.Equal(new[] { "Tue", "Thu" }, csv.Rows[0].Days);
    }

    [Fact]
    public void Unsupported_types_are_refused_with_the_new_list_of_types()
    {
        var r = ScheduleImporter.Parse("a.exe", "x");
        Assert.Contains(".docx", r.Errors[0]);
    }

    // ───────────────────────────── DocumentText ─────────────────────────────

    [Fact]
    public void Text_files_pass_straight_through()
    {
        Assert.True(DocumentText.TryExtract("a.txt", "hello", null, out var t, out _));
        Assert.Equal("hello", t);
    }

    [Theory]
    [InlineData("a.pdf", "PDF")]
    [InlineData("a.doc", ".docx")]
    [InlineData("a.exe", "Unsupported")]
    public void Unsupported_files_get_a_clear_message(string name, string mention)
    {
        Assert.False(DocumentText.TryExtract(name, "x", "eA==", out _, out var err));
        Assert.Contains(mention, err);
    }

    [Fact]
    public void Bad_docx_data_is_rejected_not_thrown()
    {
        Assert.False(DocumentText.TryExtract("a.docx", null, "!!notbase64!!", out _, out _));
        Assert.False(DocumentText.TryExtract("a.docx", null, Convert.ToBase64String(new byte[] { 1, 2, 3, 4 }), out _, out var err));
        Assert.Contains("Word", err);
        Assert.False(DocumentText.TryExtract("a.docx", null, "", out _, out _));
    }

    [Fact]
    public void Docx_tables_become_pipe_separated_rows()
    {
        var path = RepoPaths.At("docs", "demo-data", "class-schedule.docx");
        Assert.True(DocumentText.TryExtract("class-schedule.docx", null, Convert.ToBase64String(File.ReadAllBytes(path)), out var text, out var err), err);
        Assert.Contains("CSCI 4310-001 | Database Systems | TR | 9:30 AM - 10:45 AM", text);
    }

    // ───────────────────────────── the live-demo schedules ─────────────────────────────

    [Theory]
    [InlineData("class-schedule.txt")]
    [InlineData("class-schedule.docx")]
    [InlineData("class-schedule.csv")]
    [InlineData("class-schedule.ics")]
    public void Every_demo_schedule_gives_the_same_five_classes(string file)
    {
        var path = RepoPaths.At("docs", "demo-data", file);
        string content, name = file;
        if (file.EndsWith(".docx"))
        {
            Assert.True(DocumentText.TryExtract(file, null, Convert.ToBase64String(File.ReadAllBytes(path)), out content, out var err), err);
            name = "schedule.txt";
        }
        else content = File.ReadAllText(path);

        var r = ScheduleImporter.Parse(name, content);
        Assert.Empty(r.Errors);
        Assert.Equal(5, r.Rows.Count);
        var db = r.Rows.Single(x => x.Name == "Database Systems");
        Assert.Equal(new[] { "Tue", "Thu" }, db.Days);
        Assert.Equal("09:30", db.Start);
        Assert.Equal("10:45", db.End);
        Assert.Equal("Gilbert 109", db.Location);
        Assert.Contains("Santos", db.Instructor);
        var math = r.Rows.Single(x => x.Name == "Linear Algebra");
        Assert.Equal(new[] { "Mon", "Wed", "Fri" }, math.Days);
        Assert.Equal("10:00", math.Start);
    }
}
