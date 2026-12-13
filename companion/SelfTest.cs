namespace Emeris.Companion;

internal static class SelfTest
{
    static void Assert(bool condition,string message) { if(!condition)throw new Exception(message); }
    static void Refuses(Action action,string message) { try { action(); } catch(IOException) { return; } throw new Exception(message); }
    internal static int CheckProject(string root)
    {
        var temp=Path.Combine(Path.GetTempPath(),"emeris-project-check-"+Guid.NewGuid().ToString("N"));
        try { var store=new ProjectStore(root,temp);Console.WriteLine($"Project scan OK: {store.Current.Count} files, {store.Current.Values.Sum(f=>f.Size)} bytes; initial checkpoint and exact comparisons available.");return 0; }
        catch(Exception e) { Console.Error.WriteLine(e);return 1; }
        finally { if(Directory.Exists(temp))Directory.Delete(temp,true); }
    }
    internal static int Run()
    {
        var temp=Path.Combine(Path.GetTempPath(),"emeris-companion-check-"+Guid.NewGuid().ToString("N"));
        try {
            var root=Path.Combine(temp,"project");Directory.CreateDirectory(root);
            File.WriteAllText(Path.Combine(root,"package.json"),"{\"scripts\":{\"build\":\"exit 0\"}}");
            Directory.CreateDirectory(Path.Combine(root,"src"));
            var file=Path.Combine(root,"src/test.ts");File.WriteAllText(file,"one\ntwo\nthree\n");
            File.WriteAllBytes(Path.Combine(root,"art.bin"),[0,1,2]);
            Directory.CreateDirectory(Path.Combine(root,"node_modules"));File.WriteAllText(Path.Combine(root,"node_modules/ignored"),"ignored");
            File.WriteAllText(Path.Combine(root,".env"),"excluded");
            var data=Path.Combine(temp,"data");var store=new ProjectStore(root,data);
            var original=store.Baseline.Id;
            Assert(store.Current.Count==3 && store.Changes().Count==0,"Initial scope and clean baseline");
            File.WriteAllText(file,"one\nchanged\nthree\n");File.WriteAllText(Path.Combine(root,"new.txt"),"added");File.Delete(Path.Combine(root,"art.bin"));
            store.Refresh();Assert(store.Changes().Count==3,"Detect modified, added and deleted files");
            var review=store.Review("src/test.ts");Assert(review.Lines.Any(l=>l.Kind=="removed"&&l.Text=="two")&&review.Lines.Any(l=>l.Kind=="added"&&l.Text=="changed"),"Real line differences");
            File.WriteAllText(file,"concurrent edit");Refuses(()=>store.Restore(review.Path,review.ExpectedHash,original),"Stale review must not overwrite external edits");
            review=store.Review("src/test.ts");store.Restore(review.Path,review.ExpectedHash,original);
            Assert(File.ReadAllText(file)=="one\ntwo\nthree\n","Exact file restore");
            var recovery=store.Checkpoints.First(c=>c.Name.StartsWith("Before restoring"));store.Select(recovery.Id);
            var saved=store.Review("src/test.ts");Assert(saved.Lines.Any(l=>l.Text=="concurrent edit"),"Recovery retains discarded contents");
            store.Select(original);var added=store.Review("new.txt");Assert(!added.BeforeExists,"Added-file deletion is explicit");store.Restore("new.txt",added.ExpectedHash,original);Assert(!File.Exists(Path.Combine(root,"new.txt")),"Restore removes only the reviewed added file");
            var binary=store.Review("art.bin");Assert(binary.Binary&&binary.BeforeSize==3,"Binary review and deleted content");store.Restore("art.bin",null,original);Assert(File.ReadAllBytes(Path.Combine(root,"art.bin")).SequenceEqual(new byte[]{0,1,2}),"Exact binary recovery");
            Refuses(()=>store.Review("../escape"),"Traversal must fail");Refuses(()=>store.Review(".env"),"Secret path must fail");Refuses(()=>store.Review("src/../../escape"),"Nested traversal must fail");
            var checkpoint=store.Save("Manual checkpoint");Assert(store.Changes().Count==0,"Saving establishes new comparison");
            var reopened=new ProjectStore(root,data);Assert(reopened.Baseline.Id==checkpoint.Id,"Checkpoint survives restart");
            Refuses(()=>reopened.Restore("src/test.ts",reopened.Review("src/test.ts").ExpectedHash,original),"Changed baseline must refuse restore");
            File.WriteAllText(file,"changed again");store.Refresh();var snap=store.Save("Integrity check");
            File.WriteAllText(Path.Combine(store.Data,"blobs",snap.Files["src/test.ts"].Hash),"tampered");Refuses(()=>store.Review("src/test.ts"),"Damaged backup must fail integrity");
            using(var large=File.Create(Path.Combine(root,"too-large.bin")))large.SetLength(16*1024*1024+1);
            Refuses(store.Refresh,"Oversize scope must fail rather than silently omit files");
            File.Delete(Path.Combine(root,"too-large.bin"));
            // Launch only harmless fixtures, never the app, a game, Vite or a browser.
            var start = new System.Diagnostics.ProcessStartInfo("node") {UseShellExecute=false,CreateNoWindow=true};
            start.ArgumentList.Add("-e");start.ArgumentList.Add("setInterval(()=>{},1000)");
            using(var outside=System.Diagnostics.Process.Start(start)!) {
                try {
                    using var task=new OwnedTask();
                    task.Start(root,"Build");
                    var until=DateTime.UtcNow.AddSeconds(15);
                    while(task.Running&&DateTime.UtcNow<until)Thread.Sleep(50);
                    Assert(!task.Running&&task.ExitCode==0,"Successful build reports completion");
                    File.WriteAllText(Path.Combine(root,"package.json"),"{\"scripts\":{\"build\":\"exit 7\"}}");
                    task.Start(root,"Build");until=DateTime.UtcNow.AddSeconds(15);
                    while(task.Running&&DateTime.UtcNow<until)Thread.Sleep(50);
                    Assert(!task.Running&&task.ExitCode==7,"Failed build preserves its exit status");
                    File.WriteAllText(Path.Combine(root,"package.json"),"{\"scripts\":{\"build\":\"node -e \\\"console.log('owned-child-ready');setInterval(()=>{},1000)\\\"\"}}");
                    task.Start(root,"Build");until=DateTime.UtcNow.AddSeconds(15);
                    while(!task.Logs.Any(l=>l=="owned-child-ready")&&task.Running&&DateTime.UtcNow<until)Thread.Sleep(50);
                    Assert(task.Logs.Any(l=>l=="owned-child-ready"),"Owned descendant fixture started");
                    task.Stop();until=DateTime.UtcNow.AddSeconds(5);
                    while(task.Running&&DateTime.UtcNow<until)Thread.Sleep(50);
                    Assert(!task.Running&&!outside.HasExited,"Stop closes owned descendants and leaves unrelated processes alive");
                } finally { if(!outside.HasExited){outside.Kill(true);outside.WaitForExit();} }
            }
            Console.WriteLine("companion self-test OK: scope, external edits, real diffs, exact text/binary restore, recovery, conflicts, persistence, integrity, limits, build failures and process ownership");
            return 0;
        } catch(Exception e) { Console.Error.WriteLine(e);return 1; }
        finally { if(Directory.Exists(temp))Directory.Delete(temp,true); }
    }
}
