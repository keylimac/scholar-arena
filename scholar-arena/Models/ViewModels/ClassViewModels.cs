using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;

namespace ScholarArena.Models.ViewModels;

public static class ClassOptions
{
    public static readonly string[] Colors = { "#2F7DC4", "#2FA36B", "#7B5BC6", "#E7A700", "#D5484D", "#2BB3B3", "#E8743B", "#5566C6" };
    public static readonly string[] Days = { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };

    // the color ends up in a style attribute so only allow plain hex
    public static string SafeColor(string? c) =>
        c != null && Regex.IsMatch(c, "^#[0-9A-Fa-f]{6}$") ? c : Colors[0];

    public static string Meets(ClassItem c)
    {
        if (c.Days.Count == 0) return "No meeting times";
        var s = string.Join("/", c.Days);
        var t = Helpers.Ui.FormatTime(c.Start);
        return t == "" ? s : s + " · " + t;
    }
}

public class ClassListViewModel
{
    public List<ClassItem> Active { get; set; } = new();
    public List<ClassItem> Archived { get; set; } = new();
    public List<ClassItem> Today { get; set; } = new();
    // class name -> open assignment count
    public Dictionary<string, int> OpenCounts { get; set; } = new();
}

public class ClassFormViewModel
{
    public string? Id { get; set; }

    [Required(ErrorMessage = "Name is required.")]
    public string Name { get; set; } = "";

    [Display(Name = "Course code")]
    public string? Code { get; set; }

    public string? Instructor { get; set; }

    public string Color { get; set; } = ClassOptions.Colors[0];

    public List<string> Days { get; set; } = new();

    [Display(Name = "Start time")]
    public string? Start { get; set; }

    [Display(Name = "End time")]
    public string? End { get; set; }

    public string? Location { get; set; }

    public bool Archived { get; set; }

    [Range(1, 5)]
    public int Workload { get; set; } = 3;

    // edits keep the notes, resources and grades that are already there
    public ClassDto ToDto(ClassItem? existing) => new(Name, Code, ClassOptions.SafeColor(Color), Instructor, Location,
        Days.Where(d => ClassOptions.Days.Contains(d)).Distinct().OrderBy(d => Array.IndexOf(ClassOptions.Days, d)).ToList(),
        Start, End, existing?.Archived ?? false,
        existing?.Notes, existing?.Resources, existing?.Grades, Workload);

    public static ClassFormViewModel From(ClassItem c) => new()
    {
        Id = c.Id, Name = c.Name, Code = c.Code, Instructor = c.Instructor, Color = c.Color,
        Days = c.Days.ToList(), Start = c.Start, End = c.End, Location = c.Location, Archived = c.Archived, Workload = c.Workload,
    };
}

public class NoteInput
{
    public string? Id { get; set; }
    public string? Title { get; set; }
    public string? Body { get; set; }
}

public class ResourceInput
{
    public string? Title { get; set; }

    [Required(ErrorMessage = "URL is required.")]
    [Display(Name = "URL")]
    public string Url { get; set; } = "";
}

public class GradeInput
{
    [Required(ErrorMessage = "Item name is required.")]
    [Display(Name = "Item name")]
    public string Name { get; set; } = "";

    public string? Category { get; set; }

    [Range(0, double.MaxValue, ErrorMessage = "Score can't be negative.")]
    public double Score { get; set; }

    [Display(Name = "Out of")]
    [Range(0.01, double.MaxValue, ErrorMessage = "Out of must be more than 0.")]
    public double Max { get; set; } = 100;

    [Range(0.01, double.MaxValue, ErrorMessage = "Weight must be more than 0.")]
    public double Weight { get; set; } = 1;
}

public class ClassDetailsViewModel
{
    public ClassItem Class { get; set; } = new();
    public string Tab { get; set; } = "classwork";
    public List<Assignment> Assignments { get; set; } = new();
    public List<StudyMaterial> Materials { get; set; } = new();

    // note being edited: null = none, "" = new note
    public string? EditNoteId { get; set; }
    public NoteInput Note { get; set; } = new();
    public ResourceInput Resource { get; set; } = new();
    public GradeInput Grade { get; set; } = new();

    public double? Average
    {
        get
        {
            double tw = 0, ts = 0;
            foreach (var g in Class.Grades)
            {
                ts += (g.Max > 0 ? g.Score / g.Max : 0) * g.Weight;
                tw += g.Weight;
            }
            return tw > 0 ? ts / tw * 100 : null;
        }
    }
}
