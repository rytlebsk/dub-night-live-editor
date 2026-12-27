// 啟動程式：在背景帶起編輯器伺服器，用 Edge（或 Chrome）的應用模式開一個獨立視窗，視窗關掉就結束。
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Dub Night Live 編輯器")]
[assembly: AssemblyProduct("Dub Night Live 編輯器")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Launcher
{
    const string Name = "Dub Night Live 編輯器";
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);

    [STAThread]
    static int Main(string[] args)
    {
        bool first;
        using (var mutex = new Mutex(true, "Local\\DubNightLiveEditor", out first))
        {
            string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Dub Night Live Editor");
            string pidFile = Path.Combine(data, "window.pid");
            if (!first) { ShowExisting(pidFile); return 0; }
            try { Directory.CreateDirectory(data); Run(args, data, pidFile); return 0; }
            catch (Exception e) { Error("無法啟動。\n\n" + e.Message); return 1; }
            finally { try { File.Delete(pidFile); } catch { } }
        }
    }

    static void Run(string[] args, string data, string pidFile)
    {
        string here = AppDomain.CurrentDomain.BaseDirectory, app = Path.Combine(here, "app");
        var all = new[] { Path.Combine(app, "server.js"), "--no-open", "--with-parent", "--backups", Path.Combine(here, "backups") }.Concat(args);
        var info = new ProcessStartInfo(Path.Combine(app, "node.exe"), string.Join(" ", all.Select(Quote)))
        {
            WorkingDirectory = app, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        var errors = new StringBuilder();
        string url = null;
        using (var ready = new ManualResetEvent(false))
        using (var server = new Process { StartInfo = info, EnableRaisingEvents = true })
        {
            server.OutputDataReceived += (s, e) =>
            {
                var m = Regex.Match(e.Data ?? "", @"http://127\.0\.0\.1:\d+/");
                if (url == null && m.Success) { url = m.Value; ready.Set(); }
            };
            server.ErrorDataReceived += (s, e) => { lock (errors) if (e.Data != null && errors.Length < 2000) errors.AppendLine(e.Data); };
            server.Exited += (s, e) => { try { ready.Set(); } catch (ObjectDisposedException) { } };
            server.Start();
            server.BeginOutputReadLine();
            server.BeginErrorReadLine();
            try
            {
                ready.WaitOne(20000);
                if (url == null) { Thread.Sleep(200); lock (errors) throw new Exception(errors.Length > 0 ? errors.ToString() : "編輯器沒有回應。"); }
                OpenWindow(url, data, pidFile);
            }
            finally
            {
                // 關掉輸入管線，伺服器會寫完手上的存檔再結束。啟動程式若意外中止，管線也會跟著斷。
                try { server.StandardInput.Close(); } catch { }
                if (!server.WaitForExit(8000)) { try { server.Kill(); } catch { } }
            }
        }
    }

    static void OpenWindow(string url, string data, string pidFile)
    {
        string browser = FindBrowser();
        if (browser == null)
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            MessageBox.Show("找不到 Edge 或 Chrome，已改用預設瀏覽器開啟。\n\n用完後按「確定」關閉編輯器。", Name);
            return;
        }
        string profile = Path.Combine(data, "window");
        bool fresh = !Directory.Exists(profile);
        string options = "--app=" + url + " --user-data-dir=" + Quote(profile)
            + " --no-first-run --no-default-browser-check --disable-background-mode --disable-sync" + (fresh ? " --window-size=1440,900" : "");
        using (var window = Process.Start(new ProcessStartInfo(browser, options) { UseShellExecute = false }))
        {
            File.WriteAllText(pidFile, window.Id.ToString());
            window.WaitForExit();
        }
    }

    static void ShowExisting(string pidFile)
    {
        try
        {
            IntPtr window = Process.GetProcessById(int.Parse(File.ReadAllText(pidFile))).MainWindowHandle;
            if (IsIconic(window)) ShowWindow(window, 9);
            SetForegroundWindow(window);
        }
        catch { /* 還在啟動或正在關閉，不用再開一個 */ }
    }

    static string FindBrowser()
    {
        var roots = new[] { "ProgramFiles(x86)", "ProgramFiles", "ProgramW6432", "LOCALAPPDATA" }
            .Select(Environment.GetEnvironmentVariable).Where(r => !string.IsNullOrEmpty(r)).ToArray();
        return new[] { @"Microsoft\Edge\Application\msedge.exe", @"Google\Chrome\Application\chrome.exe" }
            .SelectMany(exe => roots.Select(r => Path.Combine(r, exe))).FirstOrDefault(File.Exists);
    }

    static string Quote(string s) { return "\"" + Regex.Replace(s, @"(\\*)(""|$)", m => m.Groups[1].Value + m.Groups[1].Value + (m.Groups[2].Value == "" ? "" : "\\\"")) + "\""; }
    static void Error(string text) { MessageBox.Show(text, Name, MessageBoxButtons.OK, MessageBoxIcon.Error); }
}
