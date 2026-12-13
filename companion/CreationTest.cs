using System.IO.Compression;
using System.Text.Json.Nodes;
namespace Emeris.Companion;
internal static class CreationTest
{
    internal static int Run()
    {
        var root=Path.Combine(Path.GetTempPath(),"emeris-creation-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);
        try {
            var ports=new HashSet<int>();
            foreach(var kind in new[]{"blank","meadow"}) {
                var project=ProjectCreation.Create(root,"Test "+kind,kind);
                var package=JsonNode.Parse(File.ReadAllText(Path.Combine(project,"package.json")))!;
                var meta=JsonNode.Parse(File.ReadAllText(Path.Combine(project,".emeris/project.json")))!;
                if(meta["key"]?.ToString()!="test-"+kind || meta["title"]?.ToString()!="Test "+kind || !ports.Add(meta["port"]!.GetValue<int>()))throw new Exception("Project identity or port collision");
                if(File.Exists(Path.Combine(project,"PLAN.md"))||Directory.Exists(Path.Combine(project,"hub"))||package["scripts"]?["docs:check"]!=null)throw new Exception("Starter depends on engine workspace");
                if(package["version"]!.ToString()!="0.0.1"||!File.Exists(Path.Combine(project,"ENGINE.md"))||!File.Exists(Path.Combine(project,".emeris/project.json")))throw new Exception("Starter metadata missing");
                if(File.ReadAllText(Path.Combine(project,"scripts/run.mjs")).Contains("{{"))throw new Exception("Unresolved starter tokens");
                try{ProjectCreation.Create(root,"Test "+kind,kind);throw new Exception("Overwrote existing project");}catch(IOException){}
                var info=System.Text.Json.JsonSerializer.Serialize(ProjectInformation.Read(project));
                if(!info.Contains("Engine copied at creation"))throw new Exception("Engine provenance missing");
                var storage=Path.Combine(root,"local data");
                var opened=new ProjectStore(project,storage);
                var note=Documents.Save(opened,"notes/First session.md","","First draft");
                Documents.Save(opened,note.Path,note.Hash!,"Second draft");
                var reopened=new ProjectStore(project,storage);
                if(ProjectFiles.Read(reopened,note.Path).Content!="Second draft" ||
                   !reopened.Changes().Any(c=>c.Path==note.Path))
                    throw new Exception("Starter document did not survive reopening");
            }
            var linked=Path.Combine(root,"legacy");Directory.CreateDirectory(Path.Combine(linked,"src/sim"));
            var engine=Path.Combine(root,"engine");Directory.CreateDirectory(Path.Combine(engine,"src/sim"));
            File.WriteAllText(Path.Combine(engine,"src/sim/spine.ts"),"export const value=1;");
            File.WriteAllText(Path.Combine(engine,"package.json"),"{\"name\":\"emeris\",\"version\":\"9.1.0\"}");
            File.WriteAllText(Path.Combine(linked,"src/sim/world.ts"),"import { value } from '../../../engine/src/sim/spine';");
            if(ProjectInformation.EngineReference(linked).Version!="9.1.0")throw new Exception("Legacy shared import was not detected");
            File.WriteAllText(Path.Combine(engine,"package.json"),"{\"name\":\"emeris\",\"version\":\"9.2.0\"}");
            if(ProjectInformation.EngineReference(linked).Version!="9.2.0")throw new Exception("Linked version was cached as an old creation version");
            Directory.CreateDirectory(Path.Combine(linked,".emeris"));File.WriteAllText(Path.Combine(linked,".emeris/project.json"),"{\"engineMode\":\"copied\",\"engineVersion\":\"0.0.3\"}");
            if(ProjectInformation.EngineReference(linked).Version!="0.0.3")throw new Exception("Copied version must remain recorded");
            File.Delete(Path.Combine(linked,".emeris/project.json"));File.WriteAllText(Path.Combine(linked,"src/sim/world.ts"),"// import { value } from '../../../engine/src/sim/spine';");
            if(ProjectInformation.EngineReference(linked).Version!="Not recorded")throw new Exception("Commented imports must not infer an engine");
            foreach(var invalid in new[]{"../escape","con","name\";bad"})try{ProjectCreation.Create(root,invalid,"blank");throw new Exception("Accepted invalid name");}catch(IOException){}
            var archives=Path.Combine(root,"archives");Directory.CreateDirectory(archives);
            using(var zip=ZipFile.Open(Path.Combine(archives,"blank.zip"),ZipArchiveMode.Create)){using var writer=new StreamWriter(zip.CreateEntry("../escape.txt").Open());writer.Write("bad");}
            try{ProjectCreation.Create(root,"Safe","blank",archives);throw new Exception("Accepted traversal zip");}catch(IOException){}
            if(File.Exists(Path.Combine(root,"escape.txt"))||Directory.Exists(Path.Combine(root,"safe")))throw new Exception("Unsafe extraction changed target");
            Console.WriteLine("creation tests OK: both templates, version/provenance, independent scripts, existing-folder refusal, names and archive traversal");return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
        finally{Directory.Delete(root,true);}
    }
}
