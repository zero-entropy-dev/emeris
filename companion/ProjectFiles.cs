using System.Text;
namespace Emeris.Companion;
internal record ProjectFile(string Path,long Size,string Section,string Role,string Hash);
internal record FileContents(string Path,long Size,string Content,bool Truncated,bool Binary,string? Hash=null);
internal static class ProjectFiles
{
    static readonly HashSet<string> Code=new(StringComparer.OrdinalIgnoreCase){".ts",".tsx",".js",".mjs",".cjs",".cs",".css",".html",".json",".ps1",".cmd",".csproj",".yaml",".yml",".toml",".glsl",".wgsl"};
    internal static string Role(string path) {
        var p=path.ToLowerInvariant();var name=System.IO.Path.GetFileName(p);
        if(p=="package.json")return "Project commands & version";
        if(name=="main.ts"||name=="main.js"||name=="program.cs")return "Application entry";
        if(name=="run.mjs")return "Game launch";
        if(p.Contains("/sim/")&&name=="world.ts")return "World state";
        if(p.Contains("/sim/")&&name=="step.ts")return "World tick";
        if(name=="renderer.ts"||name=="style.ts")return "Rendering & appearance";
        if(name.StartsWith("vite.config"))return "Build configuration";
        if(name=="readme.md")return "Start here";
        if(name=="engine.md")return "Architecture";
        if(name=="product.md")return "Current behaviour";
        if(name=="roadmap.md")return "Next steps";
        if(name=="design.md")return "Design contract";
        if(name=="classes.md")return "Combat & builds";
        if(name=="game_context.md"||name=="game.md")return "Game direction & state";
        return "";
    }
    internal static string Revision(ProjectStore project)=>ProjectStore.Hash(Encoding.UTF8.GetBytes(string.Join("\n",project.Current.OrderBy(p=>p.Key,StringComparer.OrdinalIgnoreCase).Select(p=>p.Key+":"+p.Value.Hash))));
    internal static ProjectFile[] Catalog(ProjectStore project)=>project.Current.Select(pair=> {
        var ext=System.IO.Path.GetExtension(pair.Key);
        if(ext.ToLowerInvariant() is ".gd" or ".gdshader" or ".py" or ".lua" or ".luau" or ".rs" or ".cpp" or ".h" or ".jsx")return new ProjectFile(pair.Key,pair.Value.Size,"Code",Role(pair.Key),pair.Value.Hash);
        return new ProjectFile(pair.Key,pair.Value.Size,ext.Equals(".md",StringComparison.OrdinalIgnoreCase)||ext.Equals(".mdx",StringComparison.OrdinalIgnoreCase)?"Docs":Code.Contains(ext)?"Code":"Assets & other",Role(pair.Key),pair.Value.Hash);
    }).OrderBy(f=>f.Path,StringComparer.OrdinalIgnoreCase).ToArray();
    internal static FileContents Read(ProjectStore project,string path) {
        if(!project.Current.ContainsKey(path))throw new IOException("Choose a file in the project list. Refresh if it was just added.");
        var full=project.SafePath(path);
        using var stream=new FileStream(full,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
        const int limit=512*1024;var size=stream.Length;var bytes=new byte[(int)Math.Min(size,limit)];var read=stream.ReadAtLeast(bytes,bytes.Length,false);
        var binary=bytes.AsSpan(0,read).Contains((byte)0);
        string text;
        try{var decoder=new UTF8Encoding(false,true).GetDecoder();var chars=new char[read];var count=decoder.GetChars(bytes,0,read,chars,0,size<=limit);text=new string(chars,0,count).TrimStart('\uFEFF');}catch(DecoderFallbackException){binary=true;text="";}
        return new(path,size,binary?"Binary file - text preview unavailable.":text,size>limit,binary,
            binary||size>limit||read!=size?null:ProjectStore.Hash(bytes));
    }
}

internal static class ProjectFilesTests
{
    internal static int Run(){
        var home=Path.Combine(Path.GetTempPath(),"emeris-files-"+Guid.NewGuid().ToString("N"));
        try{
            var root=Path.Combine(home,"project");Directory.CreateDirectory(Path.Combine(root,"src"));Directory.CreateDirectory(Path.Combine(root,"docs"));
            File.WriteAllText(Path.Combine(root,"package.json"),"{}");File.WriteAllText(Path.Combine(root,"src/main.ts"),"<script>literal code</script>");
            File.WriteAllText(Path.Combine(root,"docs/roadmap.md"),"# Next steps");File.WriteAllText(Path.Combine(root,".env"),"secret");File.WriteAllBytes(Path.Combine(root,"image.bin"),[0,1,2]);
            File.WriteAllText(Path.Combine(root,"long.ts"),new string('x',524287)+"é tail");
            var store=new ProjectStore(root,Path.Combine(home,"data"));var files=ProjectFiles.Catalog(store);
            if(files.Any(f=>f.Path==".env")||!files.Any(f=>f.Path=="docs/roadmap.md"&&f.Section=="Docs")||!files.Any(f=>f.Path=="src/main.ts"&&f.Role=="Application entry"))throw new Exception("File grouping or scope incorrect");
            if(ProjectFiles.Read(store,"src/main.ts").Content!="<script>literal code</script>")throw new Exception("Source changed in preview");
            if(!ProjectFiles.Read(store,"image.bin").Binary)throw new Exception("Binary not detected");
            var large=ProjectFiles.Read(store,"long.ts");if(!large.Truncated||large.Binary)throw new Exception("Truncated UTF8 text misclassified");
            foreach(var path in new[]{".env","../escape","not-in-catalog.ts"}){try{ProjectFiles.Read(store,path);throw new Exception("Unsafe file accepted");}catch(IOException){}}
            var revision=ProjectFiles.Revision(store);store.Refresh();if(ProjectFiles.Revision(store)!=revision)throw new Exception("Unchanged scan changed revision");
            File.WriteAllText(Path.Combine(root,"src/main.ts"),"changed source");store.Refresh();if(ProjectFiles.Revision(store)==revision)throw new Exception("Content change failed to invalidate catalogue");
            revision=ProjectFiles.Revision(store);File.Delete(Path.Combine(root,"docs/roadmap.md"));store.Refresh();if(ProjectFiles.Revision(store)==revision||ProjectFiles.Catalog(store).Any(f=>f.Path=="docs/roadmap.md"))throw new Exception("Deleted document remained in catalogue");
            if(ProjectFiles.Catalog(store).Any(f=>f.Section=="Docs"))throw new Exception("Expected a project without documents");
            const string name="notes/Design ideas/Sea glass.md";
            var note=Documents.Save(store,name,"","# Sea glass\r\n\r\nBrackish water");
            if(note.Hash is null || note.Truncated || note.Binary)throw new Exception("New Markdown failed");
            var result=System.Text.Json.JsonSerializer.Serialize(Documents.Search(store,"BRACKISH"));
            if(!result.Contains(name))throw new Exception("Search missed arbitrary document");
            void Refuse(string path,string hash,string content="test"){
                try{Documents.Save(store,path,hash,content);}
                catch(IOException){return;}
                throw new Exception("Unexpected document write: "+path);
            }
            foreach(var path in new[]{name,"../escape.md","src/main.ts","dist/file.md",".git/notes.md","a.md:more.md","NUL.md"})Refuse(path,"");
            Refuse("large.md","",new string('x',524289));
            var location=store.SafePath(name);
            File.WriteAllText(location,"External\r\nedit",new UTF8Encoding(true));
            Refuse(name,note.Hash);
            if(File.ReadAllText(location)!="External\r\nedit")throw new Exception("External edit lost");
            var updated=Documents.Save(store,name,ProjectFiles.Read(store,name).Hash!,"New\nversion");
            if(!File.ReadAllBytes(location).AsSpan().StartsWith(Encoding.UTF8.Preamble)||updated.Content!="New\r\nversion")throw new Exception("BOM or line endings changed");
            // Windows permits the final read but blocks replacement while this handle is open.
            using(var held=new FileStream(location,FileMode.Open,FileAccess.Read,FileShare.Read))
                Refuse(name,updated.Hash!,"Interrupted");
            if(ProjectFiles.Read(store,name).Hash!=updated.Hash ||
                Directory.EnumerateFiles(Path.GetDirectoryName(location)!,".emeris-*.tmp").Any())
                throw new Exception("Interrupted save changed the document or left a staged file");
            File.Delete(location);Refuse(name,updated.Hash!);
            Console.WriteLine("Documents OK: empty project, new nested notes, search, conflicts, scope, size and UTF-8 preservation");
            Console.WriteLine("project files OK: separate docs/code/assets, roles, exact text, binary, bounded UTF8 and scoped reads");return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}finally{if(Directory.Exists(home))Directory.Delete(home,true);}
    }
}
