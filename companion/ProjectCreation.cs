using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Text.Json;

namespace Emeris.Companion;
internal static class ProjectCreation
{
    internal static string EngineVersion => JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory,"engine.json")))?["version"]?.ToString() ?? "Unknown";
    internal static string Create(string parent,string name,string template,string? archives=null)
    {
        name=name.Trim();
        if(!Regex.IsMatch(name,@"^[A-Za-z0-9][A-Za-z0-9 _-]{0,59}$"))throw new IOException("Use a name of 1–60 letters, numbers, spaces, hyphens or underscores.");
        if(template is not ("blank" or "meadow"))throw new IOException("Choose Blank or Meadow.");
        var slug=Regex.Replace(name.ToLowerInvariant(),@"[ _]+","-");
        if(char.IsDigit(slug[0]))slug="p-"+slug;
        if(new[]{"con","prn","aux","nul","com1","com2","com3","com4","com5","com6","com7","com8","com9","lpt1","lpt2","lpt3","lpt4","lpt5","lpt6","lpt7","lpt8","lpt9"}.Contains(slug))throw new IOException("Choose a different project name.");
        parent=Path.GetFullPath(parent);
        if(!Directory.Exists(parent)||(File.GetAttributes(parent)&FileAttributes.ReparsePoint)!=0)throw new IOException("Choose an ordinary existing parent folder.");
        var destination=Path.Combine(parent,slug);
        if(Directory.Exists(destination)||File.Exists(destination))throw new IOException("That project folder already exists. Nothing was changed.");
        var staging=Path.Combine(parent,".emeris-new-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(staging);
        try {
            using(var archive=ZipFile.OpenRead(Path.Combine(archives??Path.Combine(AppContext.BaseDirectory,"templates"),template+".zip"))) {
                long size=0; if(archive.Entries.Count>2000)throw new IOException("Template has too many files.");
                foreach(var entry in archive.Entries) {
                    var target=Path.GetFullPath(Path.Combine(staging,entry.FullName.Replace('/',Path.DirectorySeparatorChar)));
                    if(!target.StartsWith(staging+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||entry.FullName.Contains(':')||entry.Length>16*1024*1024||(size+=entry.Length)>128*1024*1024)throw new IOException("Invalid template entry.");
                    if(entry.FullName.EndsWith('/')){Directory.CreateDirectory(target);continue;}
                    Directory.CreateDirectory(Path.GetDirectoryName(target)!);entry.ExtractToFile(target,false);
                }
            }
            foreach(var file in Directory.EnumerateFiles(staging,"*",SearchOption.AllDirectories)) {
                if(!new[]{".md",".json",".html",".ts",".js",".mjs",".css",".txt"}.Contains(Path.GetExtension(file)))continue;
                var text=File.ReadAllText(file);
                text=text.Replace("{{PROJECT_NAME}}",name).Replace("{{PROJECT_TITLE}}",name).Replace("{{PACKAGE_NAME}}",slug);
                File.WriteAllText(file,text);
            }
            var packagePath=Path.Combine(staging,"package.json");var package=JsonNode.Parse(File.ReadAllText(packagePath))!;
            package["name"]=slug;package["version"]="0.0.1";
            package["scripts"]=new JsonObject {["dev"]="node scripts/run.mjs",["build"]="tsc && vite build",["preview"]="vite preview",["smoke"]="tsx scripts/sim-smoke.ts"};
            File.WriteAllText(packagePath,package.ToJsonString(new(){WriteIndented=true}));
            // Respect inactive projects as well as currently occupied ports.
            var reserved=new HashSet<int>();
            foreach(var dir in Directory.EnumerateDirectories(parent)){
                var metadata=Path.Combine(dir,".emeris","project.json");
                if(!File.Exists(metadata))continue;
                try{
                    if(JsonNode.Parse(File.ReadAllText(metadata))?["port"] is JsonValue p && p.TryGetValue<int>(out var assigned))reserved.Add(assigned);
                }catch(Exception ex) when(ex is IOException or JsonException or InvalidOperationException or UnauthorizedAccessException){}
            }
            int port=5180;
            for(;port<5300;port++){if(reserved.Contains(port))continue;var listener=new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback,port);try{listener.Start();break;}catch(System.Net.Sockets.SocketException){}finally{listener.Stop();}}
            if(port==5300)throw new IOException("No starter port available between 5180 and 5299.");
            if(!File.Exists(Path.Combine(staging,"scripts/projects.mjs")))throw new IOException("Rebuild the starter archives for this version of Emeris.");
            Directory.CreateDirectory(Path.Combine(staging,".emeris"));
            File.WriteAllText(Path.Combine(staging,".emeris/project.json"),JsonSerializer.Serialize(new{schema=1,key=slug,title=name,engineVersion=EngineVersion,engineMode="copied",template,createdAt=DateTime.UtcNow,port},new JsonSerializerOptions{WriteIndented=true}));
            Directory.Move(staging,destination);return destination;
        } finally { if(Directory.Exists(staging))Directory.Delete(staging,true); }
    }
}
