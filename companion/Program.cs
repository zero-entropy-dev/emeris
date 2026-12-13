using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Text.Json;

namespace Emeris.Companion;

internal static class Program
{
    [STAThread] static int Main(string[] args)
    {
        if(args.Contains("--self-test")) return SelfTest.Run()==0 && ProjectScopeTests.Run()==0 && ProjectFilesTests.Run()==0 && BuildFeedbackTests.Run()==0 && ProjectOverviewTests.Run()==0 ? CreationTest.Run() : 1;
        if((args.Length==2 && args[0]=="--overview-project")||(args.Length==3 && args[0]=="--search-documents")){
            try{
                var project=new ProjectStore(args[1],Path.GetTempPath(),inspectOnly:true);
                object output=args.Length==2?ProjectOverview.Read(project):Documents.Search(project,args[2]);
                Console.WriteLine(JsonSerializer.Serialize(output,ProjectOverview.Json));return 0;
            }catch(Exception failure){Console.Error.WriteLine(failure.Message);return 1;}
        }
        if(args.Length==2 && args[0]=="--check-project") return SelfTest.CheckProject(args[1]);
        if(args.Length==4 && args[0]=="--create-project") { try { Console.WriteLine(ProjectCreation.Create(args[1],args[2],args[3]));return 0; } catch(Exception e){Console.Error.WriteLine(e.Message);return 1;} }
        if(args.Length==2 && args[0]=="--project-info") { Console.WriteLine(JsonSerializer.Serialize(ProjectInformation.Read(args[1])));return 0; }
        if(args.Length==3 && args[0]=="--release-check") {using var t=new OwnedTask();t.Start(args[1],"Release",args[2]);var until=DateTime.UtcNow.AddMinutes(10);while(t.Running&&DateTime.UtcNow<until)Thread.Sleep(50);if(t.Running)t.Stop();Console.WriteLine(JsonSerializer.Serialize(t.Report));return t.ExitCode??1;}
        if(args.Length==2 && args[0]=="--build-report-check") { using var task=new OwnedTask();task.Start(args[1],"Build");var until=DateTime.UtcNow.AddMinutes(2);while(task.Running&&DateTime.UtcNow<until)Thread.Sleep(50);if(task.Running)task.Stop();Console.WriteLine(JsonSerializer.Serialize(task.Report));return task.ExitCode??1; }
        if(args.Contains("--runtime-check")||args.Contains("--installation-check")) {
            foreach(var file in new[]{"coreclr.dll","hostfxr.dll","WebView2/msedgewebview2.exe","Toolchain/node.exe","Toolchain/node_modules/npm/bin/npm-cli.js"})if(!File.Exists(Path.Combine(AppContext.BaseDirectory,file)))throw new IOException("Missing bundled runtime: "+file);
            Console.WriteLine("Bundled app verified: "+System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription+"; WebView2 "+CoreWebView2Environment.GetAvailableBrowserVersionString(Path.Combine(AppContext.BaseDirectory,"WebView2")));
            if(args.Contains("--installation-check")){
                foreach(var asset in new[]{"index.html","boot.js","resource.js","architecture.js","simulation-graph.js","vendor/typescript.js"})
                    if(!File.Exists(Path.Combine(AppContext.BaseDirectory,"ui",asset)))throw new IOException("Missing application file: "+asset);
                return CreationTest.Run();
            }
            return 0;
        }
        ApplicationConfiguration.Initialize();
        Application.Run(new CompanionForm(args.Length==2 && args[0]=="--project" ? args[1] : null));
        return 0;
    }
}

internal sealed class CompanionForm : Form
{
    readonly WebView2 web = new() { Dock=DockStyle.Fill };
    readonly OwnedTask task = new();
    readonly string storage = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Emeris","companion");
    readonly System.Windows.Forms.Timer timer = new() { Interval=2000 };
    readonly System.Windows.Forms.Timer taskTimer = new() { Interval=500 };
    readonly SemaphoreSlim gate = new(1);
    static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy=JsonNamingPolicy.CamelCase };
    ProjectStore? project;
    readonly List<string> recent = [];
    bool closing,editingDocument;
    readonly string? initial;
    string? scanError;
    string? releaseFolder;
    (string Root,string Revision,DateTime Started,string Id)? pendingCheck;
    (string Root,ProjectCheckResult Result)? unsavedCheck;
    string? checkError;
    ProjectCheckResults Results()=>new(Path.Combine(storage,"checks"));
    void CaptureCheckResult()
    {
        if(pendingCheck is not { } pending || task.Running)return;
        pendingCheck=null;
        var summary=task.Report?.Stage ?? "Check completed";
        var result=new ProjectCheckResult(pending.Id,pending.Revision,pending.Started,DateTime.UtcNow,task.Report?.Outcome=="stopped"||task.ExitCode is null?"stopped":task.ExitCode==0?"success":"failed",summary.Length>1200?summary[..1200]:summary);
        try { Results().Add(pending.Root,result);checkError=null;unsavedCheck=null; }
        catch(IOException e) { checkError=e.Message;unsavedCheck=(pending.Root,result); }
    }
    ProjectCheckResult[] CheckHistory(string root)
    {
        try { var saved=Results().Read(root);return unsavedCheck is { } pending&&pending.Root==root?new[]{pending.Result}.Concat(saved).Take(20).ToArray():saved; }
        catch(IOException e) { checkError=e.Message;return unsavedCheck is { } pending&&pending.Root==root?[pending.Result]:[]; }
    }
    static string ReleaseFolder(string root) {
        using var p=JsonDocument.Parse(File.ReadAllText(Path.Combine(root,"package.json")));
        var version=p.RootElement.TryGetProperty("version",out var v)?v.GetString()??"unversioned":"unversioned";
        var name=Path.GetFileName(root);
        var slug=System.Text.RegularExpressions.Regex.Replace(name+"-"+version,@"[^A-Za-z0-9._-]","-");
        var exports=Path.Combine(root,"exports");
        if(Directory.Exists(exports)&&(File.GetAttributes(exports)&FileAttributes.ReparsePoint)!=0)throw new IOException("Release output cannot be a linked folder.");
        return Path.Combine(exports,slug+"-Windows-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")[..6]);
    }
    void RequireRelease(){if(task.Kind=="Release"&&task.Report?.Outcome!="success")throw new IOException("Create a successful Windows release first.");if(releaseFolder is null||!File.Exists(Path.Combine(releaseFolder,"BUILD-REPORT.json")))throw new IOException("Create a successful Windows release first.");if(task.Running)throw new IOException("Stop the current task first.");}
    [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        if (SystemInformation.HighContrast || !OperatingSystem.IsWindowsVersionAtLeast(10, 0, 17763)) return;

        // Dev tools owns a separate native window from the hub.
        int SetFrame(int attribute, int value) =>
            DwmSetWindowAttribute(Handle, attribute, ref value, sizeof(int));
        if (SetFrame(20, 1) < 0) SetFrame(19, 1); // Older Windows 10 dark captions
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000)) return;
        var frame = ColorTranslator.ToWin32(BackColor);
        SetFrame(35, frame); // Caption
        SetFrame(34, frame); // Border
        SetFrame(36, ColorTranslator.ToWin32(Color.FromArgb(235, 232, 220)));
    }

    internal CompanionForm(string? initial)
    {
        this.initial=initial;
        BackColor=web.DefaultBackgroundColor=Color.FromArgb(14, 18, 22);
        using(var asset=typeof(CompanionForm).Assembly.GetManifestResourceStream("DevTools.ico")!)
        using(var mark=new Icon(asset,32,32))Icon=(Icon)mark.Clone();
        ShowIcon=true;
        Text="Emeris · " + ProjectCreation.EngineVersion; ClientSize=new(1280,840); MinimumSize=new(900,620);
        StartPosition=FormStartPosition.CenterScreen; Controls.Add(web);
        taskTimer.Tick += (_,_)=> { if(task.Kind!="Idle") Send(new{type="task",task=TaskState()}); };
        Shown += async (_,_)=>await Boot();
        timer.Tick += async (_,_)=> { if(project is null || !await gate.WaitAsync(0)) return; try { await Task.Run(project.Refresh); scanError=null; State(); } catch(Exception e) { scanError=e.Message; State(); } finally { gate.Release(); } };
        FormClosing += (_,e)=> {
            if(!closing && editingDocument && MessageBox.Show("Close and discard the open document draft?","Emeris",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){e.Cancel=true;return;}
            if(!closing && task.Running && MessageBox.Show("Stop the task started by Emeris and close the companion?","Close Emeris",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes) { e.Cancel=true;return; }
            closing=true; timer.Stop();taskTimer.Stop();task.Dispose();
        };
    }
    async Task Boot()
    {
        try {
            Directory.CreateDirectory(storage);
            var recentFile=Path.Combine(storage,"recent.json");
            if(File.Exists(recentFile)) try { recent.AddRange(JsonSerializer.Deserialize<List<string>>(File.ReadAllText(recentFile)) ?? []); } catch { }
            var bundled=Path.Combine(AppContext.BaseDirectory,"WebView2");
            var env=await CoreWebView2Environment.CreateAsync(Directory.Exists(bundled)?bundled:null,Path.Combine(storage,"webview"));
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("companion.emeris.local",Path.Combine(AppContext.BaseDirectory,"ui"),CoreWebView2HostResourceAccessKind.DenyCors);
            core.Settings.AreDefaultContextMenusEnabled=false;core.Settings.IsStatusBarEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.NavigationStarting += (_,e)=> { if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out var url) || url.Scheme!="https" || url.Host!="companion.emeris.local") e.Cancel=true; };
            core.NewWindowRequested += (_,e)=>e.Handled=true;
            core.WebMessageReceived += async (_,e)=>await Receive(e);
            core.Navigate("https://companion.emeris.local/index.html");
            timer.Start();taskTimer.Start();
        } catch(Exception e) { MessageBox.Show(e.Message,"Emeris could not start",MessageBoxButtons.OK,MessageBoxIcon.Error); Close(); }
    }
    void Send(object message) { if(!closing && web.CoreWebView2 is not null) web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(message,Json)); }
    object TaskState(){CaptureCheckResult();return new{task.Kind,running=task.Running,task.ExitCode,logs=task.Logs,report=task.Report,releaseAvailable=releaseFolder is not null&&File.Exists(Path.Combine(releaseFolder,"BUILD-REPORT.json"))&&!task.Running&&(task.Kind!="Release"||task.Report?.Outcome=="success")};}
    void State() { CaptureCheckResult();Send(new { type="state", app=new{version=ProjectCreation.EngineVersion}, project=project is null ? null : new { name=Path.GetFileName(project.Root),root=project.Root,baseline=new{project.Baseline.Id,project.Baseline.Name,project.Baseline.Created},changes=project.Changes(),files=project.Current.Count,contentRevision=ProjectFiles.Revision(project),lastScan=project.LastScan,checkpoints=project.Checkpoints.Select(c=>new{c.Id,c.Name,c.Created}),scanError,information=ProjectInformation.Read(project.Root),checks=CheckHistory(project.Root),checkError }, recent,task=TaskState() });}
    async Task Open(string root)
    {
        if(task.Running) throw new IOException("Stop the current task before switching projects.");
        var next=await Task.Run(()=>new ProjectStore(root,Path.Combine(storage,"checkpoints")));
        CaptureCheckResult();project=next;scanError=null;releaseFolder=null;checkError=null;
        if(!recent.Contains(next.Root,StringComparer.OrdinalIgnoreCase))SaveOrder([..recent,next.Root]);
        File.WriteAllText(Path.Combine(storage,"last-project.txt"),next.Root);
    }
    void SaveOrder(List<string> order)
    {
        var path=Path.Combine(storage,"recent.json");
        File.WriteAllText(path+".tmp",JsonSerializer.Serialize(order));
        File.Move(path+".tmp",path,true);
        recent.Clear();recent.AddRange(order);
    }
    internal static List<string> MoveProject(List<string> order,string root,int step)
    {
        int index=order.IndexOf(root);
        if(index<0 || step is not (-1 or 1) || index+step<0 || index+step>=order.Count)
            throw new IOException("Cannot move this project further.");
        var moved=new List<string>(order);
        (moved[index],moved[index+step])=(moved[index+step],moved[index]);
        return moved;
    }
    async Task Receive(CoreWebView2WebMessageReceivedEventArgs e)
    {
        if(!e.Source.StartsWith("https://companion.emeris.local/",StringComparison.Ordinal))return;
        await gate.WaitAsync();
        try {
            using var json=JsonDocument.Parse(e.WebMessageAsJson);
            var request=json.RootElement;var action=request.GetProperty("action").GetString();
            CaptureCheckResult();
            string Text(string key)=>request.GetProperty(key).GetString() ?? "";
            switch(action) {
                case "ready":
                    if(project is null) {
                        var lastPath=Path.Combine(storage,"last-project.txt");
                        var last=File.Exists(lastPath)?File.ReadAllText(lastPath):null;
                        var resume=initial ?? recent.OrderByDescending(p=>string.Equals(p,last,StringComparison.OrdinalIgnoreCase))
                            .FirstOrDefault(p=>Directory.Exists(p)&&File.Exists(Path.Combine(p,"package.json")));
                        if(resume is not null) {
                            try { await Open(resume); }
                            catch(Exception failure) { Send(new{type="error",message="Could not reopen the project: "+failure.Message}); }
                        }
                    }
                    State();break;
                case "architecture":{
                    RequireProject();
                    var owner=project!;
                    var requestId=Text("requestId");
                    try{
                        if(Text("root")!=owner.Root)throw new IOException("Project changed. Reopen Architecture Lab.");
                        var from=Text("from");var to=Text("to");
                        var pair=await Task.Run(()=>{
                            if(from==""||to=="")owner.Refresh();
                            return new{before=owner.SimulationSources(from),after=owner.SimulationSources(to)};
                        });
                        Send(new{type="architecture",requestId,root=owner.Root,pair});
                    }catch(Exception failure){Send(new{type="architecture",requestId,root=owner.Root,error=failure.Message});}
                    break;
                }
                case "overview":
                    RequireProject();var overviewRoot=project!.Root;
                    try {
                        var overview=await Task.Run(()=>ProjectOverview.Read(project));Send(new{type="overview",root=overviewRoot,overview});
                    } catch(Exception failure) { Send(new{type="overview-error",root=overviewRoot,message=failure.Message}); }
                    break;
                case "clipboard":
                    var copy=Text("text");if(copy.Length>100000)throw new IOException("The text is too large to copy.");
                    if(copy.Length>0)Clipboard.SetText(copy);Send(new{type="copied"});break;
                case "create":
                    if(task.Running)throw new IOException("Stop the current task before creating a project.");
                    using(var parent=new FolderBrowserDialog { Description="Choose a parent folder for the new project",UseDescriptionForTitle=true }) {
                        if(parent.ShowDialog(this)==DialogResult.OK) {
                            var created=await Task.Run(()=>ProjectCreation.Create(parent.SelectedPath,Text("name"),Text("template")));
                            await Open(created);State();Send(new{type="created",message="Project created. Play, Check or Create Windows Release will prepare project libraries when needed."});
                        }
                    }
                    break;
                case "catalog": RequireProject(); await Task.Run(project!.Refresh); State(); Send(new{type="catalog",root=project!.Root,files=ProjectFiles.Catalog(project),revision=ProjectFiles.Revision(project)});break;
                case "file":
                    RequireProject();var requestedPath=Text("path");
                    if(!project!.Current.ContainsKey(requestedPath)){Send(new{type="file-missing",root=project.Root,path=requestedPath});break;}
                    try {var file=await Task.Run(()=>ProjectFiles.Read(project,requestedPath));Send(new{type="file",root=project.Root,file});}
                    catch(Exception missing) when(missing is FileNotFoundException or DirectoryNotFoundException){Send(new{type="file-missing",root=project.Root,path=requestedPath});}
                    break;
                case "editing-document": editingDocument=request.GetProperty("active").GetBoolean();break;
                case "save-document":
                    try{
                        RequireProject();
                        if(project!.Root!=Text("root")||task.Running)throw new IOException("Wait for tasks to finish and check the open project.");
                        var saved=await Task.Run(()=>Documents.Save(project,Text("path"),Text("expected"),Text("content")));
                        editingDocument=false;
                        Send(new{type="document-saved",root=project.Root,file=saved});State();
                    }catch(Exception failure){Send(new{type="document-error",message=failure.Message});}
                    break;
                case "search-documents":
                    RequireProject();
                    var query=Text("query");
                    if(project!.Root==Text("root") && query.Length is >0 and <=200)
                        Send(new{type="document-results",root=project.Root,query,result=await Task.Run(()=>Documents.Search(project,query))});
                    break;
                case "engine-guide":
                    var page=Text("page");
                    if(page is not ("ENGINE" or "HOST" or "MUSIC"))throw new IOException("Unknown reference.");
                    var content=await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory,page+".md"));
                    Send(new{type="guide",file=new{path="@"+page,content,size=System.Text.Encoding.UTF8.GetByteCount(content)}});
                    break;
                case "guide":
                    var guide=await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory,"guide.md"));
                    Send(new{type="guide",file=new{path="@emeris",content=guide,truncated=false,binary=false,size=System.Text.Encoding.UTF8.GetByteCount(guide)}});break;

                case "open":
                    using(var picker=new FolderBrowserDialog { Description="Choose a trusted game project (contains package.json)",UseDescriptionForTitle=true }) if(picker.ShowDialog(this)==DialogResult.OK) await Open(picker.SelectedPath);
                    State();break;
                case "move-project": SaveOrder(MoveProject(recent,Text("root"),request.GetProperty("step").GetInt32()));State();break;
                case "recent": var root=Text("root");if(!recent.Contains(root))throw new IOException("Choose a saved project.");await Open(root);State();break;
                case "refresh": if(project is not null)await Task.Run(project.Refresh);State();break;
                case "checkpoint": RequireProject();await Task.Run(()=>project!.Save(Text("name")));State();break;
                case "baseline": RequireProject();project!.Select(Text("id"));State();break;
                case "review": RequireProject();var review=await Task.Run(()=>project!.Review(Text("path")));Send(new{type="review",review,checkpointId=project!.Baseline.Id});break;
                case "restore":
                    RequireProject();if(task.Running)throw new IOException("Stop the running task before restoring files.");
                    var expected=request.GetProperty("expectedHash").ValueKind==JsonValueKind.Null ? null : Text("expectedHash");
                    await Task.Run(()=>project!.Restore(Text("path"),expected,Text("checkpointId")));State();Send(new{type="restored"});break;
                case "release":
                    RequireProject(); if(task.Running)throw new IOException("Stop the current task first.");
                    releaseFolder=ReleaseFolder(project!.Root);task.Start(project.Root,"Release",releaseFolder);State();break;
                case "release-folder":
                    RequireRelease();System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(releaseFolder!){UseShellExecute=true});break;
                case "release-play":
                    RequireRelease();task.Start(releaseFolder!,"Preview");State();break;
                case "play": case "check":
                    RequireProject();
                    if(action=="check") {
                        await Task.Run(project!.Refresh);
                        task.Start(project.Root,"Checks");pendingCheck=(project.Root,ProjectFiles.Revision(project),DateTime.UtcNow,Guid.NewGuid().ToString("N"));
                    } else task.Start(project!.Root,"Play");
                    State();break;
                case "stop":task.Stop();State();break;
                case "folder":RequireProject();System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(project!.Root){UseShellExecute=true});break;
                default:throw new IOException("Unknown companion action.");
            }
        } catch(Exception ex) { Send(new{type="error",message=ex.Message}); }
        finally { gate.Release(); }
    }
    void RequireProject() { if(project is null)throw new IOException("Open a project first."); }
}
