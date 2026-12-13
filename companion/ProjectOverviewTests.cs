namespace Emeris.Companion;

internal static class ProjectOverviewTests
{
    static void Assert(bool condition,string message){if(!condition)throw new Exception(message);}
    internal static int Run()
    {
        var temporary=Path.Combine(Path.GetTempPath(),"emeris-overview-tests-"+Guid.NewGuid().ToString("N"));
        try
        {
            using(var stream=typeof(CompanionForm).Assembly.GetManifestResourceStream("DevTools.ico")!)
            using(var icon=new Icon(stream,32,32))Assert(icon.Width==32,"Embedded window icon");
            var order=Enumerable.Range(1,10).Select(i=>i.ToString()).ToList();
            var moved=CompanionForm.MoveProject(order,"10",-1);
            Assert(moved[8]=="10" && CompanionForm.MoveProject(moved,"10",1).SequenceEqual(order),"Stable project order beyond eight entries");
            try{CompanionForm.MoveProject(order,"1",-1);throw new Exception("Moved past first project");}catch(IOException){}
            var root=Path.Combine(temporary,"project");Directory.CreateDirectory(Path.Combine(root,"docs"));Directory.CreateDirectory(Path.Combine(root,"src/sim"));
            File.WriteAllText(Path.Combine(root,"package.json"),"{\"description\":\"Old scaffold\",\"scripts\":{\"dev\":\"node run.mjs\",\"smoke\":\"exit 0\"}}");
            File.WriteAllText(Path.Combine(root,"README.md"),"# A real project\n\nA grounded combat game.\n\n## Playable build\nThree classes are playable.\n\n| Feature | Current |\n|---|---|\n| Gear | Five slots |\n\n## Commands\nNever claim this is playable content.");
            File.WriteAllText(Path.Combine(root,"docs/design.md"),"# Design\n\n## Identity\nCommitted attacks.\n\n## Later\nSpeculative multiplayer.");
            File.WriteAllText(Path.Combine(root,"docs/roadmap.md"),"# Roadmap\n\n## Current proof\nOne level.\n\n## Next priorities\n| Priority | Deliver | Acceptance |\n|---|---|---|\n| Balance | Inspect losses | Preserve uncertainty |\n| Visuals | Improve readability | Director review |\n\n## Later\nMore worlds.");
            File.WriteAllText(Path.Combine(root,"src/sim/world.ts"),"export const world = {};");
            File.WriteAllText(Path.Combine(root,".env"),"excluded secret");
            var world=Path.Combine(root,"src/sim/world.ts");
            File.SetLastWriteTime(world,DateTime.Today.AddDays(-2).AddHours(12));
            var project=new ProjectStore(root,Path.Combine(temporary,"checkpoints"));
            var result=ProjectOverview.Read(project);
            Assert(result.History.Entries.Length==28 && result.Atlas.Length>0 && result.History.Entries[^3].Files.Any(f=>f.Path=="src/sim/world.ts" && f.Inferred),"Local dates and atlas without Git");
            Assert(result.Description=="A grounded combat game.","README takes precedence over scaffold description");
            Assert(result.Current?.Path=="README.md"&&result.Current.Heading=="Playable build"&&result.Current.Text=="Three classes are playable.","Current build comes from its actual source section");
            Assert(result.Current!.Table?.Rows.Length==1&&result.Current.Table.Rows[0][0]=="Gear","Current tables preserve real project data");
            Assert(result.Direction?.Text=="Committed attacks.","Later scope stays outside identity extract");
            Assert(result.Priorities?.Table?.Rows.Length==2&&result.Priorities.Table.Rows[0][0]=="Balance","Roadmap priorities preserve order and acceptance");
            Assert(!result.Priorities!.Text.Contains("More worlds"),"Later work does not masquerade as next work");
            Assert(result.Commands.Any(command=>command.Name=="smoke"&&command.Command=="exit 0"),"Declared commands remain literal");
            Assert(result.Areas.Sum(area=>area.Files)==project.Current.Count,"Area inventory covers scoped source");
            Assert(result.KeyFiles.Any(file=>file.Path=="src/sim/world.ts"&&file.Role=="World state"),"Key file links come from observed files");
            Assert(!result.Documents.Any(file=>file.Path==".env"),"Scope exclusions remain intact");
            var before=result.Revision;
            var original=project.Baseline.Id;
            var first=project.SimulationSources(original);
            Assert(first.Count==1 && first.ContainsKey("src/sim/world.ts"),"Only simulation TypeScript in scope");
            File.WriteAllText(Path.Combine(root,"src/sim/world.ts"),"changed");project.Refresh();result=ProjectOverview.Read(project);
            Assert(project.SimulationSources("")["src/sim/world.ts"]=="changed","Current simulation source");
            var second=project.Save("Next simulation").Id;
            Assert(project.SimulationSources(original)["src/sim/world.ts"]!=project.SimulationSources(second)["src/sim/world.ts"] &&
                project.Baseline.Id==second,"Historical comparison leaves the baseline intact");
            project.Select(original);
            try{project.SimulationSources("unknown");throw new Exception("Unknown checkpoint accepted");}catch(IOException){}
            Assert(result.Revision!=before&&result.Areas.Single(area=>area.Path=="src/sim").Changed==1,"Live source changes affect revision and area status");
            File.WriteAllText(world,"another edit");project.Refresh();
            project=new ProjectStore(root,Path.Combine(temporary,"checkpoints"));
            var today=ProjectOverview.Read(project).History.Entries[^1];
            Assert(!today.Files.Single(f=>f.Path=="src/sim/world.ts").Inferred,"Repeated edits survive restart as one observed file");
            File.Delete(Path.Combine(root,"docs/roadmap.md"));project.Refresh();result=ProjectOverview.Read(project);
            Assert(result.Priorities is null,"Removed roadmap cannot retain stale priorities");
            File.WriteAllText(Path.Combine(root,"ROADMAP.md"),"# Vision\n\nLong term.");
            File.WriteAllText(Path.Combine(root,"PLAN.md"),"# Plan\n\n## Next work\nCheck saves.");
            project.Refresh();
            Assert(ProjectOverview.Read(project).Priorities is { Path: "PLAN.md", Text: "Check saves." },"Named work takes precedence over a roadmap introduction");
            File.WriteAllText(Path.Combine(root,"ROADMAP.md"),"# Roadmap\n\n## Next priorities\nReview controls.");
            project.Refresh();
            Assert(ProjectOverview.Read(project).Priorities?.Text=="Review controls.","Explicit roadmap priorities retain precedence");
            var tricky=ProjectOverview.Extract("test.md","# Test\n\n```\n## Next priorities\nFake\n```\n\n## Next priorities\nReal\n\n| A | B |\n|---|---|\n| one \\| two | three |",["Next priorities"]);
            Assert(tricky.Text=="Real"&&tricky.Table?.Rows[0][0]=="one | two","Code headings ignored and escaped table pipes retained");
            var bounded=ProjectOverview.Extract("test.md","# Test\n\n"+new string('x',3000),[]);
            Assert(bounded.Truncated&&bounded.Text.Length<2500,"Document excerpts are bounded");
            File.WriteAllText(Path.Combine(root,"package.json"),"invalid JSON");project.Refresh();result=ProjectOverview.Read(project);
            Assert(result.Warnings.Any(warning=>warning.Contains("package.json"))&&result.Commands.Length==0,"Malformed package is visible, not fabricated");

            var checks=new ProjectCheckResults(Path.Combine(temporary,"results"));
            var check=new ProjectCheckResult("one","r1",DateTime.UtcNow,DateTime.UtcNow,"success","Passed");
            checks.Add(root,check);checks.Add(root,check);
            Assert(checks.Read(root.ToUpperInvariant()).Length==1,"History survives reload, canonicalises root case and deduplicates IDs");
            Assert(checks.Read(Path.Combine(temporary,"other")).Length==0,"Check results are project-specific");
            for(int index=0;index<25;index++)checks.Add(root,check with{Id="result"+index,Outcome="failed"});
            Assert(checks.Read(root).Length==20&&checks.Read(root)[0].Id=="result24","Result retention is bounded and newest first");
            var saved=Directory.GetFiles(Path.Combine(temporary,"results"),"*.json").Single();File.WriteAllText(saved,"corrupt");
            try{checks.Add(root,check);throw new Exception("Corrupt history was replaced");}catch(IOException){}
            Assert(File.ReadAllText(saved)=="corrupt","Corrupt results are preserved");
            Console.WriteLine("Project overview checks OK: actual document sections/tables, provenance, scoped source map, live revisions, deletion, malformed input, bounded excerpts and isolated check history.");return 0;
        }
        catch(Exception e){Console.Error.WriteLine(e);return 1;}
        finally{if(Directory.Exists(temporary))Directory.Delete(temporary,true);}
    }
}
