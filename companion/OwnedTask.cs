using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Emeris.Companion;

/** Windows job owns only children started here. Never searches for or kills a port owner. */
internal sealed class OwnedTask : IDisposable
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern nint CreateJobObject(nint attributes, string? name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(nint job, int type, nint info, uint size);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(nint job, nint process);
    [DllImport("kernel32.dll")] static extern bool QueryInformationJobObject(nint job, int type, out Accounting info, uint length, nint returned);
    [DllImport("kernel32.dll")] static extern bool TerminateJobObject(nint job, uint code);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(nint handle);
    [StructLayout(LayoutKind.Sequential)] struct Limits { public long ProcessTime, JobTime; public uint Flags; public nuint Min, Max; public uint Processes; public nuint Affinity; public uint Priority, Scheduling; }
    [StructLayout(LayoutKind.Sequential)] struct Io { public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)] struct Extended { public Limits Limits; public Io Io; public nuint ProcessMemory, JobMemory, PeakProcess, PeakJob; }
    [StructLayout(LayoutKind.Sequential)] struct Accounting { public long User, Kernel, PeriodUser, PeriodKernel; public uint Faults, Total, Active, Terminated; }
    nint job;
    Process? process;
    readonly Queue<string> log = new();
    internal string Kind { get; private set; } = "Idle";
    BuildFeedback? feedback;
    bool stopped;
    internal TaskReport? Report => feedback?.Read(Running,ExitCode,stopped);
    int? exitCode;
    internal int? ExitCode { get { try { if(process?.HasExited==true)return process.ExitCode; } catch { } return exitCode; } private set => exitCode=value; }
    internal string[] Logs { get { lock(log) return log.ToArray(); } }
    internal bool Running => job != 0 && QueryInformationJobObject(job, 1, out var info, (uint)Marshal.SizeOf<Accounting>(), 0) && info.Active > 0;
    void Line(string? value) { if (value is null) return; value = System.Text.RegularExpressions.Regex.Replace(value, @"\x1B\[[0-?]*[ -/]*[@-~]", ""); feedback?.Observe(value); lock(log) { log.Enqueue(value.Length > 3000 ? value[..3000] : value); while(log.Count > 500) log.Dequeue(); } }

    internal void Start(string root, string kind,string? destination=null)
    {
        if (Running) throw new IOException("Stop the current task first.");
        Dispose(); stopped=false; ExitCode = null; Kind = kind; feedback=new(kind,root,kind=="Play"?"node scripts/run.mjs":kind=="Install"?"npm install":kind=="Release"?"Create Windows Release":kind=="Preview"?"Try Windows release":kind=="Build"?"npm run build":"npm run smoke"); lock(log) log.Clear();
        feedback.Destination=destination;
        if(kind!="Preview") {
        using var package = JsonDocument.Parse(File.ReadAllText(Path.Combine(root,"package.json")));
        var script = kind == "Play" ? "dev" : kind is "Build" or "Release" ? "build" : "smoke";
        if (kind != "Install" && (!package.RootElement.TryGetProperty("scripts", out var scripts) || !scripts.TryGetProperty(script,out _))) throw new IOException($"Project has no {script} command.");
        if (kind == "Play" && !File.Exists(Path.Combine(root,"scripts/run.mjs"))) throw new IOException("Play needs scripts/run.mjs in this first version.");
        }
        var start = new ProcessStartInfo(File.Exists(Path.Combine(AppContext.BaseDirectory,"Toolchain/node.exe"))?Path.Combine(AppContext.BaseDirectory,"Toolchain/node.exe"):"node") { WorkingDirectory=root, UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true, RedirectStandardError=true, RedirectStandardInput=true };
        if(File.Exists(Path.Combine(AppContext.BaseDirectory,"Toolchain/node.exe")))start.Environment["PATH"]=Path.Combine(AppContext.BaseDirectory,"Toolchain")+Path.PathSeparator+Environment.GetEnvironmentVariable("PATH");
        start.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory,"task-runner.mjs"));
        start.ArgumentList.Add(kind);start.ArgumentList.Add(root);if(destination is not null)start.ArgumentList.Add(destination);
        if(kind=="Play")start.Environment["MEADOW_OPEN_EXTERNAL"]="1";
        start.Environment.Remove("NODE_OPTIONS"); start.Environment.Remove("VSCODE_INSPECTOR_OPTIONS");
        job = CreateJobObject(0,null);
        if (job == 0) throw new IOException("Could not create an owned task.");
        var limits = new Extended { Limits = new Limits { Flags=0x2000 } }; // KILL_ON_JOB_CLOSE
        var memory = Marshal.AllocHGlobal(Marshal.SizeOf<Extended>());
        try { Marshal.StructureToPtr(limits,memory,false); if(!SetInformationJobObject(job,9,memory,(uint)Marshal.SizeOf<Extended>())) throw new IOException("Could not protect task ownership."); }
        catch { Dispose(); throw; } finally { Marshal.FreeHGlobal(memory); }
        process = new Process { StartInfo=start, EnableRaisingEvents=true };
        process.OutputDataReceived += (_,e)=>Line(e.Data); process.ErrorDataReceived += (_,e)=>Line(e.Data);
        var launched = process;
        process.Exited += (_,_)=> { try { if(ReferenceEquals(process,launched)) ExitCode=launched.ExitCode; } catch { } };
        try {
            if(!process.Start()) throw new IOException("Task did not start.");
            if(!AssignProcessToJobObject(job,process.Handle)) { process.Kill(true); throw new IOException("Could not establish task ownership; task was stopped."); }
            process.BeginOutputReadLine(); process.BeginErrorReadLine();
            process.StandardInput.WriteLine("start"); process.StandardInput.Close();
            Line($"{kind} · {root}");
        } catch { Dispose(); throw; }
    }
    internal void Stop() { stopped=true; if(job!=0) TerminateJobObject(job,0); Line("Stopped owned task."); }
    public void Dispose() { if(job!=0) { CloseHandle(job); job=0; } process?.Dispose(); process=null; }
}
