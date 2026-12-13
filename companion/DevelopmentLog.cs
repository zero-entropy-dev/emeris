using System.Text.Json;

namespace Emeris.Companion;

internal record DailyFile(string Path,string Section,bool Inferred,bool Present);
internal record WorkDay(string Day,DailyFile[] Files);
internal record DevelopmentLog(WorkDay[] Entries,string? Notice);
internal record Observations(Dictionary<string,string> Hashes,Dictionary<DateOnly,Dictionary<string,bool>> Days);

// A local history of paths, independent of checkpoint selection. Never copy file contents.
internal sealed class ActivityTracker
{
    Observations history=new(new(),new());
    bool loaded;
    string? error;
    DateOnly lastDay;
    string? revision;
    internal void Observe(ProjectStore project,bool readOnly=false)
    {
        var today=DateOnly.FromDateTime(DateTime.Now);
        var current=ProjectFiles.Revision(project);
        if(revision==current && lastDay==today)return;
        var path=Path.Combine(project.Data,"daily-files.json");
        try{
            if(!loaded && File.Exists(path)){
                history=JsonSerializer.Deserialize<Observations>(File.ReadAllBytes(path))??throw new JsonException();
                if(history.Hashes==null||history.Days==null||history.Days.Values.Any(d=>d==null))throw new JsonException();
            }
            var previous=history.Hashes;
            var days=history.Days.Where(p=>p.Key>=today.AddDays(-89)).ToDictionary(p=>p.Key,p=>new Dictionary<string,bool>(p.Value));
            void Record(DateOnly day,string file,bool inferred){
                if(day<today.AddDays(-89)||day>today)return;
                if(!days.TryGetValue(day,out var entries))days[day]=entries=new();
                entries[file]=inferred && entries.GetValueOrDefault(file,true);
            }
            var hashes=new Dictionary<string,string>();
            foreach(var (file,stamp) in project.Current){
                hashes[file]=stamp.Hash;
                if(previous.GetValueOrDefault(file)==stamp.Hash)continue;
                var day=loaded?today:DateOnly.FromDateTime(File.GetLastWriteTime(project.SafePath(file)));
                Record(day,file,!loaded);
            }
            // A disappearance while closed cannot be dated reliably.
            if(loaded)foreach(var file in previous.Keys.Except(hashes.Keys))Record(today,file,false);
            var next=new Observations(hashes,days);
            if(!readOnly && (previous.Count!=hashes.Count || hashes.Any(p=>previous.GetValueOrDefault(p.Key)!=p.Value)||days.Count!=history.Days.Count)){
                var temp=path+".tmp";
                File.WriteAllBytes(temp,JsonSerializer.SerializeToUtf8Bytes(next));
                File.Move(temp,path,true);
            }
            history=next;loaded=true;lastDay=today;revision=current;error=null;
        }catch(Exception e) when(e is IOException or UnauthorizedAccessException or JsonException){
            error="Activity history unavailable. Project files are unaffected.";
        }
    }

    internal DevelopmentLog Report(ProjectFile[] files){
        var current=files.ToDictionary(f=>f.Path,f=>f.Section);
        var today=DateOnly.FromDateTime(DateTime.Now);
        var entries=Enumerable.Range(-27,28).Select(offset=>{
            var day=today.AddDays(offset);
            var rows=history.Days.GetValueOrDefault(day)??new();
            return new WorkDay(day.ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture),
                rows.OrderBy(p=>p.Value).ThenBy(p=>p.Key).Select(p=>new DailyFile(p.Key,current.GetValueOrDefault(p.Key,"Removed"),p.Value,current.ContainsKey(p.Key))).ToArray());
        }).ToArray();
        return new(entries,error);
    }
}
