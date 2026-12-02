using System.ComponentModel.DataAnnotations;

namespace ScholarArena.Models.ViewModels;

public class AssignmentListViewModel
{
    public List<Assignment> Items { get; set; } = new();
    public List<string> Classes { get; set; } = new();
    public int Total { get; set; }

    // filters from the query string
    public string Tab { get; set; } = "all";
    public string? Q { get; set; }
    public string? Cls { get; set; }
    public string Due { get; set; } = "all";
    public string Sort { get; set; } = "due";
}

public class SubtaskInput
{
    public string? Id { get; set; }
    public string? Text { get; set; }
    public bool Done { get; set; }
}

public class AssignmentFormViewModel
{
    public string? Id { get; set; }

    [Required(ErrorMessage = "Title is required.")]
    public string Title { get; set; } = "";

    public string? Class { get; set; }

    [Display(Name = "Due date")]
    public string? Due { get; set; }

    [Display(Name = "Due time")]
    public string? DueTime { get; set; }

    public string? Description { get; set; }

    public string Reminder { get; set; } = "none";

    [Display(Name = "Estimated time (minutes)")]
    [Range(15, 600, ErrorMessage = "Pick between 15 and 600 minutes.")]
    public int EstimatedMinutes { get; set; } = 60;

    [Range(1, 3)]
    public int Importance { get; set; } = 2;

    public List<SubtaskInput> Subtasks { get; set; } = new();

    public AssignmentDto ToDto() => new(Title, Class, Due, DueTime, Description,
        Subtasks.Where(s => !string.IsNullOrWhiteSpace(s.Text))
            .Select(s => new Subtask { Id = s.Id ?? "", Text = s.Text!, Done = s.Done }).ToList(),
        Reminder, EstimatedMinutes, Importance);

    public static AssignmentFormViewModel From(Assignment a) => new()
    {
        Id = a.Id, Title = a.Title, Class = a.Class, Due = a.Due, DueTime = a.DueTime,
        Description = a.Description, Reminder = a.Reminder, EstimatedMinutes = a.EstimatedMinutes, Importance = a.Importance,
        Subtasks = a.Subtasks.Select(s => new SubtaskInput { Id = s.Id, Text = s.Text, Done = s.Done }).ToList(),
    };
}
