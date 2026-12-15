using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Emeris.Shell;

internal static class Program
{
    private const string DefaultUrl = "http://127.0.0.1:5173/";
    private const int DefaultW = 1280;
    private const int DefaultH = 800;

    [STAThread]
    private static void Main(string[] args)
    {
        if(args.SequenceEqual(new[]{"--verify-package"})) {
            try {
                foreach(var file in new[]{"game.json","game/index.html","WebView2/msedgewebview2.exe","coreclr.dll","hostfxr.dll"}) if(!File.Exists(Path.Combine(AppContext.BaseDirectory,file)))throw new IOException("Missing bundled file: "+file);
                var runtime=CoreWebView2Environment.GetAvailableBrowserVersionString(Path.Combine(AppContext.BaseDirectory,"WebView2"));
                Console.WriteLine("Bundled package verified: "+System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription+"; fixed WebView2 "+runtime+". Live startup remains unverified.");
            } catch(Exception e){Console.Error.WriteLine(e.Message);Environment.ExitCode=1;}return;
        }
        if(File.Exists(Path.Combine(AppContext.BaseDirectory,"game.json")) && args.Length==0) {
            var config=System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory,"game.json"))).RootElement;
            args=["--content",Path.Combine(AppContext.BaseDirectory,"game"),"--title",config.GetProperty("title").GetString()!,"--profile",config.GetProperty("key").GetString()!];
            if(config.TryGetProperty("fullscreen",out var fullscreen)&&fullscreen.ValueKind==System.Text.Json.JsonValueKind.True)args=[..args,"--fullscreen"];
        }
        // Preserve errors dismissed through the standard Windows Continue/Quit dialog.
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) =>
        {
            LogError("Unhandled window error", e.Exception);
            using var dialog = new ThreadExceptionDialog(e.Exception);
            if (dialog.ShowDialog() == DialogResult.Abort) Application.Exit();
        };
        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            LogError("Unhandled process error", e.ExceptionObject as Exception);

        ApplicationConfiguration.Initialize();
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);

        var opts = ShellOptions.Parse(args);
        try
        {
            Application.Run(new ShellForm(opts));
        }
        catch (Exception ex)
        {
            Fail("Emeris shell failed to start.", ex);
        }
    }

    internal static void Fail(string message, Exception? ex = null)
    {
        LogError(message, ex);
        var detail = ex is null ? message : $"{message}\n\n{ex}";
        MessageBox.Show(detail, "Emeris shell", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    private static void LogError(string message, Exception? ex)
    {
        var detail = ex is null ? message : $"{message}\n\n{ex}";
        try
        {
            File.AppendAllText(LogPath(), $"[{DateTimeOffset.Now:u}] PID {Environment.ProcessId}: {detail}{Environment.NewLine}");
        }
        catch
        {
            /* Logging must not replace the original exception. */
        }
    }

    private static string LogPath()
    {
        var dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Emeris",
            "shell");
        Directory.CreateDirectory(dir);
        return Path.Combine(dir, "shell.log");
    }

    internal sealed class ShellOptions
    {
        internal string Url { get; init; } = DefaultUrl;
        internal string Title { get; init; } = "Emeris";
        internal string Profile { get; init; } = "default";
        internal string? IconPath { get; init; }
        internal string? Content { get; init; }
        internal bool ServerReady { get; init; }
        /// <summary>A "#rrggbb" colour for the title bar and window border (a tool that wants a dark frame).</summary>
        internal string? Frame { get; init; }
        /// <summary>Open as a borderless window covering the monitor. F11 or Alt+Enter returns to a framed window.</summary>
        internal bool Fullscreen { get; init; }

        internal static ShellOptions Parse(string[] args)
        {
            bool fullscreen = false;
            var url = DefaultUrl;
            var title = "Emeris";
            var profile = "default";
            string? icon = null;
            string? content = null;
            bool serverReady = false;
            string? frame = null;

            for (var i = 0; i < args.Length; i++)
            {
                var arg = args[i];
                if (arg == "--server-ready") { serverReady = true; continue; }
                if (arg == "--fullscreen") { fullscreen = true; continue; }
                if (arg.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                    || arg.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    url = arg;
                    continue;
                }

                static bool Take(string[] a, int idx, string flag, out string value)
                {
                    value = "";
                    if (!string.Equals(a[idx], flag, StringComparison.OrdinalIgnoreCase)) return false;
                    value = idx + 1 < a.Length ? a[idx + 1] : "";
                    return true;
                }

                if (Take(args, i, "--url", out var u) && u.Length > 0) { url = u; i++; continue; }
                if (Take(args, i, "--title", out var t) && t.Length > 0) { title = t; i++; continue; }
                if (Take(args, i, "--profile", out var p) && p.Length > 0) { profile = p; i++; continue; }
                if (Take(args, i, "--content", out var c) && c.Length > 0) { content = Path.GetFullPath(c); i++; continue; }
                if (Take(args, i, "--icon", out var ic) && ic.Length > 0) { icon = ic; i++; continue; }
                if (Take(args, i, "--frame", out var fr) && fr.Length > 0) { frame = fr; i++; continue; }
            }

            return new ShellOptions { Url = url, Title = title, Profile = profile, IconPath = icon, Content = content, ServerReady = serverReady, Frame = frame, Fullscreen = fullscreen };
        }
    }

    private sealed class ShellForm : Form
    {
        private readonly WebView2 _web = new() { Dock = DockStyle.Fill };
        private readonly ShellOptions _opts;
        private readonly HostSampler _hostSampler = new();
        private LaunchCover? _launchCover;
        private System.Windows.Forms.Timer? _hostPerf;

        internal ShellForm(ShellOptions opts)
        {
            _opts = opts;
            Text = opts.Title;
            ClientSize = new Size(DefaultW, DefaultH);
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(960, 540);
            ShowInTaskbar = true;

            if (!string.IsNullOrWhiteSpace(opts.IconPath) && File.Exists(opts.IconPath))
            {
                Icon = new Icon(opts.IconPath);
            }
            else
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }

            Controls.Add(_web);
            _launchCover = LaunchCover.FromProject(opts.Content, opts.IconPath, opts.Title);
            if (_launchCover is not null)
            {
                _web.DefaultBackgroundColor = Color.FromArgb(20, 28, 32);
                Controls.Add(_launchCover);
                _launchCover.BringToFront();
            }
            Shown += OnShownAsync;
            FormClosed += OnFormClosed;
            KeyPreview = true;
            KeyDown += OnKeyDown;
            if (opts.Fullscreen)
            {
                // Remember the centred framed window, then cover the monitor under the cursor.
                StartPosition = FormStartPosition.Manual;
                var screen = Screen.FromPoint(Cursor.Position).WorkingArea;
                Location = new Point(screen.Left + Math.Max(0, (screen.Width - Width) / 2), screen.Top + Math.Max(0, (screen.Height - Height) / 2));
                SetFullscreen(true);
            }
        }

        private Rectangle? _framedBounds;
        private bool IsFullscreen => _framedBounds is not null;

        /// <summary>Borderless window over the whole monitor, including the taskbar; or back to the framed window it replaced.</summary>
        private void SetFullscreen(bool on)
        {
            if (on == IsFullscreen) return;
            if (on)
            {
                if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
                _framedBounds = Bounds;
                var monitor = IsHandleCreated ? Screen.FromControl(this) : Screen.FromPoint(Cursor.Position);
                FormBorderStyle = FormBorderStyle.None;
                Bounds = monitor.Bounds;
            }
            else
            {
                var framed = _framedBounds!.Value;
                _framedBounds = null;
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = framed;
            }
        }

        /// <summary>Dark title bar, caption text and window border, when the tool asks for a frame colour (Windows 11; Windows 10 gets the dark bar only).</summary>
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            if (string.IsNullOrWhiteSpace(_opts.Frame)) return;
            try
            {
                var hex = _opts.Frame!.TrimStart('#');
                if (hex.Length != 6) return;
                var colour = Color.FromArgb(Convert.ToInt32(hex[..2], 16), Convert.ToInt32(hex[2..4], 16), Convert.ToInt32(hex[4..], 16));
                // COLORREF is 0x00BBGGRR.
                int cref = colour.R | (colour.G << 8) | (colour.B << 16);
                int text = 0xd9 | (0xd4 << 8) | (0xc6 << 16);
                int on = 1;
                DwmSetWindowAttribute(Handle, 20, ref on, sizeof(int));      // immersive dark mode (title bar buttons, menus)
                DwmSetWindowAttribute(Handle, 35, ref cref, sizeof(int));    // caption colour
                DwmSetWindowAttribute(Handle, 34, ref cref, sizeof(int));    // border colour
                DwmSetWindowAttribute(Handle, 36, ref text, sizeof(int));    // caption text
            }
            catch { /* older Windows: the default frame stays */ }
        }

        [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

        private async void OnShownAsync(object? sender, EventArgs e)
        {
            Shown -= OnShownAsync;
            try
            {
                var profileDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Emeris",
                    "shell",
                    _opts.Profile);
                Directory.CreateDirectory(profileDir);

                var bundled=Path.Combine(AppContext.BaseDirectory,"WebView2");
                if(File.Exists(Path.Combine(AppContext.BaseDirectory,"game.json"))&&!File.Exists(Path.Combine(bundled,"msedgewebview2.exe")))throw new IOException("The bundled runtime is missing. Restore the complete game folder.");
                var env = await CoreWebView2Environment.CreateAsync(Directory.Exists(bundled)?bundled:null, profileDir);
                await _web.EnsureCoreWebView2Async(env);

                if (IsDisposed || Disposing) return;
                var core = _web.CoreWebView2;
                var startUrl = _opts.Content is null ? _opts.Url : "https://emeris.local/index.html";
                ulong? firstDocument = null;
                if (_launchCover is not null)
                {
                    core.DOMContentLoaded += (_, page) =>
                    {
                        if (page.NavigationId == firstDocument) DismissLaunchCover();
                    };
                }
                // A page's own fullscreen request uses the same borderless window.
                core.ContainsFullScreenElementChanged += (_, _) => SetFullscreen(core.ContainsFullScreenElement);
                core.Settings.AreDevToolsEnabled = _opts.Content is null;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.Settings.IsWebMessageEnabled = true;

                core.NavigationStarting += (_, ev) =>
                {
                    if (!IsAllowedDevUrl(ev.Uri))
                    {
                        ev.Cancel = true;
                    }
                    else if (_launchCover is not null && firstDocument is null &&
                        Uri.Compare(new Uri(ev.Uri), new Uri(startUrl), UriComponents.HttpRequestUrl, UriFormat.SafeUnescaped, StringComparison.Ordinal) == 0)
                    {
                        firstDocument = ev.NavigationId;
                    }
                };
                core.NewWindowRequested += (_, ev) =>
                {
                    ev.Handled = true;
                    if (!IsAllowedDevUrl(ev.Uri)) return;
                    OpenBeside(core, ev.Uri);
                };
                core.NavigationCompleted += (_, ev) =>
                {
                    if (ev.NavigationId == firstDocument)
                    {
                        firstDocument = null;
                        DismissLaunchCover();
                        if (!ev.IsSuccess && !IsDisposed && !Disposing)
                        {
                            Fail($"Could not open {_opts.Title}. The game page reported {ev.WebErrorStatus}.");
                            Close();
                            return;
                        }
                    }
                    // Only game windows display the process-tree meter. The hub
                    // would otherwise enumerate every Windows process four times a second.
                    if (ev.IsSuccess && _opts.Profile != "emeris-hub") ArmHostPerf(core);
                };

                if (_opts.Content is { } content)
                {
                    if (!File.Exists(Path.Combine(content, "index.html"))) throw new FileNotFoundException("Packaged game is missing index.html.");
                    core.SetVirtualHostNameToFolderMapping("emeris.local", content, CoreWebView2HostResourceAccessKind.DenyCors);
                }
                else if (!_opts.ServerReady)
                {
                    if (!IsAllowedDevUrl(startUrl)) throw new ArgumentException("The game URL must be local.");
                    _launchCover?.Advance("Connecting");
                    await WaitForServerAsync(startUrl);
                    if (IsDisposed || Disposing) return;
                }
                _launchCover?.Advance("Opening title");
                core.Navigate(startUrl);
            }
            catch (Exception ex)
            {
                if (IsDisposed || Disposing) return;
                Fail($"Could not start {_opts.Title}.", ex);
                Close();
            }
        }

        private void DismissLaunchCover()
        {
            _launchCover?.Dispose();
            _launchCover = null;
        }

        private void OpenBeside(CoreWebView2 core, string uri)
        {
            var lab = uri.Contains("lab", StringComparison.OrdinalIgnoreCase);
            var form = new Form
            {
                Text = lab ? $"{_opts.Title} tools" : _opts.Title,
                ClientSize = new Size(lab ? 880 : DefaultW, lab ? 720 : DefaultH),
                StartPosition = FormStartPosition.CenterScreen,
                ShowInTaskbar = true,
                MinimumSize = new Size(640, 480),
            };
            if (Icon is not null) form.Icon = (Icon)Icon.Clone();
            var web = new WebView2 { Dock = DockStyle.Fill };
            form.Controls.Add(web);
            form.Show();
            InitBeside(web, core, uri);
        }

        private async void InitBeside(WebView2 web, CoreWebView2 core, string uri)
        {
            try
            {
                await web.EnsureCoreWebView2Async(core.Environment);
                var popup = web.CoreWebView2;
                popup.Settings.AreDevToolsEnabled = _opts.Content is null;
                popup.Settings.AreDefaultContextMenusEnabled = true;
                popup.Settings.IsStatusBarEnabled = false;
                popup.NavigationStarting += (_, nav) =>
                {
                    if (!IsAllowedDevUrl(nav.Uri)) nav.Cancel = true;
                };
                popup.Navigate(uri);
            }
            catch (Exception ex)
            {
                Fail("Could not open that window.", ex);
            }
        }

        private bool IsAllowedDevUrl(string uri)
        {
            if (!Uri.TryCreate(uri, UriKind.Absolute, out var u)) return false;
            if (u.Scheme is not ("http" or "https")) return false;
            if (_opts.Content is not null) return u.Scheme == "https" && u.Host == "emeris.local";
            if (u.Host is "127.0.0.1" or "localhost") return true;
            return false;
        }

        private static async Task WaitForServerAsync(string url)
        {
            using var client = new HttpClient { Timeout = TimeSpan.FromMilliseconds(500) };
            var deadline = DateTime.UtcNow.AddSeconds(45);
            while (DateTime.UtcNow < deadline)
            {
                try
                {
                    using var res = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
                    if (res.IsSuccessStatusCode) return;
                }
                catch
                {
                    /* dev server still starting */
                }
                await Task.Delay(150);
            }
            throw new TimeoutException($"Dev server did not respond at {url}");
        }

        private void ArmHostPerf(CoreWebView2 core)
        {
            _hostPerf ??= new System.Windows.Forms.Timer { Interval = 250 };
            _hostPerf.Tick -= OnHostPerfTick;
            _hostPerf.Tick += OnHostPerfTick;
            _hostPerf.Tag = core;
            _hostPerf.Start();
        }

        private void OnHostPerfTick(object? sender, EventArgs e)
        {
            if (_hostPerf?.Tag is not CoreWebView2 core) return;
            try
            {
                var browser = 0;
                try
                {
                    browser = unchecked((int)core.BrowserProcessId);
                }
                catch
                {
                    /* core tearing down */
                }
                var json = _hostSampler.Tick(Environment.ProcessId, browser);
                if (json is null) return;
                core.PostWebMessageAsJson(json);
            }
            catch
            {
                /* page not ready / core gone */
            }
        }

        private void OnFormClosed(object? sender, FormClosedEventArgs e)
        {
            DismissLaunchCover();
            if (_hostPerf is null) return;
            _hostPerf.Stop();
            _hostPerf.Tick -= OnHostPerfTick;
            _hostPerf.Dispose();
            _hostPerf = null;
        }

        private void OnKeyDown(object? sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F11 && e.Modifiers == Keys.None || e.KeyCode == Keys.Enter && e.Modifiers == Keys.Alt)
            {
                SetFullscreen(!IsFullscreen);
                e.Handled = e.SuppressKeyPress = true;
                return;
            }
            if (_opts.Content is null && e.Control && e.Shift && e.KeyCode == Keys.I)
            {
                _web.CoreWebView2?.OpenDevToolsWindow();
                e.Handled = true;
            }
        }
    }
}
