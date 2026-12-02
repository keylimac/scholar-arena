using System.IO.Compression;
using System.Text;
using System.Xml.Linq;

namespace ScholarArena.Services;

/// <summary>
/// Turns an uploaded file into plain text so the schedule and syllabus parsers can read it.
///   • .txt .md .csv .ics — the browser sends the text itself.
///   • .docx — the browser sends the file as base64; the text (and table rows) are read from word/document.xml.
///   • .pdf — not supported yet (we return a clear message instead of guessing).
/// Pure and dependency-free so it can be unit tested.
/// </summary>
public static class DocumentText
{
    public const int MaxUploadBytes = 3_000_000;       // decoded .docx size
    public const long MaxUncompressedBytes = 8_000_000; // zip-bomb guard for word/document.xml

    private static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    /// <summary>Extension → true when we can read it (as text or .docx).</summary>
    public static bool IsSupported(string? fileName) =>
        Path.GetExtension(fileName ?? "").ToLowerInvariant() is ".txt" or ".text" or ".md" or ".csv" or ".ics" or ".docx";

    public static bool TryExtract(string? fileName, string? content, string? base64, out string text, out string error)
    {
        text = ""; error = "";
        var ext = Path.GetExtension(fileName ?? "").ToLowerInvariant();

        if (ext == ".pdf")
        {
            error = "PDF files can't be read yet. Save or export it as .docx or .txt and drop it again.";
            return false;
        }
        if (ext == ".doc")
        {
            error = "Old .doc files can't be read. Save it as .docx and drop it again.";
            return false;
        }
        if (ext is ".txt" or ".text" or ".md" or ".csv" or ".ics")
        {
            text = content ?? "";
            return true;
        }
        if (ext != ".docx")
        {
            error = "Unsupported file type. Drop a .docx, .txt, .csv or .ics file.";
            return false;
        }

        if (string.IsNullOrWhiteSpace(base64)) { error = "The file is empty."; return false; }
        byte[] bytes;
        try { bytes = Convert.FromBase64String(base64); }
        catch (FormatException) { error = "The file couldn't be read."; return false; }
        if (bytes.Length > MaxUploadBytes) { error = $"The file is too large (limit {MaxUploadBytes / 1_000_000} MB)."; return false; }

        try
        {
            using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
            var entry = zip.GetEntry("word/document.xml");
            if (entry is null) { error = "That doesn't look like a Word (.docx) file."; return false; }
            if (entry.Length > MaxUncompressedBytes) { error = "The document is too large."; return false; }
            using var stream = entry.Open();
            var doc = XDocument.Load(stream);
            var body = doc.Root?.Element(W + "body");
            if (body is null) { error = "The document is empty."; return false; }
            var sb = new StringBuilder();
            Walk(body, sb);
            text = sb.ToString();
            return true;
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Xml.XmlException)
        {
            error = "That doesn't look like a Word (.docx) file.";
            return false;
        }
    }

    // Paragraphs become lines; a table row becomes one line with cells joined by " | ".
    private static void Walk(XElement node, StringBuilder sb)
    {
        foreach (var e in node.Elements())
        {
            if (e.Name == W + "p") { sb.AppendLine(ParagraphText(e)); }
            else if (e.Name == W + "tbl")
            {
                foreach (var row in e.Elements(W + "tr"))
                {
                    var cells = row.Elements(W + "tc")
                        .Select(c => string.Join(" ", c.Descendants(W + "p").Select(ParagraphText).Where(t => t.Length > 0)))
                        .ToList();
                    sb.AppendLine(string.Join(" | ", cells));
                }
            }
            else Walk(e, sb); // content controls, sections, etc.
        }
    }

    private static string ParagraphText(XElement p)
    {
        var sb = new StringBuilder();
        foreach (var n in p.Descendants())
        {
            if (n.Name == W + "t") sb.Append(n.Value);
            else if (n.Name == W + "tab") sb.Append('\t');
            else if (n.Name == W + "br") sb.Append(' ');
        }
        return sb.ToString().Trim();
    }
}
