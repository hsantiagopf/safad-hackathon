using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Safad")]
[assembly: AssemblyDescription("Safad: servidor integrado con la cuenta atrás de exámenes y el Pomodoro Flow")]
[assembly: AssemblyCompany("Parciales Universitarios")]
[assembly: AssemblyProduct("Safad")]
[assembly: AssemblyCopyright("Copyright © 2026")]
[assembly: AssemblyVersion("3.3.0.0")]
[assembly: AssemblyFileVersion("3.3.0.0")]

namespace ParcialesLauncher
{
    /// <summary>
    /// Archivos de la app (dist/) incrustados en el propio .exe como recursos "app/&lt;ruta&gt;".
    /// Así el ejecutable funciona desde cualquier carpeta (por ejemplo, el Escritorio).
    /// Se generan con launcher/build-exe.ps1.
    /// </summary>
    public static class EmbeddedAssets
    {
        private static readonly Assembly Asm = Assembly.GetExecutingAssembly();

        public static bool Available
        {
            get { return Asm.GetManifestResourceInfo("app/index.html") != null; }
        }

        public static byte[] TryGet(string relativePath)
        {
            string name = "app/" + relativePath.TrimStart('/').Replace('\\', '/');
            using (Stream s = Asm.GetManifestResourceStream(name))
            {
                if (s == null) return null;
                using (MemoryStream ms = new MemoryStream())
                {
                    s.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }

        public static byte[] TryGetIcon()
        {
            using (Stream s = Asm.GetManifestResourceStream("app.ico"))
            {
                if (s == null) return null;
                using (MemoryStream ms = new MemoryStream())
                {
                    s.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }
    }

    static class Program
    {
        // Respaldo si el .exe se compila sin recursos incrustados: servir dist/ junto al ejecutable
        // (o en ../dist si el ejecutable quedó dentro de la carpeta del proyecto). Nada depende
        // de rutas absolutas de una máquina concreta, así que esto funciona en cualquier clon.
        public static readonly string DistDir = ResolveDistDir();
        public static readonly string IconFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "launcher", "app.ico");

        private static string ResolveDistDir()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string[] candidates = new string[]
            {
                Path.Combine(baseDir, "dist"),
                Path.Combine(baseDir, "..", "dist"),
                Path.Combine(Directory.GetCurrentDirectory(), "dist")
            };
            foreach (string candidate in candidates)
            {
                string full = Path.GetFullPath(candidate);
                if (Directory.Exists(full)) return full;
            }
            return Path.GetFullPath(candidates[0]);
        }
        public const string AppUrl = "http://localhost:3040/";
        public const int Port = 3040;
        private const string MutexName = @"Local\SafadTrayMutex_safad";

        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool createdNew;
            using (Mutex mutex = new Mutex(true, MutexName, out createdNew))
            {
                if (!createdNew)
                {
                    // Ya está activo el servidor en la bandeja del sistema: abrir el navegador directamente
                    TrayAppContext.OpenBrowser();
                    return;
                }

                try
                {
                    if (!EmbeddedAssets.Available && !Directory.Exists(DistDir))
                    {
                        MessageBox.Show(
                            "No se encontró la carpeta compilada de la aplicación en:\n" + DistDir,
                            "Safad",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error
                        );
                        return;
                    }

                    using (TrayAppContext context = new TrayAppContext())
                    {
                        Application.Run(context);
                    }
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "Error al iniciar la aplicación:\n" + ex.Message,
                        "Safad",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
            }
        }
    }

    public class TrayAppContext : ApplicationContext
    {
        private NotifyIcon trayIcon;
        private ContextMenuStrip contextMenu;
        private EmbeddedHttpServer httpServer;

        public TrayAppContext()
        {
            // Servidor y navegador primero: crear el icono de bandeja (WinForms + extracción del
            // icono) cuesta ~130 ms y no debe retrasar la apertura de la app.
            httpServer = new EmbeddedHttpServer(Program.DistDir, Program.Port);
            httpServer.Start();

            OpenBrowser();

            InitializeTrayIcon();

            if (trayIcon != null)
            {
                trayIcon.ShowBalloonTip(
                    3500,
                    "Safad está activo",
                    "Haz clic derecho en este icono junto al reloj de Windows cuando quieras apagar el servidor.",
                    ToolTipIcon.Info
                );
            }

            Application.ApplicationExit += OnApplicationExit;
            SystemEvents.SessionEnding += OnSessionEnding;
        }

        private void InitializeTrayIcon()
        {
            contextMenu = new ContextMenuStrip();

            ToolStripMenuItem openItem = new ToolStripMenuItem("🚀 Abrir en el navegador");
            openItem.Font = new Font(openItem.Font, FontStyle.Bold);
            openItem.Click += (s, e) => OpenBrowser();

            ToolStripSeparator separator = new ToolStripSeparator();

            ToolStripMenuItem exitItem = new ToolStripMenuItem("🛑 Apagar servidor y salir");
            exitItem.ForeColor = Color.FromArgb(180, 20, 20);
            exitItem.Click += (s, e) => ShutdownAndExit();

            contextMenu.Items.Add(openItem);
            contextMenu.Items.Add(separator);
            contextMenu.Items.Add(exitItem);

            Icon appIcon = null;
            try
            {
                appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                appIcon = SystemIcons.Application;
            }

            trayIcon = new NotifyIcon
            {
                Icon = appIcon ?? SystemIcons.Application,
                Text = "Safad (Activo - Puerto 3040)",
                ContextMenuStrip = contextMenu,
                Visible = true
            };

            trayIcon.DoubleClick += (s, e) => OpenBrowser();
        }

        private void ShutdownAndExit()
        {
            if (trayIcon != null)
            {
                trayIcon.Visible = false;
            }

            if (httpServer != null)
            {
                httpServer.Stop();
            }

            Application.Exit();
        }

        private void OnSessionEnding(object sender, SessionEndingEventArgs e)
        {
            if (httpServer != null)
            {
                httpServer.Stop();
            }
            if (trayIcon != null)
            {
                trayIcon.Visible = false;
            }
        }

        private void OnApplicationExit(object sender, EventArgs e)
        {
            if (httpServer != null)
            {
                httpServer.Stop();
            }
            if (trayIcon != null)
            {
                trayIcon.Visible = false;
                trayIcon.Dispose();
                trayIcon = null;
            }
        }

        public static void OpenBrowser()
        {
            try
            {
                ProcessStartInfo browserPsi = new ProcessStartInfo
                {
                    FileName = Program.AppUrl,
                    UseShellExecute = true
                };
                Process.Start(browserPsi);
            }
            catch { }
        }
    }

    public class EmbeddedHttpServer
    {
        private readonly string rootDir;
        private readonly int port;
        private TcpListener listenerV4;
        private TcpListener listenerV6;
        private volatile bool isRunning;

        public EmbeddedHttpServer(string rootDir, int port)
        {
            this.rootDir = rootDir;
            this.port = port;
        }

        public void Start()
        {
            if (isRunning) return;
            isRunning = true;

            try
            {
                listenerV4 = new TcpListener(IPAddress.Loopback, port);
                listenerV4.Start();
                Thread t4 = new Thread(() => AcceptLoop(listenerV4)) { IsBackground = true };
                t4.Start();
            }
            catch { }

            try
            {
                listenerV6 = new TcpListener(IPAddress.IPv6Loopback, port);
                listenerV6.Start();
                Thread t6 = new Thread(() => AcceptLoop(listenerV6)) { IsBackground = true };
                t6.Start();
            }
            catch { }
        }

        public void Stop()
        {
            isRunning = false;
            try { if (listenerV4 != null) listenerV4.Stop(); } catch { }
            try { if (listenerV6 != null) listenerV6.Stop(); } catch { }
        }

        private void AcceptLoop(TcpListener listener)
        {
            while (isRunning)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch
                {
                    if (!isRunning) break;
                }
            }
        }

        private void HandleClient(object obj)
        {
            using (TcpClient client = (TcpClient)obj)
            {
                try
                {
                    client.ReceiveTimeout = 3000;
                    client.SendTimeout = 3000;

                    using (NetworkStream stream = client.GetStream())
                    using (StreamReader reader = new StreamReader(stream, Encoding.UTF8, false, 4096, true))
                    {
                        string requestLine = reader.ReadLine();
                        if (string.IsNullOrEmpty(requestLine)) return;

                        // Consumir cabeceras HTTP (solo interesa Host, para el rebote del callback de Spotify)
                        string headerLine;
                        string hostHeader = null;
                        while (!string.IsNullOrEmpty(headerLine = reader.ReadLine()))
                        {
                            if (headerLine.StartsWith("Host:", StringComparison.OrdinalIgnoreCase))
                            {
                                hostHeader = headerLine.Substring(5).Trim();
                            }
                        }

                        string[] parts = requestLine.Split(' ');
                        if (parts.Length < 2) return;

                        string rawTarget = parts[1];
                        string urlPath = rawTarget;
                        int qIdx = urlPath.IndexOf('?');
                        if (qIdx >= 0) urlPath = urlPath.Substring(0, qIdx);
                        urlPath = Uri.UnescapeDataString(urlPath);

                        // Spotify no admite "localhost" como redirect URI: vuelve a 127.0.0.1:<puerto>/callback.
                        // Se rebota a localhost:<puerto> (donde vive el localStorage de la app) conservando code y state.
                        if (IsSpotifyCallbackBounce(urlPath, hostHeader, rawTarget))
                        {
                            WriteRedirect(stream, "http://localhost:" + port + rawTarget);
                            return;
                        }

                        if (urlPath == "/" || string.IsNullOrEmpty(urlPath))
                        {
                            urlPath = "/index.html";
                        }

                        // 1) Servir desde los recursos incrustados en el .exe
                        if (EmbeddedAssets.Available)
                        {
                            if (urlPath.Equals("/favicon.ico", StringComparison.OrdinalIgnoreCase))
                            {
                                byte[] ico = EmbeddedAssets.TryGetIcon();
                                if (ico != null)
                                {
                                    WriteResponse(stream, "200 OK", "image/x-icon", ico);
                                    return;
                                }
                            }

                            string rel = urlPath.TrimStart('/');
                            byte[] data = EmbeddedAssets.TryGet(rel);
                            string servedPath = rel;
                            if (data == null)
                            {
                                // Fallback SPA a index.html
                                data = EmbeddedAssets.TryGet("index.html");
                                servedPath = "index.html";
                            }

                            if (data != null)
                            {
                                WriteResponse(stream, "200 OK", GetMimeType(Path.GetExtension(servedPath)), data);
                            }
                            else
                            {
                                WriteResponse(stream, "404 Not Found", "text/plain", Encoding.UTF8.GetBytes("Not Found"));
                            }
                            return;
                        }

                        // 2) Respaldo: servir desde la carpeta dist/ en disco
                        string filePath;
                        if (urlPath.Equals("/favicon.ico", StringComparison.OrdinalIgnoreCase) && File.Exists(Program.IconFile))
                        {
                            filePath = Program.IconFile;
                        }
                        else
                        {
                            string relativePath = urlPath.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
                            filePath = Path.GetFullPath(Path.Combine(rootDir, relativePath));

                            // Seguridad: evitar salir de rootDir
                            if (!filePath.StartsWith(Path.GetFullPath(rootDir), StringComparison.OrdinalIgnoreCase))
                            {
                                WriteResponse(stream, "403 Forbidden", "text/plain", Encoding.UTF8.GetBytes("Forbidden"));
                                return;
                            }

                            if (!File.Exists(filePath))
                            {
                                // Fallback SPA a index.html
                                filePath = Path.Combine(rootDir, "index.html");
                            }
                        }

                        if (File.Exists(filePath))
                        {
                            byte[] content = File.ReadAllBytes(filePath);
                            string mimeType = GetMimeType(Path.GetExtension(filePath));
                            WriteResponse(stream, "200 OK", mimeType, content);
                        }
                        else
                        {
                            WriteResponse(stream, "404 Not Found", "text/plain", Encoding.UTF8.GetBytes("Not Found"));
                        }
                    }
                }
                catch { }
            }
        }

        private bool IsSpotifyCallbackBounce(string urlPath, string hostHeader, string rawTarget)
        {
            if (urlPath != "/callback" || hostHeader == null) return false;

            string host = hostHeader.ToLowerInvariant();
            if (host != "127.0.0.1:" + port && host != "[::1]:" + port) return false;

            if (rawTarget != "/callback" && !rawTarget.StartsWith("/callback?", StringComparison.Ordinal)) return false;

            // Solo ASCII visible: sin espacios, controles ni CR/LF que permitan inyectar cabeceras
            foreach (char c in rawTarget)
            {
                if (c < 0x21 || c > 0x7E) return false;
            }
            return true;
        }

        private void WriteRedirect(NetworkStream stream, string location)
        {
            byte[] body = Encoding.ASCII.GetBytes("Redirecting");
            string headers =
                "HTTP/1.1 302 Found\r\n" +
                "Location: " + location + "\r\n" +
                "Content-Type: text/plain; charset=utf-8\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Cache-Control: no-store\r\n" +
                "Referrer-Policy: no-referrer\r\n" +
                "Connection: close\r\n\r\n";

            byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
            stream.Write(headerBytes, 0, headerBytes.Length);
            stream.Write(body, 0, body.Length);
            stream.Flush();
        }

        private void WriteResponse(NetworkStream stream, string status, string contentType, byte[] body)
        {
            string headers =
                "HTTP/1.1 " + status + "\r\n" +
                "Content-Type: " + contentType + "\r\n" +
                "Content-Length: " + body.Length + "\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n";

            byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
            stream.Write(headerBytes, 0, headerBytes.Length);
            stream.Write(body, 0, body.Length);
            stream.Flush();
        }

        private string GetMimeType(string ext)
        {
            switch ((ext ?? "").ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "application/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".ico": return "image/x-icon";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".woff": return "font/woff";
                case ".woff2": return "font/woff2";
                default: return "application/octet-stream";
            }
        }
    }
}
