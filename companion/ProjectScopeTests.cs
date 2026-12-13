namespace Emeris.Companion;

internal static class ProjectScopeTests
{
    static void Assert(bool value,string message){if(!value)throw new Exception(message);}
    static void Refuses(Action action){try{action();}catch(IOException){return;}throw new Exception("Excluded output path was accepted");}
    internal static int Run(){
        var home=Path.Combine(Path.GetTempPath(),"emeris-scope-"+Guid.NewGuid().ToString("N"));
        try{
            var root=Path.Combine(home,"framework");
            void Text(string path,string value="fixture"){var full=Path.Combine(root,path);Directory.CreateDirectory(Path.GetDirectoryName(full)!);File.WriteAllText(full,value);}
            void Large(string path){var full=Path.Combine(root,path);Directory.CreateDirectory(Path.GetDirectoryName(full)!);using var f=File.Create(full);f.SetLength(20*1024*1024);}
            Text("package.json","{\"name\":\"emeris\"}");Text("src/sim/spine.ts");Text("companion/Companion.csproj");Text("scripts/build-companion.mjs");
            Text("ENGINE.md","# Framework");Text("src/app/game.ts");Text("templates/blank/app/main.ts");Text("companion/ui/app.js");
            Large("app/version/WebView2/runtime.dll");Large("shell/bundled/runtime.dll");Large("retired/quick-start/archive.exe");
            var store=new ProjectStore(root,Path.Combine(home,"checkpoints"));
            Assert(store.Current.Count==8,"Unexpected framework scope");
            Assert(store.Current.ContainsKey("companion/ui/app.js")&&store.Current.ContainsKey("src/app/game.ts")&&store.Current.ContainsKey("templates/blank/app/main.ts"),"Genuine source hidden");
            foreach(var path in new[]{"app/version/WebView2/runtime.dll","app/new-output.dll","shell/bundled/runtime.dll","retired/quick-start/archive.exe"}){Refuses(()=>store.SafePath(path));Refuses(()=>store.Review(path));Refuses(()=>store.Restore(path,null,store.Baseline.Id));}
            Text("ENGINE.md","# Updated");store.Refresh();var review=store.Review("ENGINE.md");store.Restore(review.Path,review.ExpectedHash,store.Baseline.Id);
            Assert(File.ReadAllText(Path.Combine(root,"ENGINE.md"))=="# Framework","Framework document restore failed");
            Assert(new ProjectStore(root,Path.Combine(home,"checkpoints")).Current.Count==8,"Reopened framework scope changed");
            var game=Path.Combine(home,"game");Directory.CreateDirectory(Path.Combine(game,"app"));File.WriteAllText(Path.Combine(game,"package.json"),"{\"name\":\"emeris\"}");File.WriteAllText(Path.Combine(game,"app/main.ts"),"real source");
            var ordinary=new ProjectStore(game,Path.Combine(home,"ordinary-checkpoints"));Assert(ordinary.Current.ContainsKey("app/main.ts"),"An ordinary app source folder was excluded");
            using(var f=File.Create(Path.Combine(game,"app/oversized.bin")))f.SetLength(20*1024*1024);
            Refuses(ordinary.Refresh);Refuses(()=>new ProjectStore(game,Path.Combine(home,"new-checkpoints")));
            Console.WriteLine("Framework scope OK: large outputs excluded, genuine app source retained, guards enforced, documents checkpoint/restore and ordinary limits unchanged");return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}finally{if(Directory.Exists(home))Directory.Delete(home,true);}
    }
}
