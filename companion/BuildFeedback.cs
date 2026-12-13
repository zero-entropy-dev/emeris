namespace Emeris.Companion;

internal record TaskReport(string Stage,double Seconds,string Outcome,string[] Lines);
internal sealed class BuildFeedback(string kind,string root,string command)
{
    internal string? Destination {get;set;}
    readonly DateTime started=DateTime.UtcNow;
    readonly object sync=new();
    string stage=kind is "Build" or "Release" ? "Checking code / starting build" : kind=="Checks" ? "Running automated checks" : kind=="Install" ? "Installing dependencies" : "Game running";
    int phase,warnings;
    TaskReport? final;
    internal void Observe(string line)
    {
        lock(sync) {
            if(line.Contains("(!)")||line.Contains("warning",StringComparison.OrdinalIgnoreCase))warnings++;
            if(line=="Preparing project libraries…"){stage="Preparing project libraries";return;}
            if(line=="Project libraries ready."){stage=kind=="Play"?"Game running":"Starting project command";return;}
            if(kind=="Release"&&line.StartsWith("Release stage: ")){stage=line[15..];return;}
            if(kind is not ("Build" or "Release"))return;
            if(line.Contains("transforming…")||line.Contains("transforming...")||line.Contains("modules transformed")) {if(phase<1){phase=1;stage="Bundling game code";}}
            if(line.Contains("rendering chunks")||line.Contains("computing gzip size")){phase=2;stage="Writing production web files";}
            if(line.Contains("built in")){phase=3;stage="Finishing build";}
        }
    }
    internal TaskReport Read(bool running,int? exitCode,bool stopped)
    {
        lock(sync) {
            if(running)return new(stage,Math.Round((DateTime.UtcNow-started).TotalSeconds,1),"running",[]);
            if(final is not null)return final;
            var seconds=Math.Round((DateTime.UtcNow-started).TotalSeconds,1);
            var lines=new List<string>{"Command: "+command,"Time: "+seconds.ToString("0.0")+" s"};
            var outcome=stopped?"stopped":exitCode==0?"success":"failed";
            lines.Add(stopped?"Stopped by you. Output may be incomplete.":"Exit code: "+(exitCode?.ToString()??"unavailable"));
            if(kind=="Release") {
                if(outcome=="success"&&Destination is not null&&File.Exists(Path.Combine(Destination,"BUILD-REPORT.json"))) {
                    try {
                    using var doc=System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(Destination,"BUILD-REPORT.json")));var p=doc.RootElement;
                    lines.Add("Windows release: "+p.GetProperty("title").GetString()+" · "+p.GetProperty("version").GetString());
                    lines.Add("Folder: "+Destination);lines.Add($"Total: {p.GetProperty("bytes").GetInt64()/1048576d:N1} MiB · {p.GetProperty("files").GetInt32():N0} files");
                    lines.Add("Included: game, .NET and fixed WebView2. No player runtime downloads.");
                    lines.Add("Keep the whole folder together. Open the named game executable to play.");
                    lines.Add("Clean-machine graphics, audio and startup: awaiting your play test. Automated gameplay checks: use Check separately.");
                    } catch(Exception e){outcome="failed";lines.Add("Release report could not be verified: "+e.Message);}
                } else {if(outcome=="success")outcome="failed";lines.Add("No completed Windows release confirmed. A stopped export may leave an incomplete folder; it is never reused.");}
            }
            if(kind=="Build") {
                if(outcome=="success") {
                    try {
                        var dist=Path.Combine(root,"dist");var entry=Path.Combine(dist,"index.html");
                        if(File.Exists(entry)&&File.GetLastWriteTimeUtc(entry)>=started.AddSeconds(-1)) {
                            var files=Directory.EnumerateFiles(dist,"*",new EnumerationOptions{RecurseSubdirectories=true,AttributesToSkip=FileAttributes.ReparsePoint,MaxRecursionDepth=32}).Take(10001).ToArray();
                            var bytes=files.Sum(p=>new FileInfo(p).Length);
                            lines.Add("Output: Web game — HTML, JavaScript and assets");lines.Add("Folder: "+dist);
                            lines.Add(files.Length>10000?"File count exceeds report limit.":$"Files present: {files.Length:N0} · Total size: {bytes/1024d:N1} KB");
                        } else lines.Add("Command succeeded; a fresh dist/index.html was not detected. No web output has been verified.");
                    } catch(Exception e){lines.Add("Output inspection unavailable: "+e.Message);}
                } else lines.Add("No successful new build is confirmed. Any existing dist files may be from an earlier build.");
                lines.Add("Windows executable / installer: Not created by this action");
                lines.Add("Gameplay tests: Use Check separately");
            }
            if(warnings>0)lines.Add("Warning messages observed: "+warnings+" — see Activity for details.");
            if(outcome=="failed")lines.Add("Open Activity for the reported errors.");
            return final=new(outcome=="success"?kind+" completed":outcome=="stopped"?kind+" stopped":kind+" failed",seconds,outcome,lines.ToArray());
        }
    }
}

internal static class BuildFeedbackTests
{
    internal static int Run()
    {
        var root=Path.Combine(Path.GetTempPath(),"emeris-build-feedback-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);
        try {
            var feedback=new BuildFeedback("Build",root,"npm run build");feedback.Observe("transforming...");
            if(feedback.Read(true,null,false).Stage!="Bundling game code")throw new Exception("Observed build stage missing");
            feedback.Observe("rendering chunks...");if(feedback.Read(true,null,false).Stage!="Writing production web files")throw new Exception("Write stage missing");
            Directory.CreateDirectory(Path.Combine(root,"dist"));File.WriteAllText(Path.Combine(root,"dist/index.html"),"test");feedback.Observe("(!) a warning");
            var report=feedback.Read(false,0,false);
            if(!report.Lines.Any(l=>l.StartsWith("Output: Web game"))||!report.Lines.Any(l=>l.Contains("Warning messages")))throw new Exception("Successful build report missing output or warnings");
            var failed=new BuildFeedback("Build",root,"npm run build").Read(false,1,false);
            if(failed.Lines.Any(l=>l.StartsWith("Output: Web game")))throw new Exception("Failed build claimed stale output");
            var stopped=new BuildFeedback("Build",root,"npm run build").Read(false,0,true);if(stopped.Outcome!="stopped")throw new Exception("Stopped task reported success");
            File.SetLastWriteTimeUtc(Path.Combine(root,"dist/index.html"),DateTime.UtcNow.AddDays(-1));
            if(new BuildFeedback("Build",root,"custom").Read(false,0,false).Lines.Any(l=>l.StartsWith("Output: Web game")))throw new Exception("Stale output claimed fresh");
            var missing=new BuildFeedback("Release",root,"Create Windows Release");missing.Destination=Path.Combine(root,"missing");if(missing.Read(false,0,false).Outcome!="failed")throw new Exception("Unverified release reported success");
            var release=new BuildFeedback("Release",root,"Create Windows Release");release.Destination=root;release.Observe("Release stage: Copying bundled WebView2");if(release.Read(true,null,false).Stage!="Copying bundled WebView2")throw new Exception("Release copy stage missing");
            File.WriteAllText(Path.Combine(root,"BUILD-REPORT.json"),"{\"title\":\"Fixture\",\"version\":\"1.0.0\",\"bytes\":1024,\"files\":4}");
            if(!release.Read(false,0,false).Lines.Any(l=>l.Contains("Fixture")))throw new Exception("Release summary missing");
            File.WriteAllText(Path.Combine(root,"BUILD-REPORT.json"),"broken");var corrupt=new BuildFeedback("Release",root,"Create Windows Release"){Destination=root};if(corrupt.Read(false,0,false).Outcome!="failed")throw new Exception("Corrupt report accepted");
            Console.WriteLine("build feedback tests OK: observed stages, fresh output, warnings, failures, cancellation and stale output");return 0;
        } catch(Exception e){Console.Error.WriteLine(e);return 1;}
        finally{Directory.Delete(root,true);}
    }
}
