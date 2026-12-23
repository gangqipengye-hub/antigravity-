using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Net.Http;
using System.Text;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MiyaPet
{
    internal sealed class Options
    {
        public string Url = "http://127.0.0.1:19839/pet";
        public string Token = "";
        public string Locale = "zh-CN";
        public string Sheet = "";
        public string Companion = "http://127.0.0.1:19839";
        public bool Tray = false;

        public static Options Parse(string[] args)
        {
            Options opt = new Options();
            if (args == null) return opt;
            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i] ?? "";
                if (arg.StartsWith("--url=")) opt.Url = arg.Substring(6);
                else if (arg.StartsWith("--token=")) opt.Token = arg.Substring(8);
                else if (arg.StartsWith("--locale=")) opt.Locale = arg.Substring(9);
                else if (arg.StartsWith("--sheet=")) opt.Sheet = arg.Substring(8);
                else if (arg.StartsWith("--companion=")) opt.Companion = arg.Substring(12).TrimEnd('/');
                else if (arg == "--tray") opt.Tray = true;
            }
            if (opt.Url.IndexOf("locale=", StringComparison.OrdinalIgnoreCase) < 0)
            {
                opt.Url += (opt.Url.IndexOf('?') >= 0 ? "&" : "?") + "locale=" + Uri.EscapeDataString(opt.Locale);
            }
            return opt;
        }
    }

    internal static class Native
    {
        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_TRANSPARENT = 0x20;
        public const int WS_EX_TOOLWINDOW = 0x80;
        public const int WS_EX_LAYERED = 0x80000;
        public const int WS_EX_NOACTIVATE = 0x08000000;

        [DllImport("user32.dll")]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        public static extern bool GetCursorPos(out POINT lpPoint);

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int X;
            public int Y;
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Options opt = Options.Parse(args);
            if (opt.Tray)
            {
                Application.Run(new TrayContext(opt));
                return;
            }
            if (WebViewReady())
            {
                Application.Run(new WebPetForm(opt));
            }
            else
            {
                Application.Run(new LayeredPetForm(opt));
            }
        }

        private static bool WebViewReady()
        {
            try
            {
                string version = CoreWebView2Environment.GetAvailableBrowserVersionString();
                return !string.IsNullOrEmpty(version);
            }
            catch
            {
                return false;
            }
        }
    }

    internal sealed class TrayContext : ApplicationContext
    {
        private readonly Options opt;
        private readonly NotifyIcon tray;
        private readonly HttpClient http = new HttpClient();
        private bool petVisible = true;

        public TrayContext(Options opt)
        {
            this.opt = opt;
            tray = new NotifyIcon();
            tray.Icon = MakeIcon();
            tray.Visible = true;
            tray.Text = "Miya Theme";
            tray.ContextMenuStrip = BuildMenu();
            tray.DoubleClick += delegate { TogglePet(); };
            RefreshState();
        }

        private ContextMenuStrip BuildMenu()
        {
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add(Label("show"), null, delegate { SetPet(true); });
            menu.Items.Add(Label("hide"), null, delegate { SetPet(false); });
            menu.Items.Add(Label("reset"), null, delegate { Post("/api/command", "{\"type\":\"pet-reset\"}"); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(Label("quit"), null, delegate { QuitTheme(); });
            return menu;
        }

        private string Label(string key)
        {
            string locale = opt.Locale ?? "zh-CN";
            if (key == "show")
            {
                if (locale.StartsWith("ja")) return "ペットを表示";
                if (locale.StartsWith("ko")) return "펫 보이기";
                if (locale.StartsWith("en")) return "Show pet";
                if (locale.IndexOf("TW") >= 0) return "顯示桌寵";
                return "显示桌宠";
            }
            if (key == "hide")
            {
                if (locale.StartsWith("ja")) return "ペットを隠す";
                if (locale.StartsWith("ko")) return "펫 숨기기";
                if (locale.StartsWith("en")) return "Hide pet";
                if (locale.IndexOf("TW") >= 0) return "隱藏桌寵";
                return "隐藏桌宠";
            }
            if (key == "reset")
            {
                if (locale.StartsWith("ja")) return "位置を戻す";
                if (locale.StartsWith("ko")) return "펫 위치 되돌리기";
                if (locale.StartsWith("en")) return "Reset pet position";
                return "回到原位";
            }
            if (locale.StartsWith("ja")) return "テーマを終了";
            if (locale.StartsWith("ko")) return "테마 종료";
            if (locale.StartsWith("en")) return "Quit theme";
            if (locale.IndexOf("TW") >= 0) return "結束主題";
            return "退出主题";
        }

        private async void RefreshState()
        {
            try
            {
                HttpRequestMessage req = new HttpRequestMessage(HttpMethod.Get, opt.Companion + "/api/settings");
                req.Headers.TryAddWithoutValidation("X-Miya-Token", opt.Token);
                HttpResponseMessage res = await http.SendAsync(req);
                string json = await res.Content.ReadAsStringAsync();
                petVisible = json.IndexOf("\"petEnabled\":false", StringComparison.Ordinal) < 0;
            }
            catch
            {
            }
        }

        private void TogglePet()
        {
            SetPet(!petVisible);
        }

        private void SetPet(bool enabled)
        {
            petVisible = enabled;
            Post("/api/settings", enabled ? "{\"petEnabled\":true}" : "{\"petEnabled\":false}");
        }

        private void QuitTheme()
        {
            Post("/api/shutdown", "{}");
            tray.Visible = false;
            ExitThread();
        }

        private async void Post(string path, string json)
        {
            try
            {
                HttpRequestMessage req = new HttpRequestMessage(HttpMethod.Post, opt.Companion + path);
                req.Headers.TryAddWithoutValidation("X-Miya-Token", opt.Token);
                req.Content = new StringContent(json, Encoding.UTF8, "application/json");
                await http.SendAsync(req);
            }
            catch
            {
            }
        }

        private static Icon MakeIcon()
        {
            Bitmap bmp = new Bitmap(16, 16);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.Clear(Color.Transparent);
                using (Brush brush = new SolidBrush(Color.FromArgb(255, 167, 139, 250)))
                {
                    g.FillEllipse(brush, 1, 1, 14, 14);
                }
                using (Brush star = new SolidBrush(Color.FromArgb(255, 246, 213, 138)))
                {
                    g.FillEllipse(star, 6, 5, 4, 4);
                }
            }
            return Icon.FromHandle(bmp.GetHicon());
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                tray.Visible = false;
                tray.Dispose();
                http.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    internal sealed class WebPetForm : Form
    {
        private readonly Options opt;
        private readonly WebView2 webView;
        private readonly Timer hitTimer;
        private bool dragging;
        private Point dragStart;
        private Point formStart;
        private bool interactive = true;

        public WebPetForm(Options opt)
        {
            this.opt = opt;
            Text = "Miya";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.Manual;
            Width = 280;
            Height = 320;
            BackColor = Color.Black;
            TransparencyKey = Color.Black;
            DoubleBuffered = true;

            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            Left = area.Right - Width - 24;
            Top = area.Bottom - Height - 24;
            RestorePosition();

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;
            webView.DefaultBackgroundColor = Color.Transparent;
            Controls.Add(webView);

            hitTimer = new Timer();
            hitTimer.Interval = 80;
            hitTimer.Tick += OnHitTick;

            Load += OnLoaded;
            FormClosed += OnClosed;
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= Native.WS_EX_TOOLWINDOW;
                return cp;
            }
        }

        private async void OnLoaded(object sender, EventArgs e)
        {
            try
            {
                string data = System.IO.Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "AntigravityMiyaTheme",
                    "webview2");
                System.IO.Directory.CreateDirectory(data);
                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, data);
                await webView.EnsureCoreWebView2Async(env);
                webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                webView.CoreWebView2.Settings.AreDevToolsEnabled = false;
                webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                webView.CoreWebView2.WebMessageReceived += OnWebMessage;
                webView.CoreWebView2.Navigate(opt.Url);
                hitTimer.Start();
            }
            catch
            {
                Hide();
                LayeredPetForm fallback = new LayeredPetForm(opt);
                fallback.FormClosed += delegate { Close(); };
                fallback.Show();
            }
        }

        private void OnClosed(object sender, FormClosedEventArgs e)
        {
            hitTimer.Stop();
        }

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string json = e.WebMessageAsJson ?? "";
            if (json.IndexOf("\"type\":\"hit\"", StringComparison.Ordinal) >= 0)
            {
                interactive = json.IndexOf("\"value\":true", StringComparison.Ordinal) >= 0;
                SetClickThrough(!interactive && !dragging);
            }
            else if (json.IndexOf("\"type\":\"dragstart\"", StringComparison.Ordinal) >= 0)
            {
                dragging = true;
                Native.POINT pt;
                Native.GetCursorPos(out pt);
                dragStart = new Point(pt.X, pt.Y);
                formStart = Location;
                SetClickThrough(false);
            }
            else if (json.IndexOf("\"type\":\"drag\"", StringComparison.Ordinal) >= 0)
            {
                Native.POINT pt;
                Native.GetCursorPos(out pt);
                Left = formStart.X + (pt.X - dragStart.X);
                Top = formStart.Y + (pt.Y - dragStart.Y);
            }
            else if (json.IndexOf("\"type\":\"dragend\"", StringComparison.Ordinal) >= 0)
            {
                dragging = false;
                ClampToScreen();
                SavePosition();
            }
        }

        private void ClampToScreen()
        {
            Rectangle area = Screen.FromControl(this).WorkingArea;
            Left = Math.Max(area.Left, Math.Min(Left, area.Right - Width));
            Top = Math.Max(area.Top, Math.Min(Top, area.Bottom - Height));
        }

        private static string PositionPath()
        {
            string dir = System.IO.Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "AntigravityMiyaTheme");
            System.IO.Directory.CreateDirectory(dir);
            return System.IO.Path.Combine(dir, "pet-pos.txt");
        }

        private void SavePosition()
        {
            try
            {
                System.IO.File.WriteAllText(PositionPath(), Left.ToString(CultureInfo.InvariantCulture) + "," + Top.ToString(CultureInfo.InvariantCulture));
            }
            catch
            {
            }
        }

        private void RestorePosition()
        {
            try
            {
                string raw = System.IO.File.ReadAllText(PositionPath());
                string[] parts = raw.Split(',');
                int x;
                int y;
                if (parts.Length == 2 && int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out x) && int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out y))
                {
                    Left = x;
                    Top = y;
                    ClampToScreen();
                }
            }
            catch
            {
            }
        }

        private void OnHitTick(object sender, EventArgs e)
        {
            if (dragging) return;
            Native.POINT pt;
            Native.GetCursorPos(out pt);
            bool inside = pt.X >= Left && pt.X <= Left + Width && pt.Y >= Top && pt.Y <= Top + Height;
            if (!inside) SetClickThrough(true);
        }

        private void SetClickThrough(bool enabled)
        {
            int style = Native.GetWindowLong(Handle, Native.GWL_EXSTYLE);
            if (enabled) style |= Native.WS_EX_TRANSPARENT;
            else style &= ~Native.WS_EX_TRANSPARENT;
            Native.SetWindowLong(Handle, Native.GWL_EXSTYLE, style);
        }
    }

    internal sealed class LayeredPetForm : Form
    {
        private readonly Options opt;
        private readonly Timer anim;
        private readonly Dictionary<string, Bitmap> frames;
        private readonly string[] poses = new string[] { "idle", "curious", "wave", "sleepy", "cheer", "star_hop", "coding", "blink", "done", "error" };
        private int poseIndex;
        private double phase;
        private bool dragging;
        private Point dragOffset;
        private string bubble = "";
        private DateTime bubbleUntil = DateTime.MinValue;
        private readonly Random rng = new Random();

        public LayeredPetForm(Options opt)
        {
            this.opt = opt;
            Text = "Miya";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.Manual;
            Width = 280;
            Height = 320;
            BackColor = Color.Magenta;
            TransparencyKey = Color.Magenta;
            DoubleBuffered = true;

            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            Left = area.Right - Width - 24;
            Top = area.Bottom - Height - 24;
            RestoreLayeredPosition();

            frames = LoadFrames(opt.Sheet);
            anim = new Timer();
            anim.Interval = 33;
            anim.Tick += OnTick;
            anim.Start();

            MouseDown += OnMouseDown;
            MouseMove += OnMouseMove;
            MouseUp += OnMouseUp;
            Paint += OnPaint;
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= Native.WS_EX_TOOLWINDOW;
                return cp;
            }
        }

        private void RestoreLayeredPosition()
        {
            try
            {
                string path = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AntigravityMiyaTheme", "pet-pos.txt");
                string[] parts = System.IO.File.ReadAllText(path).Split(',');
                int x;
                int y;
                if (parts.Length == 2 && int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out x) && int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out y))
                {
                    Left = x;
                    Top = y;
                    Rectangle area = Screen.FromControl(this).WorkingArea;
                    Left = Math.Max(area.Left, Math.Min(Left, area.Right - Width));
                    Top = Math.Max(area.Top, Math.Min(Top, area.Bottom - Height));
                }
            }
            catch
            {
            }
        }

        private static Dictionary<string, Bitmap> LoadFrames(string path)
        {
            Dictionary<string, Bitmap> loaded = new Dictionary<string, Bitmap>();
            try
            {
                if (string.IsNullOrEmpty(path) || !System.IO.Directory.Exists(path)) return loaded;
                string[] names = new string[] { "idle", "wave", "cheer", "coding", "curious", "sleepy", "star_hop", "perch", "blink", "drag", "done", "error" };
                for (int i = 0; i < names.Length; i++)
                {
                    string file = System.IO.Path.Combine(path, names[i] + ".png");
                    if (System.IO.File.Exists(file)) loaded[names[i]] = new Bitmap(file);
                }
            }
            catch
            {
            }
            return loaded;
        }

        private void OnTick(object sender, EventArgs e)
        {
            phase += 0.045;
            if (((int)(phase * 10)) % 180 == 0)
            {
                poseIndex = (poseIndex + 1) % 4;
            }
            Invalidate();
        }

        private void OnMouseDown(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            dragging = true;
            dragOffset = e.Location;
            poseIndex = Array.IndexOf(poses, "drag");
            if (poseIndex < 0) poseIndex = 0;
        }

        private void OnMouseMove(object sender, MouseEventArgs e)
        {
            if (!dragging) return;
            Left += e.X - dragOffset.X;
            Top += e.Y - dragOffset.Y;
            Rectangle area = Screen.FromControl(this).WorkingArea;
            Left = Math.Max(area.Left, Math.Min(Left, area.Right - Width));
            Top = Math.Max(area.Top, Math.Min(Top, area.Bottom - Height));
        }

        private void OnMouseUp(object sender, MouseEventArgs e)
        {
            if (!dragging) return;
            dragging = false;
            try
            {
                string dir = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AntigravityMiyaTheme");
                System.IO.Directory.CreateDirectory(dir);
                System.IO.File.WriteAllText(System.IO.Path.Combine(dir, "pet-pos.txt"), Left.ToString(CultureInfo.InvariantCulture) + "," + Top.ToString(CultureInfo.InvariantCulture));
            }
            catch
            {
            }
            if (Math.Abs(e.X - dragOffset.X) < 4 && Math.Abs(e.Y - dragOffset.Y) < 4)
            {
                poseIndex = 4 + rng.Next(0, 3);
                bubble = BubbleText();
                bubbleUntil = DateTime.UtcNow.AddSeconds(2.6);
            }
        }

        private string BubbleText()
        {
            string locale = opt.Locale ?? "zh-CN";
            if (locale.StartsWith("ja", StringComparison.OrdinalIgnoreCase)) return "星の海で待ってたよ。";
            if (locale.StartsWith("ko", StringComparison.OrdinalIgnoreCase)) return "별바다에서 기다리고 있었어.";
            if (locale.StartsWith("en", StringComparison.OrdinalIgnoreCase)) return "The star sea is watching with you.";
            if (locale.IndexOf("TW", StringComparison.OrdinalIgnoreCase) >= 0) return "星光也在看你寫程式。";
            return "星光也在看你写代码哦。";
        }

        private void OnPaint(object sender, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Color.Magenta);

            float breath = 1f + (float)Math.Sin(phase) * 0.03f;
            float bob = (float)Math.Sin(phase * 0.8) * 6f;
            int size = 220;
            int x = (Width - size) / 2;
            int y = Height - size - 18 + (int)bob;

            string pose = dragging ? "drag" : poses[Math.Max(0, Math.Min(poses.Length - 1, poseIndex))];
            Bitmap frame = null;
            if (frames != null) frames.TryGetValue(pose, out frame);
            if (frame == null && frames != null) frames.TryGetValue("idle", out frame);
            if (frame != null)
            {
                g.TranslateTransform(x + size / 2f, y + size / 2f);
                g.ScaleTransform(breath, 2f - breath);
                g.TranslateTransform(-(x + size / 2f), -(y + size / 2f));
                g.DrawImage(frame, new Rectangle(x, y, size, size));
                g.ResetTransform();
            }
            else
            {
                using (Brush brush = new SolidBrush(Color.FromArgb(180, 167, 139, 250)))
                {
                    g.FillEllipse(brush, x + 30, y + 24, size - 60, size - 48);
                }
            }

            if (!string.IsNullOrEmpty(bubble) && DateTime.UtcNow < bubbleUntil)
            {
                Rectangle box = new Rectangle(18, 16, Width - 36, 52);
                using (GraphicsPath path = RoundRect(box, 12))
                using (Brush fill = new SolidBrush(Color.FromArgb(220, 16, 12, 36)))
                using (Pen pen = new Pen(Color.FromArgb(180, 255, 255, 255)))
                using (Brush text = new SolidBrush(Color.White))
                using (Font font = new Font("Microsoft YaHei", 9f, FontStyle.Bold))
                {
                    g.FillPath(fill, path);
                    g.DrawPath(pen, path);
                    g.DrawString(bubble, font, text, new RectangleF(box.X + 8, box.Y + 8, box.Width - 16, box.Height - 12));
                }
            }
        }

        private static GraphicsPath RoundRect(Rectangle bounds, int radius)
        {
            int d = radius * 2;
            GraphicsPath path = new GraphicsPath();
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }
}
