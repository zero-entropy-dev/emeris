using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;

namespace Emeris.Shell;

// A game opts in with a local cover beside its development icon or packaged index.
// This control can already paint while WebView2 and the dev server are starting.
internal sealed class LaunchCover : Control
{
    private readonly Bitmap cover;
    private readonly string title;
    private readonly System.Windows.Forms.Timer activity = new() { Interval = 32 };
    private readonly Stopwatch elapsed = Stopwatch.StartNew();
    private Rectangle rail;
    private string status = "Starting";

    [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")]
    private static extern bool SystemParametersInfo(uint action, uint parameter, out int value, uint flags);

    private LaunchCover(Bitmap cover, string title)
    {
        this.cover = cover;
        this.title = title;
        Dock = DockStyle.Fill;
        AccessibleRole = AccessibleRole.StatusBar;
        AccessibleName = title + " · " + status;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint |
            ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.Opaque, true);
        // SPI_GETCLIENTAREAANIMATION honours the Windows animation accessibility setting.
        if (SystemParametersInfo(0x1042, 0, out var animate, 0) && animate != 0)
        {
            activity.Tick += (_, _) => { if (Visible && !rail.IsEmpty) Invalidate(rail); };
            activity.Start();
        }
    }

    internal static LaunchCover? FromProject(string? content, string? icon, string title)
    {
        var root = content ?? (icon is null ? null : Path.GetDirectoryName(icon));
        if (string.IsNullOrEmpty(root)) return null;
        var path = Path.Combine(root, "launch-cover.jpg");
        if (!File.Exists(path)) return null;
        try { using var image = Image.FromFile(path); return new LaunchCover(new Bitmap(image), title); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or OutOfMemoryException)
        { return null; } // The artwork is optional.
    }

    internal void Advance(string label)
    {
        status = label;
        AccessibleName = title + " · " + label;
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var box = ClientRectangle;
        if (box.Width < 2 || box.Height < 2) return;
        var g = e.Graphics;
        if (!rail.IsEmpty && rail.Contains(e.ClipRectangle))
        {
            PaintActivity(g);
            return;
        }
        var scale = Math.Max((float)box.Width / cover.Width, (float)box.Height / cover.Height);
        var width = cover.Width * scale;
        var height = cover.Height * scale;
        g.DrawImage(cover, (box.Width - width) * .5f, (box.Height - height) * .55f, width, height);
        using var veil = new LinearGradientBrush(box, Color.FromArgb(10, 12, 24, 30),
            Color.FromArgb(232, 11, 24, 29), LinearGradientMode.Vertical);
        g.FillRectangle(veil, box);
        float x = box.Width * .07f, y = box.Height * .69f;
        using var wordmark = new Font("Georgia", Math.Clamp(box.Height * .085f, 36, 96), GraphicsUnit.Pixel);
        using var label = new Font("Segoe UI", Math.Clamp(box.Height * .021f, 14, 22), GraphicsUnit.Pixel);
        using var paper = new SolidBrush(Color.FromArgb(249, 237, 213));
        g.DrawString(title, wordmark, paper, x - wordmark.Size * .07f, y);
        var baseline = y + wordmark.GetHeight(g) + 7;
        g.DrawString(status, label, paper, x, baseline);
        var length = Math.Min(360f * DeviceDpi / 96, box.Width * .52f);
        var ruleY = baseline + label.GetHeight(g) + 10;
        rail = new Rectangle((int)x, (int)ruleY, (int)length, Math.Max(2, DeviceDpi / 48));
        PaintActivity(g);
    }

    private void PaintActivity(Graphics g)
    {
        if (rail.Width < 1) return;
        using var track = new SolidBrush(Color.FromArgb(87, 100, 98));
        using var gold = new SolidBrush(Color.FromArgb(233, 195, 135));
        g.FillRectangle(track, rail);
        var length = Math.Max(1, rail.Width / 4);
        var travel = activity.Enabled ? .5 - .5 * Math.Cos(elapsed.Elapsed.TotalSeconds * 2.7) : 0;
        g.FillRectangle(gold, rail.X + (int)((rail.Width - length) * travel), rail.Y, length, rail.Height);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            activity.Dispose();
            cover.Dispose();
        }
        base.Dispose(disposing);
    }
}
