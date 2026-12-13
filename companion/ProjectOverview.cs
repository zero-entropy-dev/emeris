using System.Text.Json;
using System.Text.RegularExpressions;

namespace Emeris.Companion;

internal record OverviewTable(string[] Columns, string[][] Rows);
internal record OverviewExcerpt(string Path, string Heading, string Text, OverviewTable? Table, bool Truncated);
internal record OverviewArea(string Path, int Files, long Bytes, int Changed);
internal record OverviewCommand(string Name, string Command);
internal record ProjectOverviewData(string Root, string Revision, string Description, OverviewExcerpt? Current, OverviewExcerpt? Direction,
    OverviewExcerpt? Priorities, OverviewArea[] Areas, ProjectFile[] KeyFiles, ProjectFile[] Documents, OverviewCommand[] Commands, string[] Warnings,
    DevelopmentLog History, object[] Atlas);

/** Read-only extracts from project-owned documents. No generated status, scoring or inferred completion. */
internal static class ProjectOverview
{
    internal static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true };
    static readonly Regex Heading = new(@"^(#{1,6})\s+(.+?)\s*#*\s*$", RegexOptions.CultureInvariant);

    internal static ProjectOverviewData Read(ProjectStore project)
    {
        var warnings = new List<string>();
        var files = ProjectFiles.Catalog(project);
        string? Find(params string[] candidates) => candidates.Select(candidate => files.FirstOrDefault(file => file.Path.Equals(candidate, StringComparison.OrdinalIgnoreCase))?.Path).FirstOrDefault(path => path is not null);
        string? Read(string? path)
        {
            if (path is null) return null;
            try
            {
                var contents = ProjectFiles.Read(project, path);
                if (contents.Binary) { warnings.Add(path + " cannot be read as text."); return null; }
                if (contents.Truncated) warnings.Add(path + ": only the first 512 KiB were inspected.");
                return contents.Content;
            }
            catch (IOException e) { warnings.Add(path + ": " + e.Message); return null; }
        }
        var readmePath = Find("README.md", "readme.mdx");
        var readme = Read(readmePath);
        var contextPath = Find("docs/product.md", "Game_context.md", "GAME.md");
        var context = Read(contextPath);
        var designPath = Find("docs/design.md", "docs/direction.md", "Game_context.md", "GAME.md");
        var design = designPath == contextPath ? context : Read(designPath);
        var roadmapPath = Find("docs/roadmap.md", "ROADMAP.md", "PLAN.md", "Game_context.md", "GAME.md");
        var roadmap = roadmapPath == contextPath ? context : roadmapPath == designPath ? design : Read(roadmapPath);
        var current = readme is null ? null : Extract(readmePath!, readme, ["Playable build", "Playable state", "Current implementation", "Current state", "What it is", "Overview", "Status"]);
        if (current is null || current.Heading == "Introduction")
            current = context is null ? current : Extract(contextPath!, context, ["Implementation snapshot", "Current implementation", "What it is", "Overview", "Status"]);
        var direction = design is null ? null : Extract(designPath!, design, ["Identity", "Design commitments", "Core experience", "Vision & constraints", "Design direction", "Direction"]);
        string[] priorityHeadings = ["Next priorities", "Development priorities", "Next work", "Status and next proofs", "Open design questions", "Work order and boundaries", "Direction"];
        var priorities = roadmap is null ? null : Extract(roadmapPath!, roadmap, priorityHeadings);
        // A vision document can coexist with a shorter working plan.
        var planPath = Find("PLAN.md");
        if (priorities?.Heading == "Introduction" && planPath is not null && planPath != roadmapPath && Read(planPath) is string plan)
        {
            var next = Extract(planPath, plan, priorityHeadings);
            if (next.Heading != "Introduction" && (next.Text.Length > 0 || next.Table is not null)) priorities = next;
        }
        var description = "";
        var commands = new List<OverviewCommand>();
        var packageText = Read(Find("package.json"));
        if (packageText is not null)
        {
            try
            {
                using var package = JsonDocument.Parse(packageText);
                if (package.RootElement.TryGetProperty("description", out var value) && value.ValueKind == JsonValueKind.String) description = value.GetString() ?? "";
                if (package.RootElement.TryGetProperty("scripts", out var scripts) && scripts.ValueKind == JsonValueKind.Object)
                    foreach (var script in scripts.EnumerateObject().Where(p => p.Value.ValueKind == JsonValueKind.String).Take(24))
                        commands.Add(new(script.Name, script.Value.GetString() ?? ""));
            }
            catch (JsonException) { warnings.Add("package.json could not be parsed; commands are unavailable."); }
        }
        // README describes the executable project; package descriptions may be old scaffold text.
        if (readme is not null)
        {
            var introduction = Extract(readmePath!, readme, []);
            if (!string.IsNullOrWhiteSpace(introduction.Text)) description = introduction.Text.Split('\n', StringSplitOptions.RemoveEmptyEntries)[0];
        }
        description = description.Length > 800 ? description[..800] + "…" : description;
        var changes = project.Changes();
        static string Area(string path)
        {
            var parts = path.Split('/');
            return parts.Length == 1 ? "." : parts[0] == "src" && parts.Length > 2 ? string.Join('/', parts.Take(2)) : parts[0];
        }
        var areas = files.GroupBy(file => Area(file.Path)).Select(group => new OverviewArea(group.Key, group.Count(), group.Sum(file => file.Size), changes.Count(change => Area(change.Path) == group.Key)))
            .OrderByDescending(area => area.Files).ThenBy(area => area.Path).ToArray();
        var keyFiles = files.Where(file => file.Role.Length > 0 && file.Section != "Docs").OrderBy(file => file.Path == "package.json" ? 0 : 1).ThenBy(file => file.Path).Take(12).ToArray();
        var atlas=files.Where(f=>f.Section=="Code" && !f.Path.EndsWith(".json",StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(f=>f.Size).Select(f=>(object)new{f.Path,f.Size}).ToArray();
        return new(project.Root, ProjectFiles.Revision(project), description, current, direction, priorities, areas, keyFiles, files.Where(file=>file.Section=="Docs").ToArray(), commands.ToArray(), warnings.ToArray(),project.Activity.Report(files),atlas);
    }

    internal static OverviewExcerpt Extract(string path, string source, string[] preferred)
    {
        var lines = source.Replace("\r\n", "\n").Split('\n');
        var headings = new List<(int At, int Level, string Title)>();
        bool fence = false;
        for (var index = 0; index < lines.Length; index++)
        {
            if (Regex.IsMatch(lines[index], @"^\s*(```|~~~)")) { fence = !fence; continue; }
            if (fence) continue;
            var match = Heading.Match(lines[index]);
            if (match.Success) headings.Add((index, match.Groups[1].Length, match.Groups[2].Value));
        }
        var selected = preferred.Select(title => headings.FindIndex(h => h.Title.Equals(title, StringComparison.OrdinalIgnoreCase))).FirstOrDefault(index => index >= 0, -1);
        int start = 0, end = lines.Length; string heading = "Introduction";
        if (selected >= 0)
        {
            var found = headings[selected]; heading = found.Title; start = found.At + 1;
            end = headings.Skip(selected + 1).Where(h => h.Level <= found.Level).Select(h => h.At).DefaultIfEmpty(lines.Length).First();
        }
        else
        {
            start = headings.Count > 0 && headings[0].Level == 1 ? headings[0].At + 1 : 0;
            end = headings.Where(h => h.At >= start).Select(h => h.At).DefaultIfEmpty(lines.Length).First();
        }
        var section = lines[start..end];
        var prose = new List<string>(); var tableLines = new List<string>(); bool insideCode = false;
        foreach (var line in section)
        {
            if (Regex.IsMatch(line, @"^\s*(```|~~~)")) { insideCode = !insideCode; continue; }
            if (insideCode) continue;
            if (line.TrimStart().StartsWith('|')) { tableLines.Add(line); continue; }
            // Keep table context separate; later headings still remain source text.
            if (!Regex.IsMatch(line, @"^\s*(---+|___+|\*\*\*+)\s*$")) prose.Add(line);
        }
        string[] Cells(string line) => Regex.Split(line.Trim().Trim('|'), @"(?<!\\)\|").Select(cell => cell.Trim().Replace("\\|", "|")).ToArray();
        OverviewTable? table = null;
        if (tableLines.Count >= 2)
        {
            var columns = Cells(tableLines[0]);
            var rows = tableLines.Skip(1).Where(line => !Regex.IsMatch(line, @"^\s*\|[\s:|\-]+\|\s*$")).Select(Cells).Where(row => row.Length == columns.Length).Take(8).ToArray();
            table = new(columns, rows);
        }
        var text = string.Join('\n', prose).Trim();
        bool truncated = text.Length > 2400 || tableLines.Count > 10;
        if (text.Length > 2400) text = text[..2400].TrimEnd() + "…";
        return new(path, heading, text, table, truncated);
    }
}
