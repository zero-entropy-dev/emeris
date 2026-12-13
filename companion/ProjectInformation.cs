using System.Diagnostics;
using System.Text.Json.Nodes;

namespace Emeris.Companion;
internal static class ProjectInformation
{
    static readonly Dictionary<string,(DateTime At,object Value)> GitCache=new();
    internal static (string Version,string Mode) EngineReference(string root)
    {
        string recorded="Not recorded", declared="";
        var manifest=Path.Combine(root,".emeris/project.json");
        if(File.Exists(manifest)) {
            var data=JsonNode.Parse(File.ReadAllText(manifest))!;
            declared=data["engineMode"]?.ToString()??"";recorded=data["engineVersion"]?.ToString()??recorded;
            if(declared=="copied")return(recorded,"Engine copied at creation");
        }
        foreach(var relative in new[]{"src/sim/world.ts","src/sim/rng.ts","src/audio/kernel/index.ts","src/main.ts","scripts/run.mjs","vite.config.ts"}) {
            var source=Path.Combine(root,relative);if(!File.Exists(source)||new FileInfo(source).Length>512000)continue;
            var code=System.Text.RegularExpressions.Regex.Replace(File.ReadAllText(source),@"/\*[\s\S]*?\*/|//[^\r\n]*","");
            foreach(System.Text.RegularExpressions.Match match in System.Text.RegularExpressions.Regex.Matches(code,"(?m)^\\s*(?:import|export)\\s+(?:[^;]*?\\bfrom\\s*)?[\"'](?<path>\\.[^\"']+)[\"']")) {
                var target=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(source)!,match.Groups["path"].Value));
                if(!File.Exists(target)&&!File.Exists(target+".ts")&&!File.Exists(Path.Combine(target,"index.ts")))continue;
                for(var folder=new DirectoryInfo(Path.GetDirectoryName(target)!);folder is not null;folder=folder.Parent) {
                    var package=Path.Combine(folder.FullName,"package.json");
                    if(!File.Exists(package)||!File.Exists(Path.Combine(folder.FullName,"src/sim/spine.ts")))continue;
                    var data=JsonNode.Parse(File.ReadAllText(package));
                    if(data?["name"]?.ToString()=="emeris")return(data["version"]?.ToString()??"Not declared",declared=="linked"?"Linked working engine":"Linked engine · detected imports");
                }
            }
        }
        return(recorded,declared=="linked"?"Linked engine location unresolved":"Engine relationship not recorded");
    }

    internal static object Read(string root)
    {
        string name=Path.GetFileName(root),version="Not declared",engine="Not recorded",mode="Unknown provenance";
        string? error=null;
        try {
            var package=JsonNode.Parse(File.ReadAllText(Path.Combine(root,"package.json")))!;
            name=package["name"]?.ToString()??name;version=package["version"]?.ToString()??version;
            (engine,mode)=EngineReference(root);
        }catch(Exception e){error=e.Message;}
        object git;
        if(GitCache.TryGetValue(root,out var cached)&&DateTime.UtcNow-cached.At<TimeSpan.FromSeconds(15))git=cached.Value;
        else {
            try {
                string Run(params string[] args) {
                    var start=new ProcessStartInfo("git"){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
                    start.Environment["GIT_OPTIONAL_LOCKS"]="0";
                    foreach(var arg in args)start.ArgumentList.Add(arg);
                    using var process=Process.Start(start)!;var output=process.StandardOutput.ReadToEndAsync();var errors=process.StandardError.ReadToEndAsync();
                    if(!process.WaitForExit(2500)){process.Kill(true);throw new IOException("Git inspection timed out.");}
                    if(process.ExitCode!=0)throw new IOException(errors.GetAwaiter().GetResult().Trim());return output.GetAwaiter().GetResult().Trim();
                }
                var top=Run("rev-parse","--show-toplevel");
                if(!string.Equals(Path.TrimEndingDirectorySeparator(Path.GetFullPath(top)),Path.TrimEndingDirectorySeparator(root),StringComparison.OrdinalIgnoreCase))throw new IOException("Git belongs to a parent folder.");
                var commit=Run("rev-parse","--short","HEAD");
                var branch=Run("branch","--show-current");var status=Run("status","--porcelain","--untracked-files=normal");
                git=new{available=true,branch=branch.Length==0?"Detached HEAD":branch,commit,changes=status.Length==0?0:status.Split('\n').Length,message=Run("log","-1","--format=%s")};
            } catch(Exception e) {git=new{available=false,message="Git unavailable or no committed repository: "+e.Message};}
            GitCache[root]=(DateTime.UtcNow,git);
        }
        return new{name,version,engine,mode,error,git,dependenciesInstalled=Directory.Exists(Path.Combine(root,"node_modules")),appEngine=ProjectCreation.EngineVersion};
    }
}
