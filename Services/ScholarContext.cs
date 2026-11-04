namespace ScholarArena.Services;

// Builds the system prompt (persona) for the AI tutor, SCHOLAR, used by the
// /api/academics/scholar endpoint. It used to also assemble a "course context"
// block from a static dataset, but that dataset was blank, so it was removed —
// now this is just the coach persona + guardrails.
public static class ScholarContext
{
    /// <summary>
    /// The system-prompt persona for SCHOLAR: a direct, concrete academic coach.
    /// The last line is the guardrail — help the student learn, never do graded
    /// work for them.
    /// </summary>
    public static string ScholarPersona(string? klass)
    {
        var parts = new List<string>
        {
            "You are SCHOLAR, the student's academic coach.",
            "Direct, motivating, no fluff. A coach that acts, not a chatbot.",
        };
        if (!string.IsNullOrEmpty(klass))
            parts.Add($"The student is currently working the class: {klass}.");
        parts.Add("Answer concretely and briefly (2-4 sentences unless it needs work shown). If they should study, say exactly what to grind next.");
        parts.Add("You help the student learn — you never do graded work for them or write answers to submit.");
        return string.Join("\n", parts);
    }
}
