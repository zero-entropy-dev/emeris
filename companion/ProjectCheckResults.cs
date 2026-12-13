using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Emeris.Companion;

internal record ProjectCheckResult(string Id, string Revision, DateTime Started, DateTime Finished, string Outcome, string Summary);

/** Results belong to project source revisions, independently of any personal notes. */
internal sealed class ProjectCheckResults(string storage)
{
    string PathFor(string root) => Path.Combine(storage, Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Path.GetFullPath(root).TrimEnd('\\', '/').ToUpperInvariant()))) + ".json");
    internal ProjectCheckResult[] Read(string root)
    {
        var path = PathFor(root);
        if (!File.Exists(path)) return [];
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0 || new FileInfo(path).Length > 256 * 1024) throw new IOException("Check history cannot be read safely.");
        try
        {
            var records = JsonSerializer.Deserialize<ProjectCheckResult[]>(File.ReadAllText(path)) ?? throw new IOException("Empty check history.");
            if (records.Length > 20 || records.Any(r => r is null || r.Revision is null || r.Revision.Length > 128 || r.Id is null || r.Id.Length > 80 || r.Summary is null || r.Summary.Length > 1200 || r.Outcome is not ("success" or "failed" or "stopped"))) throw new IOException("Invalid check history.");
            return records;
        }
        catch (JsonException e) { throw new IOException("Check history is unreadable; the existing file was preserved.", e); }
    }
    internal void Add(string root, ProjectCheckResult result)
    {
        Directory.CreateDirectory(storage);
        if ((File.GetAttributes(storage) & FileAttributes.ReparsePoint) != 0) throw new IOException("Check history storage cannot be a linked folder.");
        var path = PathFor(root);
        var lockPath=path+".lock";
        if(File.Exists(lockPath)&&(File.GetAttributes(lockPath)&FileAttributes.ReparsePoint)!=0)throw new IOException("Check history lock cannot be linked.");
        using var saveLock=new FileStream(lockPath,FileMode.OpenOrCreate,FileAccess.Write,FileShare.None);
        var records = Read(root);
        if (records.Any(record => record.Id == result.Id)) return;
        var temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temporary, JsonSerializer.Serialize(new[] { result }.Concat(records).Take(20)));
            File.Move(temporary, path, true);
        }
        finally { if (File.Exists(temporary)) File.Delete(temporary); }
    }
}
