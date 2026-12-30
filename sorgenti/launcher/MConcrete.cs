// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// MConcrete.exe: apre il programma, una sola pagina HTML contenuta qui dentro, in una finestra propria
// di Edge (o di Chrome). Non avvia server. In rete va solo la pagina,
// per leggere da GitHub se esiste una versione nuova. Scrive solo in %LOCALAPPDATA%\MConcrete:
//   app\      la pagina, piu' una copia per ogni file aperto con un doppio clic
//   profilo\  il profilo del browser, separato da quello di tutti i giorni (salvataggio automatico, preferenze)

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("MConcrete")]
[assembly: AssemblyProduct("MConcrete")]
[assembly: AssemblyDescription("Verifica e progetto delle armature di sezioni in cemento armato")]
[assembly: AssemblyCopyright("Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva")]
[assembly: AssemblyVersion("1.15.1.0")]
[assembly: AssemblyFileVersion("1.15.1.0")]

static class Program
{
    const string Slot = "/*PROGETTO*/null";
    const int MaxBytes = 30 * 1024 * 1024;

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            string home = Home();
            string app = Path.Combine(home, "app");
            Directory.CreateDirectory(app);
            byte[] page = Resource("pagina");
            if (args.Length == 0)
            {
                string file = Path.Combine(app, "MConcrete.html");
                if (!Same(file, page)) File.WriteAllBytes(file, page);
                Show(home, file);
                return 0;
            }
            Clean(app);
            string html = new UTF8Encoding(false).GetString(page);
            foreach (string a in args)
            {
                string file = Path.Combine(app, "apri-" + Hash(Path.GetFullPath(a).ToLowerInvariant()) + ".html");
                File.WriteAllText(file, WithFile(html, a), new UTF8Encoding(false));
                Show(home, file);
            }
            return 0;
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "MConcrete", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }

    /// <summary>
    /// Fino alla 1.4.1 il programma si chiamava ArmaSLU: la sua cartella prende il nome nuovo, con il lavoro salvato
    /// e le preferenze. Se e' ancora in uso si continua con quella vecchia e si riprova la volta dopo.
    /// </summary>
    static string Home()
    {
        string root = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
#if PROVA
        root = Environment.GetEnvironmentVariable("MCONCRETE_RADICE") ?? root;
#endif
        string home = Path.Combine(root, "MConcrete"), old = Path.Combine(root, "ArmaSLU");
        if (Directory.Exists(home) || !Directory.Exists(old)) return home;
        try { Directory.Move(old, home); return home; } catch (IOException) { return old; } catch (UnauthorizedAccessException) { return old; }
    }

    static byte[] Resource(string name)
    {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); }
    }

    static bool Same(string file, byte[] b)
    {
        if (!File.Exists(file) || new FileInfo(file).Length != b.Length) return false;
        byte[] a = File.ReadAllBytes(file);
        for (int i = 0; i < a.Length; i++) if (a[i] != b[i]) return false;
        return true;
    }

    /// <summary>Mette il file scelto dentro la pagina: i progetti come testo, gli altri tipi in base64.</summary>
    static string WithFile(string html, string path)
    {
        string name = Path.GetFileName(path), ext = Path.GetExtension(path).ToLowerInvariant();
        if (Array.IndexOf(new[] { ".mconcrete", ".armaslu", ".json", ".slu", ".dxf", ".xlsx", ".xlsm", ".csv", ".txt" }, ext) < 0)
            throw new Exception("MConcrete non apre i file «" + ext + "».\n\nSi possono aprire progetti .mconcrete e .armaslu, file .slu di VcaSlu, disegni .dxf e tabelle .xlsx o .csv.");
        if (!File.Exists(path)) throw new Exception("Il file non esiste:\n" + path);
        if (new FileInfo(path).Length > MaxBytes) throw new Exception("Il file è troppo grande per essere aperto:\n" + path);
        string text = ext == ".mconcrete" || ext == ".armaslu" || ext == ".json" ? File.ReadAllText(path, Encoding.UTF8) : Convert.ToBase64String(File.ReadAllBytes(path));
        int at = html.IndexOf(Slot, StringComparison.Ordinal);
        return html.Substring(0, at) + "{\"name\":" + Json(name) + ",\"text\":" + Json(text) + "}" + html.Substring(at + Slot.Length);
    }

    /// <summary>Nome breve e stabile: lo stesso file usa sempre la stessa copia.</summary>
    static string Hash(string t)
    {
        ulong h = 14695981039346656037UL;
        foreach (char c in t) unchecked { h = (h ^ c) * 1099511628211UL; }
        return h.ToString("x16");
    }

    static string Json(string t)
    {
        StringBuilder s = new StringBuilder(t.Length + 64).Append('"');
        foreach (char c in t)
        {
            if (c == '"' || c == '\\') s.Append('\\').Append(c);
            else if (c < ' ' || c == '<' || c == '\u2028' || c == '\u2029') s.Append("\\u").Append(((int)c).ToString("x4"));
            else s.Append(c);
        }
        return s.Append('"').ToString();
    }

    /// <summary>Toglie le copie delle aperture di oltre due settimane fa.</summary>
    static void Clean(string app)
    {
        foreach (string f in Directory.GetFiles(app, "apri-*.html"))
            try { if (File.GetLastWriteTime(f) < DateTime.Now.AddDays(-14)) File.Delete(f); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    static void Show(string home, string file)
    {
        string url = new Uri(file).AbsoluteUri, edge = Browser("msedge.exe", @"Microsoft\Edge\Application\msedge.exe"), chrome = Browser("chrome.exe", @"Google\Chrome\Application\chrome.exe");
        string exe = edge ?? chrome;
        // senza Edge ne' Chrome il programma funziona anche in una normale scheda del browser predefinito
        if (exe == null) { Process.Start(new ProcessStartInfo(file) { UseShellExecute = true }); return; }
        string profile = Path.Combine(home, edge != null ? "profilo" : "profilo-chrome");
        // la pagina disegna solo linee e testo: senza accelerazione grafica va veloce uguale e il driver video resta fuori
        List<string> a = new List<string> {
            "--app=\"" + url + "\"", "--user-data-dir=\"" + profile + "\"", "--no-first-run", "--no-default-browser-check", "--hide-crash-restore-bubble",
            "--disable-gpu", "--disable-sync", "--disable-extensions", "--disable-background-networking", "--disable-component-update", Placement(profile, Path.GetFileNameWithoutExtension(file))
        };
#if PROVA
        a.Add(Environment.GetEnvironmentVariable("MCONCRETE_PROVA") ?? "");
#endif
        Process.Start(new ProcessStartInfo(exe, string.Join(" ", a)) { UseShellExecute = false });
    }

    /// <summary>
    /// La finestra riapre dov'era: il browser ne salva la posizione ma, per le pagine locali, non la rilegge.
    /// La prima volta e' ampia ma dentro lo schermo, oppure ingrandita se lo schermo e' piccolo.
    /// </summary>
    static string Placement(string profile, string page)
    {
        float k;
        using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
        try
        {
            string p = File.ReadAllText(Path.Combine(profile, @"Default\Preferences"), Encoding.UTF8);
            int at = p.IndexOf("\"app_window_placement\"", StringComparison.Ordinal);
            if (at >= 0) foreach (string n in new[] { page, "MConcrete", "ArmaSLU" })
            {
                Match m = new Regex("app/" + n + "\":\\{\"html\":\\{([^}]*)\\}").Match(p, at);
                if (!m.Success) continue;
                string q = m.Groups[1].Value, max = q.Contains("\"maximized\":true") ? " --start-maximized" : "";
                int x = Number(q, "left"), y = Number(q, "top"), wd = Number(q, "right") - x, ht = Number(q, "bottom") - y;
                Rectangle bar = new Rectangle((int)((x + 40) * k), (int)(y * k), (int)(Math.Max(0, wd - 80) * k), (int)(30 * k));
                if (wd >= 400 && ht >= 300) foreach (Screen s in Screen.AllScreens) if (s.WorkingArea.IntersectsWith(bar)) return "--window-position=" + x + "," + y + " --window-size=" + wd + "," + ht + max;
                if (max != "") return max;
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        catch (FormatException) { }
        Rectangle r = Screen.PrimaryScreen.WorkingArea;
        int w = (int)(r.Width / k), h = (int)(r.Height / k);
        return w < 1500 || h < 860 ? "--start-maximized" : "--window-size=" + Math.Min(1560, w * 94 / 100) + "," + Math.Min(980, h * 94 / 100);
    }

    static int Number(string t, string key)
    {
        Match m = Regex.Match(t, "\"" + key + "\":(-?\\d+)");
        if (!m.Success) throw new FormatException();
        return int.Parse(m.Groups[1].Value);
    }

    static string Browser(string name, string tail)
    {
        foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine })
            using (RegistryKey k = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + name))
            {
                string p = k == null ? null : k.GetValue(null) as string;
                if (p != null && File.Exists(p = p.Trim('"'))) return p;
            }
        foreach (string v in new[] { "ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA" })
        {
            string d = Environment.GetEnvironmentVariable(v), p = d == null ? null : Path.Combine(d, tail);
            if (p != null && File.Exists(p)) return p;
        }
        return null;
    }
}
