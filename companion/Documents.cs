using System.Text;
using System.Text.RegularExpressions;

namespace Emeris.Companion;

internal static class Documents
{
    const int Limit=512*1024;
    static readonly UTF8Encoding Utf8=new(false,true);
    static string Check(ProjectStore project,string path)
    {
        if(path.Length>240 || path.Any(char.IsControl) || path.Contains('\\') ||
           path.Split('/').Any(part=>part.Length==0 || part.StartsWith('.') || part.Trim()!=part ||
             part.EndsWith('.') || part.IndexOfAny(Path.GetInvalidFileNameChars())>=0 ||
             Regex.IsMatch(part,@"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)",RegexOptions.IgnoreCase)) ||
           !Regex.IsMatch(path,@"\.mdx?$",RegexOptions.IgnoreCase))
            throw new IOException("Use a project-relative Markdown path such as docs/notes.md.");
        return project.SafePath(path);
    }

    internal static FileContents Save(ProjectStore project,string path,string expected,string text)
    {
        string full=Check(project,path);
        bool create=expected.Length==0;
        if(text.Contains('\0')||text.Length>Limit)throw new IOException("Use plain UTF-8 text up to 512 KiB.");
        project.Refresh();
        var stamp=project.Current.GetValueOrDefault(path);
        if(create && (stamp!=null||File.Exists(full)))throw new IOException("That document already exists. Choose a new name.");
        if(!create && (stamp?.Hash!=expected||stamp.Size>Limit))throw new IOException("Document changed or moved. Your draft is still here. Save a copy or reload.");
        byte[] old=create?[]:File.ReadAllBytes(full);
        if(!create && (ProjectStore.Hash(old)!=expected||old.Contains((byte)0)))throw new IOException("File changed or is binary. Save a copy.");
        var original=Utf8.GetString(old);
        text=text.ReplaceLineEndings(original.Contains("\r\n")?"\r\n":"\n");
        byte[] bytes=Utf8.GetBytes((original.StartsWith('\uFEFF')?"\uFEFF":"")+text);
        if(bytes.Length>Limit || (create && project.Current.Count>=12000) ||
           project.Current.Values.Sum(f=>f.Size)-old.Length+bytes.Length>128L*1024*1024)
            throw new IOException("Document exceeds the editor or project size limit.");
        var parent=Path.GetDirectoryName(full)!;
        Directory.CreateDirectory(parent);
        Check(project,path);
        var temp=Path.Combine(parent,".emeris-"+Guid.NewGuid().ToString("N")+".tmp");
        try{
            using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                output.Write(bytes);output.Flush(true);
            }
            Check(project,path);
            if(!create && ProjectStore.Hash(File.ReadAllBytes(full))!=expected)
                throw new IOException("Another editor changed the document. Save a copy.");
            try{File.Move(temp,full,!create);}
            catch(UnauthorizedAccessException error){
                throw new IOException("Windows blocked the save. Check file permissions or close other editors, then retry or save a copy.",error);
            }
        }finally{if(File.Exists(temp))File.Delete(temp);}
        project.Refresh();
        return ProjectFiles.Read(project,path);
    }

    internal static object Search(ProjectStore project,string query){
        var matches=new List<object>();
        var skipped=0;
        foreach(var file in ProjectFiles.Catalog(project).Where(f=>f.Section=="Docs")){
            if(file.Size>Limit){skipped++;continue;}
            try{
                var doc=ProjectFiles.Read(project,file.Path);
                if(doc.Binary||doc.Truncated){skipped++;continue;}
                var pos=doc.Content.IndexOf(query,StringComparison.OrdinalIgnoreCase);
                if(pos<0)continue;
                var start=Math.Max(0,pos-28);
                matches.Add(new{file.Path,snippet=doc.Content.Substring(start,Math.Min(doc.Content.Length-start,110)).ReplaceLineEndings(" ")});
            }catch(IOException){skipped++;}
        }
        return new{matches,skipped};
    }
}
