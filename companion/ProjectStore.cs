using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Emeris.Companion;

internal record FileStamp(string Hash, long Size);
internal record Checkpoint(string Id, string Name, DateTime Created, Dictionary<string, FileStamp> Files);
internal record Change(string Path, string Kind, string? Before, string? After, long Size);
internal record DiffLine(string Kind, string Text);
internal record FileReview(string Path, string? ExpectedHash, bool BeforeExists, bool Binary, List<DiffLine> Lines, long BeforeSize, long AfterSize);

/** Checkpoints are source copies, independent of Git, game snapshots and player saves. */
internal sealed class ProjectStore
{
    static readonly HashSet<string> Excluded = new(StringComparer.OrdinalIgnoreCase) {
        ".git", ".cache", ".codex", ".agents", ".idea", ".vs", "node_modules", "dist", "exports", "bin", "obj", "out", "release", "tmp", "temp", ".pack-staging", "embedded"
    };
    static readonly HashSet<string> SecretNames = new(StringComparer.OrdinalIgnoreCase) { ".env", ".npmrc", "auth.json", "credentials.json" };
    const long MaxFile = 16 * 1024 * 1024, MaxTotal = 128 * 1024 * 1024;
    readonly bool frameworkSource;
    internal string Root { get; }
    internal string Data { get; }
    internal Checkpoint Baseline { get; private set; }
    internal List<Checkpoint> Checkpoints { get; private set; } = [];
    internal Dictionary<string, FileStamp> Current { get; private set; } = new(StringComparer.OrdinalIgnoreCase);
    internal DateTime LastScan { get; private set; }
    internal ActivityTracker Activity {get;}=new();
    internal static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));
    static readonly JsonSerializerOptions Json = new() { WriteIndented = true };

    internal ProjectStore(string root, string storage, bool inspectOnly=false)
    {
        Root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        if (!Directory.Exists(Root) || !File.Exists(Path.Combine(Root, "package.json"))) throw new IOException("Choose a project folder containing package.json.");
        SafePath("package.json");
        using(var package=JsonDocument.Parse(File.ReadAllText(Path.Combine(Root,"package.json"))))
            frameworkSource=package.RootElement.TryGetProperty("name",out var name)&&name.ValueKind==JsonValueKind.String&&name.GetString()=="emeris"
                &&new[]{"src/sim/spine.ts","companion/Companion.csproj","scripts/build-companion.mjs"}.All(p=>File.Exists(Path.Combine(Root,p)));

        Data = Path.Combine(storage, Hash(Encoding.UTF8.GetBytes(Root.ToUpperInvariant()))[..24]);
        if(inspectOnly){
            Current=Scan();
            Baseline=new Checkpoint("inspection","Current files",DateTime.UtcNow,Current);
            Checkpoints=[];
            Activity.Observe(this,true);
            return;
        }
        Directory.CreateDirectory(Path.Combine(Data, "blobs"));
        Checkpoints = Directory.EnumerateFiles(Data, "checkpoint-*.json").Select(p => JsonSerializer.Deserialize<Checkpoint>(File.ReadAllText(p)) ?? throw new IOException("Unreadable checkpoint.")).OrderByDescending(c => c.Created).ToList();
        Current = Scan();
        if (Checkpoints.Count > 0) {
            var selection = Path.Combine(Data, "comparison.txt");
            var id = File.Exists(selection) ? File.ReadAllText(selection) : "";
            Baseline = Checkpoints.Find(c=>c.Id==id) ?? Checkpoints[0];
        }
        else {
            // Capture the initial watching baseline so deleted files still have a before image.
            Baseline = Save("Started watching");
        }
        Activity.Observe(this);
    }

    internal string SafePath(string relative)
    {
        if (Path.IsPathRooted(relative)) throw new IOException("Only project-relative paths are accepted.");
        var full = Path.GetFullPath(Path.Combine(Root, relative));
        if (!full.StartsWith(Root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new IOException("Path is outside the project.");
        var parts = Path.GetRelativePath(Root, full).Split(Path.DirectorySeparatorChar);
        if (OutsideScope(parts)) throw new IOException("This path is outside checkpoint scope.");
        var cursor = Root;
        if ((File.GetAttributes(cursor) & FileAttributes.ReparsePoint) != 0) throw new IOException("Linked project folders are not supported.");
        foreach (var part in parts) {
            cursor = Path.Combine(cursor, part);
            if ((File.Exists(cursor) || Directory.Exists(cursor)) && (File.GetAttributes(cursor) & FileAttributes.ReparsePoint) != 0) throw new IOException("Linked files and folders are not followed.");
        }
        return full;
    }
    bool OutsideScope(string[] parts) => parts.Any(p=>Excluded.Contains(p)) || IsSecret(parts[^1])
        || frameworkSource && (parts[0].Equals("app",StringComparison.OrdinalIgnoreCase)
            || parts[0].Equals("retired",StringComparison.OrdinalIgnoreCase)
            || parts.Length>1 && parts[0].Equals("shell",StringComparison.OrdinalIgnoreCase)&&parts[1].Equals("bundled",StringComparison.OrdinalIgnoreCase));
    static bool IsSecret(string name) => SecretNames.Contains(name) || name.StartsWith(".env.", StringComparison.OrdinalIgnoreCase) || name.EndsWith(".pem", StringComparison.OrdinalIgnoreCase) || name.EndsWith(".key", StringComparison.OrdinalIgnoreCase);
    Dictionary<string, FileStamp> Scan()
    {
        var files = new Dictionary<string, FileStamp>(StringComparer.OrdinalIgnoreCase);
        long total = 0;
        void Walk(string dir) {
            foreach (var entry in Directory.EnumerateFileSystemEntries(dir)) {
                var info = File.GetAttributes(entry);
                if ((info & FileAttributes.ReparsePoint) != 0) continue;
                if ((info & FileAttributes.Directory) != 0) { if (!OutsideScope(Path.GetRelativePath(Root,entry).Split(Path.DirectorySeparatorChar))) Walk(entry); continue; }
                if (IsSecret(Path.GetFileName(entry))) continue;
                var size = new FileInfo(entry).Length;
                if (size > MaxFile || (total += size) > MaxTotal || files.Count >= 12000) throw new IOException("Checkpoint scope exceeds 16 MB per file, 128 MB total or 12,000 files. No partial checkpoint was accepted.");
                var relative = Path.GetRelativePath(Root, entry).Replace('\\', '/');
                var bytes = File.ReadAllBytes(SafePath(relative));
                files.Add(relative, new(Hash(bytes), bytes.LongLength));
            }
        }
        Walk(Root); LastScan = DateTime.UtcNow; return files;
    }
    internal void Refresh() { Current = Scan(); Activity.Observe(this); }
    internal List<Change> Changes() => Baseline.Files.Keys.Union(Current.Keys, StringComparer.OrdinalIgnoreCase).Order(StringComparer.OrdinalIgnoreCase)
        .Where(p => Baseline.Files.GetValueOrDefault(p)?.Hash != Current.GetValueOrDefault(p)?.Hash)
        .Select(p => new Change(p, !Baseline.Files.ContainsKey(p) ? "Added" : !Current.ContainsKey(p) ? "Deleted" : "Modified", Baseline.Files.GetValueOrDefault(p)?.Hash, Current.GetValueOrDefault(p)?.Hash, Current.GetValueOrDefault(p)?.Size ?? 0)).ToList();

    internal Checkpoint Save(string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > 100) throw new IOException("Give the checkpoint a short name (up to 100 characters).");
        var files = Scan();
        foreach (var (path, stamp) in files) {
            var blob = Path.Combine(Data, "blobs", stamp.Hash);
            if (File.Exists(blob)) continue;
            var bytes = File.ReadAllBytes(SafePath(path));
            if (Hash(bytes) != stamp.Hash) throw new IOException("Files changed while capturing. Wait for edits to finish, then try again.");
            File.WriteAllBytes(blob, bytes);
        }
        var verify = Scan();
        if (files.Count != verify.Count || files.Any(pair => verify.GetValueOrDefault(pair.Key)?.Hash != pair.Value.Hash)) throw new IOException("Files changed while capturing. No checkpoint was saved.");
        var checkpoint = new Checkpoint(Guid.NewGuid().ToString("N"), name.Trim(), DateTime.UtcNow, files);
        var manifest = Path.Combine(Data, "checkpoint-" + checkpoint.Id + ".json");
        File.WriteAllText(manifest + ".tmp", JsonSerializer.Serialize(checkpoint, Json));
        File.Move(manifest + ".tmp", manifest);
        Checkpoints.Insert(0, checkpoint); Select(checkpoint.Id); Current = verify;
        return checkpoint;
    }
    internal void Select(string id)
    {
        Baseline = Checkpoints.Find(c => c.Id == id) ?? throw new IOException("Checkpoint no longer exists.");
        var selection = Path.Combine(Data, "comparison.txt");
        File.WriteAllText(selection + ".tmp", id); File.Move(selection + ".tmp", selection, true);
    }

    // Read immutable inputs for both sides without changing the restore baseline.
    internal Dictionary<string,string> SimulationSources(string id)
    {
        var files=id=="" ? Current : Checkpoints.Find(c=>c.Id==id)?.Files
            ??throw new IOException("Checkpoint unavailable. Reopen Architecture Lab.");
        var result=new Dictionary<string,string>();
        long total=0;
        foreach(var (path,stamp) in files){
            if(!path.StartsWith("src/sim/",StringComparison.Ordinal)||!path.EndsWith(".ts",StringComparison.Ordinal))continue;
            if(result.Count>=128 || stamp.Size>512*1024 || (total+=stamp.Size)>2*1024*1024)
                throw new IOException("Simulation exceeds the first viewer's limits (128 files, 512 KiB each, 2 MiB total).");
            byte[] bytes;
            if(id==""){
                using var input=File.OpenRead(SafePath(path));
                if(input.Length!=stamp.Size)throw new IOException("Source changed. Refresh the comparison.");
                bytes=new byte[(int)stamp.Size];input.ReadExactly(bytes);
            }else bytes=Blob(stamp.Hash);
            if(Hash(bytes)!=stamp.Hash || bytes.Length!=stamp.Size)throw new IOException("Source changed. Refresh the comparison.");
            result.Add(path,new UTF8Encoding(false,true).GetString(bytes));
        }
        return result;
    }

    byte[] Blob(string hash)
    {
        if (hash.Length != 64 || hash.Any(c => !Uri.IsHexDigit(c))) throw new IOException("Invalid checkpoint content identifier.");
        var bytes = File.ReadAllBytes(Path.Combine(Data, "blobs", hash));
        if (Hash(bytes) != hash) throw new IOException("Checkpoint content failed its integrity check.");
        return bytes;
    }
    internal FileReview Review(string path)
    {
        var full = SafePath(path);
        var before = Baseline.Files.TryGetValue(path, out var stamp) ? Blob(stamp.Hash) : [];
        var after = File.Exists(full) ? File.ReadAllBytes(full) : [];
        var expected = File.Exists(full) ? Hash(after) : null;
        bool binary = before.Contains((byte)0) || after.Contains((byte)0) || before.Length + after.Length > 1024 * 1024;
        return new(path, expected, stamp is not null, binary, binary ? [] : Diff(Encoding.UTF8.GetString(before), Encoding.UTF8.GetString(after)), before.Length, after.Length);
    }
    internal static List<DiffLine> Diff(string before, string after)
    {
        if (before == after) return [];
        string[] Lines(string s) => s.Length == 0 ? [] : s.Replace("\r\n", "\n").Split('\n');
        var a = Lines(before); var b = Lines(after);
        int start = 0, end = 0;
        while (start < Math.Min(a.Length, b.Length) && a[start] == b[start]) start++;
        while (end < Math.Min(a.Length, b.Length) - start && a[^(end+1)] == b[^(end+1)]) end++;
        var output = new List<DiffLine>();
        foreach (var line in a.Skip(Math.Max(0, start-4)).Take(Math.Min(start,4))) output.Add(new("context",line));
        int n = a.Length-start-end, m = b.Length-start-end;
        if ((long)n*m <= 1_000_000) {
            var lengths = new int[n+1,m+1];
            for (int i=n-1;i>=0;i--) for (int j=m-1;j>=0;j--) lengths[i,j] = a[start+i]==b[start+j] ? lengths[i+1,j+1]+1 : Math.Max(lengths[i+1,j], lengths[i,j+1]);
            int x=0,y=0;
            while(x<n || y<m) {
                if(x<n && y<m && a[start+x]==b[start+y]) { output.Add(new("context",a[start+x++]));y++; }
                else if(y<m && (x==n || lengths[x,y+1]>=lengths[x+1,y])) output.Add(new("added",b[start+y++]));
                else output.Add(new("removed",a[start+x++]));
            }
        } else {
            output.AddRange(a.Skip(start).Take(n).Select(line=>new DiffLine("removed",line)));
            output.AddRange(b.Skip(start).Take(m).Select(line=>new DiffLine("added",line)));
        }
        output.AddRange(a.Skip(a.Length-end).Take(4).Select(line=>new DiffLine("context",line)));
        return output;
    }
    internal void Restore(string path, string? expectedHash, string checkpointId)
    {
        if (Baseline.Id != checkpointId) throw new IOException("Comparison changed. Review this file again.");
        var full = SafePath(path);
        string? Actual() => File.Exists(full) ? Hash(File.ReadAllBytes(SafePath(path))) : null;
        if (Actual() != expectedHash) throw new IOException("This file changed after review. Refresh before restoring.");
        var target = Baseline.Files.GetValueOrDefault(path);
        var bytes = target is null ? null : Blob(target.Hash);
        var selected = Baseline;
        Save("Before restoring " + Path.GetFileName(path)[..Math.Min(60, Path.GetFileName(path).Length)]);
        Select(selected.Id);
        if (Actual() != expectedHash) throw new IOException("This file changed during backup. Restore was cancelled.");
        if (bytes is null) File.Delete(full);
        else {
            Directory.CreateDirectory(Path.GetDirectoryName(full)!);
            var temp = full + ".emeris-restore-" + Guid.NewGuid().ToString("N");
            try { File.WriteAllBytes(temp, bytes); SafePath(path); if (Actual() != expectedHash) throw new IOException("File changed during restore."); File.Move(temp, full, true); }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
        Refresh();
    }
}
