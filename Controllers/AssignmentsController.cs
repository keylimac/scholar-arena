using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Rendering;
using ScholarArena.Models;
using ScholarArena.Models.ViewModels;
using ScholarArena.Services;

namespace ScholarArena.Controllers;

[Authorize]
public class AssignmentsController : Controller
{
    private readonly AssignmentStore _store;
    private readonly GameStore _game;

    public AssignmentsController(AssignmentStore store, GameStore game)
    {
        _store = store;
        _game = game;
    }

    private string Email => User.FindFirstValue(ClaimTypes.Email)!;

    // GET /Assignments?tab=upcoming&q=lab&cls=Biology&due=week&sort=class
    public async Task<IActionResult> Index(string tab = "all", string? q = null, string? cls = null,
        string due = "all", string sort = "due")
    {
        var all = await _store.ListAsync(Email);
        var today = DateTime.Today;

        IEnumerable<Assignment> items = all;

        if (tab == "completed") items = items.Where(a => a.Status == "completed");
        if (tab == "upcoming") items = items.Where(a => a.Status != "completed");
        if (!string.IsNullOrEmpty(cls)) items = items.Where(a => a.Class == cls);
        if (!string.IsNullOrEmpty(q)) items = items.Where(a => a.Title.Contains(q, StringComparison.OrdinalIgnoreCase));

        if (due != "all")
        {
            items = items.Where(a =>
            {
                if (a.Status == "completed") return true;
                if (!DateTime.TryParse(a.Due, out var d)) return false;
                return due switch
                {
                    "today" => d == today,
                    "week" => d >= today && (d - today).TotalDays <= 7,
                    "overdue" => d < today,
                    _ => true,
                };
            });
        }

        items = sort switch
        {
            "class" => items.OrderBy(a => a.Class),
            "status" => items.OrderBy(a => a.Status),
            "importance" => items.OrderByDescending(a => a.Importance)
                .ThenBy(a => a.Due == null).ThenBy(a => a.Due).ThenBy(a => a.DueTime),
            // no due date goes last
            _ => items.OrderBy(a => a.Due == null).ThenBy(a => a.Due).ThenBy(a => a.DueTime),
        };

        var model = new AssignmentListViewModel
        {
            Items = items.ToList(),
            Total = all.Count,
            Classes = all.Select(a => a.Class).Where(c => c != "").Distinct().OrderBy(c => c).ToList(),
            Tab = tab, Q = q, Cls = cls, Due = due, Sort = sort,
        };
        return View(model);
    }

    public async Task<IActionResult> Details(string id)
    {
        var a = await _store.GetAsync(Email, id);
        if (a == null) return NotFound();
        return View(a);
    }

    [HttpGet]
    public IActionResult Create(string? cls = null)
    {
        SetReminderList("none");
        var model = new AssignmentFormViewModel { Class = cls };
        AddBlankSubtasks(model);
        return View(model);
    }

    [HttpPost]
    public async Task<IActionResult> Create(AssignmentFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            SetReminderList(model.Reminder);
            return View(model);
        }
        await _store.CreateAsync(Email, model.ToDto());
        TempData["Toast"] = "Assignment added.";
        return RedirectToAction("Index");
    }

    [HttpGet]
    public async Task<IActionResult> Edit(string id)
    {
        var a = await _store.GetAsync(Email, id);
        if (a == null) return NotFound();
        var model = AssignmentFormViewModel.From(a);
        AddBlankSubtasks(model);
        SetReminderList(model.Reminder);
        return View(model);
    }

    [HttpPost]
    public async Task<IActionResult> Edit(string id, AssignmentFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            SetReminderList(model.Reminder);
            return View(model);
        }
        var a = await _store.UpdateAsync(Email, id, model.ToDto());
        if (a == null) return NotFound();
        TempData["Toast"] = "Saved.";
        return RedirectToAction("Details", new { id });
    }

    [HttpGet]
    public async Task<IActionResult> Delete(string id)
    {
        var a = await _store.GetAsync(Email, id);
        if (a == null) return NotFound();
        return View(a);
    }

    [HttpPost, ActionName("Delete")]
    public async Task<IActionResult> DeleteConfirmed(string id)
    {
        await _store.DeleteAsync(Email, id);
        TempData["Toast"] = "Deleted.";
        return RedirectToAction("Index");
    }

    [HttpPost]
    public async Task<IActionResult> Complete(string id, string? returnTo)
    {
        var a = await _store.SetStatusAsync(Email, id, true);
        if (a == null) return NotFound();

        // the ledger makes sure this only pays once per assignment
        var r = await _game.AwardAsync(Email, "assignment", id, $"Completed: {a.Title}");
        if (r.Awarded)
        {
            TempData["Toast"] = $"Completed! +{r.Xp} XP, +{r.Coins} coins";
            TempData["ToastKind"] = "gold";
            if (r.NewLevel > r.OldLevel)
                TempData["Toast"] += $". Level up! You're level {r.NewLevel} (+{r.LevelBonus} coins)";
        }
        else
        {
            TempData["Toast"] = "Marked complete (already rewarded).";
        }
        return returnTo == "details" ? RedirectToAction("Details", new { id }) : RedirectToAction("Index");
    }

    [HttpPost]
    public async Task<IActionResult> Reopen(string id, string? returnTo)
    {
        var a = await _store.SetStatusAsync(Email, id, false);
        if (a == null) return NotFound();
        TempData["Toast"] = "Reopened.";
        return returnTo == "details" ? RedirectToAction("Details", new { id }) : RedirectToAction("Index");
    }

    [HttpPost]
    public async Task<IActionResult> Duplicate(string id)
    {
        var copy = await _store.DuplicateAsync(Email, id);
        if (copy == null) return NotFound();
        TempData["Toast"] = "Duplicated.";
        return RedirectToAction("Index");
    }

    [HttpPost]
    public async Task<IActionResult> ToggleSubtask(string id, string subId)
    {
        var a = await _store.GetAsync(Email, id);
        if (a == null) return NotFound();

        var sub = a.Subtasks.FirstOrDefault(s => s.Id == subId);
        if (sub != null) sub.Done = !sub.Done;

        await _store.UpdateAsync(Email, id, new AssignmentDto(a.Title, a.Class, a.Due, a.DueTime,
            a.Description, a.Subtasks, a.Reminder));
        return RedirectToAction("Details", new { id });
    }

    private void SetReminderList(string selected)
    {
        ViewBag.Reminders = new SelectList(new[]
        {
            new { Value = "none", Text = "No reminder" },
            new { Value = "at", Text = "At due time" },
            new { Value = "10m", Text = "10 min before" },
            new { Value = "1h", Text = "1 hour before" },
            new { Value = "1d", Text = "1 day before" },
        }, "Value", "Text", selected);
    }

    // a few empty rows so you can add subtasks without any javascript
    private static void AddBlankSubtasks(AssignmentFormViewModel model)
    {
        for (int i = 0; i < 3; i++) model.Subtasks.Add(new SubtaskInput());
    }
}
