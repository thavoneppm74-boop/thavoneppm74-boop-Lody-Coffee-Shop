import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import {
  attachGeminiLiveWs,
  handleVoiceHttpRequest,
} from './server/geminiVoiceBridge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIST_DIR = path.resolve(__dirname, 'dist');
const INDEX_FILE = path.join(DIST_DIR, 'index.html');
const PID_FILE = path.join(__dirname, '.sabaidee-lody-cafe.pid');
function parseValidPort(raw) {
  if (raw === undefined || raw === null) return 0;
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) return 0;
  const n = Number.parseInt(s, 10);
  return n >= 1 && n <= 65535 ? n : 0;
}

function parseCliOption(name) {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith(`--${name}=`)) {
      return arg.slice(name.length + 3);
    }
    if (arg === `--${name}` && i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      return argv[i + 1];
    }
  }
  return '';
}

function parsePositionalPort() {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('-')) continue;
    const p = parseValidPort(arg);
    if (p) return p;
  }
  return 0;
}

function parsePositionalHost() {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('-')) continue;
    if (arg === 'localhost' || /^(\d{1,3}\.){3}\d{1,3}$/.test(arg) || arg === '::') {
      return arg;
    }
  }
  return '';
}

const IS_CLOUD_RUN = Boolean(
  process.env.K_SERVICE ||
    process.env.CLOUD_RUN_JOB ||
    process.env.NGINX_PORT ||
    process.env.DEFAULT_APP_PORT
);
const CLI_PORT =
  parseValidPort(parseCliOption('port')) ||
  parseValidPort(process.env.npm_config_port) ||
  parsePositionalPort();
const HAS_EXPLICIT_PORT = CLI_PORT > 0;
const FALLBACK_APP_PORT = parseValidPort(process.env.DEFAULT_APP_PORT) || 3000;
const NGINX_PORT = parseValidPort(process.env.NGINX_PORT);
const ENV_PORT = parseValidPort(process.env.PORT);

// Behind an nginx proxy (where PORT === NGINX_PORT, e.g. 8080), bind to DEFAULT_APP_PORT (3000).
// On standalone Cloud Run (no NGINX_PORT), bind directly to PORT (8080).
let activePort =
  CLI_PORT ||
  (NGINX_PORT && ENV_PORT === NGINX_PORT ? FALLBACK_APP_PORT : ENV_PORT) ||
  FALLBACK_APP_PORT;
const PORT = activePort;

const rawNpmHost =
  process.env.npm_config_host &&
  process.env.npm_config_host !== 'true' &&
  process.env.npm_config_host !== 'false'
    ? process.env.npm_config_host.trim()
    : '';
const CLI_HOST = parseCliOption('host') || rawNpmHost || parsePositionalHost();
const HOST = CLI_HOST || (IS_CLOUD_RUN ? '0.0.0.0' : process.env.HOST || '0.0.0.0');
const ARGS = new Set(process.argv.slice(2));

function getDataDir() {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'SabaideeLodyCafeShop');
  }
  return __dirname;
}

function getAppBrowserProfileDir() {
  return path.join(getDataDir(), 'AppProfile');
}

function getAppScreen2BrowserProfileDir() {
  return path.join(getDataDir(), 'AppProfileScreen2');
}

function getDisplayAutostartFile() {
  return path.join(getDataDir(), 'display-autostart.json');
}

function readDisplayAutostartConfig() {
  const defaults = { enabled: false, preset: 'customer_display', branchId: 'main' };
  try {
    const fp = getDisplayAutostartFile();
    if (!fs.existsSync(fp)) return defaults;
    const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return {
      enabled: Boolean(raw?.enabled),
      preset: typeof raw?.preset === 'string' && raw.preset ? raw.preset : 'customer_display',
      branchId: typeof raw?.branchId === 'string' && raw.branchId ? raw.branchId : 'main',
    };
  } catch {
    return defaults;
  }
}

function writeDisplayAutostartConfig(cfg) {
  try {
    fs.mkdirSync(getDataDir(), { recursive: true });
    const clean = {
      enabled: Boolean(cfg?.enabled),
      preset: typeof cfg?.preset === 'string' && cfg.preset ? cfg.preset : 'customer_display',
      branchId: typeof cfg?.branchId === 'string' && cfg.branchId ? cfg.branchId : 'main',
    };
    fs.writeFileSync(getDisplayAutostartFile(), JSON.stringify(clean, null, 2), 'utf8');
    return clean;
  } catch {
    return { enabled: false, preset: 'customer_display', branchId: 'main' };
  }
}

function buildDisplayPresetPath(preset, branchId) {
  const bParam = branchId ? `&branch=${encodeURIComponent(branchId)}` : '';
  if (preset === 'tables_display') return `/?view=tables_display${bParam}`;
  if (preset === 'kds_kitchen') return `/?view=kds&kiosk=1&station=kitchen${bParam}`;
  if (preset === 'kds_bar') return `/?view=kds&kiosk=1&station=bar${bParam}`;
  if (preset === 'kds_dessert') return `/?view=kds&kiosk=1&station=dessert${bParam}`;
  if (preset === 'kds_all') return `/?view=kds&kiosk=1&station=all${bParam}`;
  return `/?view=customer_display${bParam}`;
}

function detectWindowsSecondaryScreenAndRunning() {
  if (process.platform !== 'win32') return { secondary: null, running: false };
  try {
    const ps = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "$sec = [System.Windows.Forms.Screen]::AllScreens | Where-Object { -not $_.Primary } | Select-Object -First 1",
      "$running = [bool](Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*AppProfileScreen2*' } | Select-Object -First 1)",
      "$obj = @{ running = $running; x = if ($sec) { [int]$sec.WorkingArea.X } else { $null }; y = if ($sec) { [int]$sec.WorkingArea.Y } else { $null }; w = if ($sec) { [int]$sec.WorkingArea.Width } else { $null }; h = if ($sec) { [int]$sec.WorkingArea.Height } else { $null } }",
      "$obj | ConvertTo-Json -Compress",
    ].join('; ');
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { encoding: 'utf8', timeout: 3500, windowsHide: true }
    ).trim();
    if (!out) return { secondary: null, running: false };
    const parsed = JSON.parse(out);
    const hasCoords =
      Number.isFinite(parsed?.x) &&
      Number.isFinite(parsed?.y) &&
      Number.isFinite(parsed?.w) &&
      Number.isFinite(parsed?.h) &&
      parsed.w > 0 &&
      parsed.h > 0;
    return {
      running: Boolean(parsed?.running),
      secondary: hasCoords ? { x: parsed.x, y: parsed.y, w: parsed.w, h: parsed.h } : null,
    };
  } catch {
    return { secondary: null, running: false };
  }
}

let screen2LastSpawnAt = 0;

function launchScreen2IfConfigured(force = false) {
  if (process.platform !== 'win32' || IS_CLOUD_RUN) return false;
  const cfg = readDisplayAutostartConfig();
  if (!cfg.enabled) return false;
  if (!force && Date.now() - screen2LastSpawnAt < 15000) return false;

  const browser = findWindowsChromiumBrowser();
  if (!browser) return false;

  const { secondary, running } = detectWindowsSecondaryScreenAndRunning();
  if (!secondary || running) return false;

  const profile2 = getAppScreen2BrowserProfileDir();
  try {
    fs.mkdirSync(profile2, { recursive: true });
  } catch {}

  const screen2Url = `http://localhost:${PORT}${buildDisplayPresetPath(cfg.preset, cfg.branchId)}`;
  try {
    const child = spawn(
      browser,
      [
        `--app=${screen2Url}`,
        `--user-data-dir=${profile2}`,
        `--window-position=${secondary.x},${secondary.y}`,
        `--window-size=${secondary.w},${secondary.h}`,
        '--start-maximized',
        '--no-first-run',
        '--no-default-browser-check',
      ],
      {
        cwd: path.dirname(browser),
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      }
    );
    child.unref();
    screen2LastSpawnAt = Date.now();
    return true;
  } catch {
    return false;
  }
}

function findWindowsChromiumBrowser() {
  if (process.platform !== 'win32') return '';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const la = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    la ? path.join(la, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    la ? path.join(la, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') : '',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  return '';
}

function runLaunchCommand() {
  try {
    launchScreen2IfConfigured(false);
  } catch {}
  const appUrl = `http://localhost:${PORT}`;
  if (process.platform === 'win32') {
    const browser = findWindowsChromiumBrowser();
    if (browser) {
      const profileDir = getAppBrowserProfileDir();
      try {
        fs.mkdirSync(profileDir, { recursive: true });
      } catch {}
      const child = spawn(
        browser,
        [
          `--app=${appUrl}`,
          `--user-data-dir=${profileDir}`,
          '--start-maximized',
          '--no-first-run',
          '--no-default-browser-check',
        ],
        {
          cwd: path.dirname(browser),
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        }
      );
      child.unref();
      process.exit(0);
    }
    const fallback = spawn('cmd.exe', ['/c', 'start', '', appUrl], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    fallback.unref();
    process.exit(0);
  }
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  try {
    const child = spawn(opener, [appUrl], { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {}
  process.exit(0);
}

function checkHealth(port, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/healthz',
        method: 'GET',
        timeout: timeoutMs,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (res.statusCode === 200 && parsed && parsed.app === 'SabaideeLodyCafeShop') {
              resolve({ state: 'ok', pid: Number(parsed.pid) || 0 });
              return;
            }
          } catch {
            // Non-JSON response from a different server
          }
          resolve({ state: 'other', pid: 0 });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ state: 'down', pid: 0 });
    });
    req.on('error', () => {
      resolve({ state: 'down', pid: 0 });
    });
    req.end();
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tryKillPid(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try {
    process.kill(pid);
    return true;
  } catch {
    return false;
  }
}

async function runStopCommand() {
  let stopped = false;
  for (const pf of [PID_FILE]) {
    if (fs.existsSync(pf)) {
      try {
        const raw = fs.readFileSync(pf, 'utf8').trim();
        const pid = Number.parseInt(raw, 10);
        if (tryKillPid(pid)) stopped = true;
      } catch {
        // Ignore read error
      }
      try {
        fs.unlinkSync(pf);
      } catch {
        // Ignore unlink error
      }
    }
  }

  if (!stopped) {
    const h = await checkHealth(PORT, 1200);
    if (h.state === 'ok' && h.pid && tryKillPid(h.pid)) {
      stopped = true;
    }
  }

  if (stopped) {
    console.log('[Lody Coffee Shop] Background POS server stopped cleanly.');
  } else {
    console.log('[Lody Coffee Shop] Server is not currently running.');
  }
  process.exit(0);
}

async function runDaemonCommand() {
  if (!fs.existsSync(INDEX_FILE)) {
    console.error('[Lody Coffee Shop] Build folder "dist/index.html" was not found.');
    console.error('Please run Install-Sabaidee-Lody-Cafe-Shop.bat (Windows) or "npm install && npm run build" first.');
    process.exit(1);
  }

  const initial = await checkHealth(PORT, 1200);
  if (initial.state === 'ok') {
    console.log(`[Lody Coffee Shop] Server already running at http://localhost:${PORT} (PID ${initial.pid}).`);
    process.exit(0);
  }
  if (initial.state === 'other') {
    console.error(`[Lody Coffee Shop] Port ${PORT} is already in use by another app.`);
    console.error('Please stop the other app first or set a different PORT (e.g. PORT=3001).');
    process.exit(2);
  }

  const dataDir = getDataDir();
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch {
    // Fallback handled below
  }

  let logDir = dataDir;
  let outFd = 'ignore';
  let errFd = 'ignore';
  const openLogPair = (dir) => {
    const o = fs.openSync(path.join(dir, 'server.log'), 'w');
    const e = fs.openSync(path.join(dir, 'server-err.log'), 'w');
    return [o, e];
  };
  try {
    [outFd, errFd] = openLogPair(dataDir);
  } catch {
    logDir = __dirname;
    try {
      [outFd, errFd] = openLogPair(__dirname);
    } catch {
      outFd = 'ignore';
      errFd = 'ignore';
    }
  }

  const child = spawn(process.execPath, [__filename], {
    cwd: __dirname,
    env: { ...process.env, PORT: String(PORT), HOST },
    detached: true,
    windowsHide: true,
    stdio: ['ignore', outFd, errFd],
  });
  child.unref();

  if (typeof outFd === 'number') {
    try { fs.closeSync(outFd); } catch {}
  }
  if (typeof errFd === 'number') {
    try { fs.closeSync(errFd); } catch {}
  }

  for (let i = 0; i < 24; i++) {
    await sleep(500);
    const h = await checkHealth(PORT, 1000);
    if (h.state === 'ok') {
      console.log(`[Lody Coffee Shop] Background server started at http://localhost:${PORT} (PID ${h.pid}).`);
      process.exit(0);
    }
  }

  console.error(`[Lody Coffee Shop] Background server failed to start on port ${PORT}.`);
  const errFile = path.join(logDir, 'server-err.log');
  if (fs.existsSync(errFile)) {
    try {
      const txt = fs.readFileSync(errFile, 'utf8').trim();
      if (txt) console.error(txt);
    } catch {}
  }
  process.exit(1);
}

function getArgFlag(name, defaultVal) {
  if (ARGS.has(`--${name}`)) return true;
  if (ARGS.has(`--no-${name}`)) return false;
  return defaultVal;
}

function getArgValue(prefix) {
  for (const a of process.argv.slice(2)) {
    if (a.startsWith(prefix)) return a.slice(prefix.length);
  }
  return '';
}

function openWindowsFirewallRule(port, nodeExePath) {
  if (process.platform !== 'win32') {
    console.log('[Lody Coffee Shop] Windows Firewall helper is for Windows only.');
    return true;
  }
  const safePort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 3000;
  const ruleName = `Lody Coffee Shop POS (Port ${safePort})`;
  const nodeRuleName = 'Lody Coffee Shop POS (Node.js)';
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    `$port = ${safePort}`,
    `$ruleName = '${ruleName}'`,
    `$nodeRuleName = '${nodeRuleName}'`,
    '$nodeExe = $env:SL_NODE_EXE',
    '$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
    '',
    '$cmds = @(',
    '  "chcp 65001 >nul"',
    '  "set `"RC=0`""',
    '  "netsh advfirewall firewall delete rule name=`"$ruleName`" >nul 2>nul"',
    '  "netsh advfirewall firewall add rule name=`"$ruleName`" dir=in action=allow protocol=TCP localport=$port profile=private,domain,public enable=yes"',
    '  "if errorlevel 1 set `"RC=1`""',
    ')',
    'if ($nodeExe -and (Test-Path -LiteralPath $nodeExe)) {',
    '  $cmds += "netsh advfirewall firewall delete rule name=`"$nodeRuleName`" >nul 2>nul"',
    '  $cmds += "netsh advfirewall firewall add rule name=`"$nodeRuleName`" dir=in action=allow program=`"$nodeExe`" profile=private,domain,public enable=yes"',
    '  $cmds += "if errorlevel 1 set `"RC=1`""',
    '}',
    '$batchPath = Join-Path $env:TEMP ("sabaidee_lody_fw_" + $PID + ".cmd")',
    '$lines = @("@echo off") + $cmds + @("exit /b %RC%")',
    '$utf8NoBom = New-Object System.Text.UTF8Encoding($false)',
    '[System.IO.File]::WriteAllLines($batchPath, $lines, $utf8NoBom)',
    'try {',
    '  if ($isAdmin) {',
    '    $p = Start-Process -FilePath "cmd.exe" -ArgumentList @("/c", "`"$batchPath`"") -WindowStyle Hidden -Wait -PassThru',
    '  } else {',
    '    Write-Host "      - Requesting Windows Firewall permission (please click Yes on UAC prompt)..."',
    '    $p = Start-Process -FilePath "cmd.exe" -ArgumentList @("/c", "`"$batchPath`"") -Verb RunAs -WindowStyle Hidden -Wait -PassThru',
    '  }',
    '  if ($p.ExitCode -ne 0) { exit $p.ExitCode }',
    '  Write-Host ("      - Firewall : Allowed inbound TCP port " + $port + " (Private/Domain/Public)")',
    '} finally {',
    '  Remove-Item -LiteralPath $batchPath -Force -ErrorAction SilentlyContinue',
    '}',
  ].join('\r\n');

  const tmpPs = path.join(os.tmpdir(), `sabaidee_lody_fw_${process.pid}.ps1`);
  try {
    fs.writeFileSync(tmpPs, `\uFEFF${psScript}\r\n`, 'utf8');
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpPs],
      {
        stdio: 'inherit',
        env: { ...process.env, SL_NODE_EXE: nodeExePath || process.execPath },
      }
    );
    return true;
  } catch (err) {
    console.warn('[Lody Coffee Shop] Could not add Windows Firewall rule automatically:', err?.message || err);
    return false;
  } finally {
    try { fs.unlinkSync(tmpPs); } catch {}
  }
}

function runSetupWizardCommand() {
  const outFile = getArgValue('--out=');
  const defaults = {
    desktop: true,
    startmenu: true,
    taskbar: true,
    startup: true,
    firewall: true,
    launch: true,
    cancelled: false,
  };

  const writeResult = (opts) => {
    const content = [
      `OPT_DESKTOP=${opts.desktop ? '1' : '0'}`,
      `OPT_STARTMENU=${opts.startmenu ? '1' : '0'}`,
      `OPT_TASKBAR=${opts.taskbar ? '1' : '0'}`,
      `OPT_STARTUP=${opts.startup ? '1' : '0'}`,
      `OPT_FIREWALL=${opts.firewall ? '1' : '0'}`,
      `OPT_LAUNCH=${opts.launch ? '1' : '0'}`,
      `OPT_CANCELLED=${opts.cancelled ? '1' : '0'}`,
    ].join('\r\n') + '\r\n';
    if (outFile) {
      fs.writeFileSync(outFile, content, 'ascii');
    } else {
      console.log(content);
    }
  };

  if (process.platform !== 'win32') {
    writeResult(defaults);
    process.exit(0);
  }

  const resJsonPath = path.join(os.tmpdir(), `sabaidee_lody_wiz_res_${process.pid}.json`);
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    '[System.Windows.Forms.Application]::EnableVisualStyles()',
    '',
    '$form = New-Object System.Windows.Forms.Form',
    '$form.Text = "Lody Coffee Shop - Setup Options"',
    '$form.Size = New-Object System.Drawing.Size(500, 430)',
    '$form.StartPosition = "CenterScreen"',
    '$form.FormBorderStyle = "FixedDialog"',
    '$form.MaximizeBox = $false',
    '$form.MinimizeBox = $false',
    '$form.TopMost = $true',
    '$form.BackColor = [System.Drawing.Color]::FromArgb(250, 247, 242)',
    '',
    '$header = New-Object System.Windows.Forms.Panel',
    '$header.Dock = "Top"',
    '$header.Height = 68',
    '$header.BackColor = [System.Drawing.Color]::FromArgb(20, 83, 45)',
    '$form.Controls.Add($header)',
    '',
    '$title = New-Object System.Windows.Forms.Label',
    '$title.Text = "Lody Coffee Shop"',
    '$title.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)',
    '$title.ForeColor = [System.Drawing.Color]::White',
    '$title.Location = New-Object System.Drawing.Point(20, 12)',
    '$title.AutoSize = $true',
    '$header.Controls.Add($title)',
    '',
    '$sub = New-Object System.Windows.Forms.Label',
    '$sub.Text = "Choose installation options before opening the app:"',
    '$sub.Font = New-Object System.Drawing.Font("Segoe UI", 9)',
    '$sub.ForeColor = [System.Drawing.Color]::FromArgb(220, 252, 231)',
    '$sub.Location = New-Object System.Drawing.Point(21, 40)',
    '$sub.AutoSize = $true',
    '$header.Controls.Add($sub)',
    '',
    '$makeCheck = {',
    '  param($y, $text, $checked)',
    '  $cb = New-Object System.Windows.Forms.CheckBox',
    '  $cb.Text = $text',
    '  $cb.Checked = $checked',
    '  $cb.Location = New-Object System.Drawing.Point(24, $y)',
    '  $cb.Size = New-Object System.Drawing.Size(442, 30)',
    '  $cb.Font = New-Object System.Drawing.Font("Segoe UI", 10)',
    '  $cb.ForeColor = [System.Drawing.Color]::FromArgb(26, 36, 30)',
    '  $form.Controls.Add($cb)',
    '  return $cb',
    '}',
    '',
    '$cbDesktop   = & $makeCheck 88  "Create Desktop icon (Lody Coffee Shop)" $true',
    '$cbStartMenu = & $makeCheck 124 "Add shortcut to Windows Start Menu" $true',
    '$cbTaskbar   = & $makeCheck 160 "Pin to Taskbar (opens pin helper on Windows 11)" $true',
    '$cbStartup   = & $makeCheck 196 "Auto-start server when Windows starts (Startup)" $true',
    `$cbFirewall  = & $makeCheck 232 "Allow Wi-Fi QR in Windows Firewall (Port ${PORT} - UAC prompt)" $true`,
    '$cbLaunch    = & $makeCheck 268 "Launch Lody Coffee Shop immediately after install" $true',
    '',
    '$note = New-Object System.Windows.Forms.Label',
    '$note.Text = "Tip: Allow Windows Firewall so phones & tablets on the same Wi-Fi can scan the QR code. You can also run Allow-WiFi-QR-Firewall.bat anytime later."',
    '$note.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)',
    '$note.ForeColor = [System.Drawing.Color]::FromArgb(92, 102, 94)',
    '$note.Location = New-Object System.Drawing.Point(24, 306)',
    '$note.Size = New-Object System.Drawing.Size(440, 34)',
    '$form.Controls.Add($note)',
    '',
    '$btnCancel = New-Object System.Windows.Forms.Button',
    '$btnCancel.Text = "Cancel"',
    '$btnCancel.Size = New-Object System.Drawing.Size(96, 34)',
    '$btnCancel.Location = New-Object System.Drawing.Point(248, 348)',
    '$btnCancel.FlatStyle = "Flat"',
    '$btnCancel.BackColor = [System.Drawing.Color]::White',
    '$btnCancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel',
    '$form.Controls.Add($btnCancel)',
    '',
    '$btnOk = New-Object System.Windows.Forms.Button',
    '$btnOk.Text = "Install & Continue"',
    '$btnOk.Size = New-Object System.Drawing.Size(120, 34)',
    '$btnOk.Location = New-Object System.Drawing.Point(352, 348)',
    '$btnOk.FlatStyle = "Flat"',
    '$btnOk.BackColor = [System.Drawing.Color]::FromArgb(20, 83, 45)',
    '$btnOk.ForeColor = [System.Drawing.Color]::White',
    '$btnOk.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)',
    '$btnOk.DialogResult = [System.Windows.Forms.DialogResult]::OK',
    '$form.Controls.Add($btnOk)',
    '',
    '$form.AcceptButton = $btnOk',
    '$form.CancelButton = $btnCancel',
    '$form.Add_Shown({ $form.Activate() })',
    '$dr = $form.ShowDialog()',
    '$res = @{',
    '  desktop   = [bool]$cbDesktop.Checked',
    '  startmenu = [bool]$cbStartMenu.Checked',
    '  taskbar   = [bool]$cbTaskbar.Checked',
    '  startup   = [bool]$cbStartup.Checked',
    '  firewall  = [bool]$cbFirewall.Checked',
    '  launch    = [bool]$cbLaunch.Checked',
    '  cancelled = ($dr -ne [System.Windows.Forms.DialogResult]::OK)',
    '}',
    '$json = $res | ConvertTo-Json -Compress',
    '[System.IO.File]::WriteAllText($env:SL_WIZ_OUT, $json, [System.Text.Encoding]::UTF8)',
  ].join('\r\n');

  const tmpPs = path.join(os.tmpdir(), `sabaidee_lody_wiz_${process.pid}.ps1`);
  try {
    fs.writeFileSync(tmpPs, `\uFEFF${psScript}\r\n`, 'utf8');
    execFileSync(
      'powershell.exe',
      ['-STA', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpPs],
      {
        stdio: 'inherit',
        env: { ...process.env, SL_WIZ_OUT: resJsonPath },
      }
    );
    if (fs.existsSync(resJsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(resJsonPath, 'utf8'));
      writeResult({
        desktop: Boolean(parsed.desktop),
        startmenu: Boolean(parsed.startmenu),
        taskbar: Boolean(parsed.taskbar),
        startup: Boolean(parsed.startup),
        firewall: Boolean(parsed.firewall),
        launch: Boolean(parsed.launch),
        cancelled: Boolean(parsed.cancelled),
      });
    } else {
      writeResult(defaults);
    }
  } catch {
    // Fallback to defaults if GUI cannot be opened in headless session
    writeResult(defaults);
  } finally {
    try { fs.unlinkSync(tmpPs); } catch {}
    try { fs.unlinkSync(resJsonPath); } catch {}
  }
  process.exit(0);
}

function runInstallShortcutsCommand() {
  if (process.platform !== 'win32') {
    console.log('[Lody Coffee Shop] Shortcut installer is for Windows only.');
    process.exit(0);
  }

  const optDesktop = getArgFlag('desktop', true);
  const optStartMenu = getArgFlag('startmenu', true);
  const optTaskbar = getArgFlag('taskbar', false);
  const optStartup = getArgFlag('startup', true);
  const optFirewall = getArgFlag('firewall', false);

  const dataDir = getDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  const appProfileDir = getAppBrowserProfileDir();
  fs.mkdirSync(appProfileDir, { recursive: true });

  // Copy real multi-resolution Windows icon into %LOCALAPPDATA%\SabaideeLodyCafeShop\sabaidee-lody-cafe.ico
  let dstIco = '';
  const candidateIcos = [
    path.join(__dirname, 'public', 'sabaidee-lody-cafe.ico'),
    path.join(DIST_DIR, 'sabaidee-lody-cafe.ico'),
  ];
  for (const src of candidateIcos) {
    if (fs.existsSync(src)) {
      dstIco = path.join(dataDir, 'sabaidee-lody-cafe.ico');
      fs.copyFileSync(src, dstIco);
      break;
    }
  }

  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    "$appDir = $env:SL_APP_DIR",
    "$srvScript = $env:SL_SRV_SCRIPT",
    "$nodeExe = $env:SL_NODE_EXE",
    "$appUrl = $env:SL_APP_URL",
    "$appProfileDir = $env:SL_PROFILE_DIR",
    "$icoPath = $env:SL_ICO_PATH",
    "$optDesktop = ($env:SL_OPT_DESKTOP -eq '1')",
    "$optStartMenu = ($env:SL_OPT_STARTMENU -eq '1')",
    "$optTaskbar = ($env:SL_OPT_TASKBAR -eq '1')",
    "$optStartup = ($env:SL_OPT_STARTUP -eq '1')",
    "$iconLoc = if ($icoPath -and (Test-Path -LiteralPath $icoPath)) { $icoPath + ',0' } else { $null }",
    "",
    "$pf = [Environment]::GetFolderPath('ProgramFiles')",
    "$pf86 = [Environment]::GetFolderPath('ProgramFilesX86')",
    "$la = [Environment]::GetFolderPath('LocalApplicationData')",
    "$browser = $null",
    "$candidates = @(",
    "  (Join-Path $pf 'Google\\Chrome\\Application\\chrome.exe'),",
    "  (Join-Path $pf86 'Google\\Chrome\\Application\\chrome.exe'),",
    "  (Join-Path $la 'Google\\Chrome\\Application\\chrome.exe'),",
    "  (Join-Path $pf 'Microsoft\\Edge\\Application\\msedge.exe'),",
    "  (Join-Path $pf86 'Microsoft\\Edge\\Application\\msedge.exe'),",
    "  (Join-Path $pf 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),",
    "  (Join-Path $la 'BraveSoftware\\Brave-Browser\\Application\\brave.exe')",
    ")",
    "foreach ($c in $candidates) {",
    "  if ($c -and (Test-Path -LiteralPath $c)) { $browser = $c; break }",
    "}",
    "",
    "$ws = New-Object -ComObject WScript.Shell",
    "$desktop = [Environment]::GetFolderPath('Desktop')",
    "$programs = [Environment]::GetFolderPath('Programs')",
    "$startup = [Environment]::GetFolderPath('Startup')",
    "",
    "# Remove stale fake taskbar file for this app only (never touch other apps)",
    "foreach ($staleName in @('Sabaidee Lody & Café Shop.lnk', 'Lody Coffee Shop.lnk')) {",
    "  $stalePin = Join-Path $env:APPDATA ('Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar\\' + $staleName)",
    "  if (Test-Path -LiteralPath $stalePin) { Remove-Item -LiteralPath $stalePin -Force -ErrorAction SilentlyContinue }",
    "}",
    "",
    "$destDirs = New-Object System.Collections.Generic.List[string]",
    "if ($optDesktop -and $desktop -and (Test-Path -LiteralPath $desktop)) {",
    "  $destDirs.Add($desktop)",
    "  foreach ($alt in @((Join-Path $env:USERPROFILE 'Desktop'), (Join-Path $env:USERPROFILE 'OneDrive\\Desktop'))) {",
    "    if ($alt -and ($alt -ne $desktop) -and ((Test-Path -LiteralPath (Join-Path $alt 'Lody Coffee Shop.lnk')) -or (Test-Path -LiteralPath (Join-Path $alt 'Sabaidee Lody & Café Shop.lnk')))) {",
    "      $destDirs.Add($alt)",
    "    }",
    "  }",
    "}",
    "if (($optStartMenu -or $optTaskbar) -and $programs -and (Test-Path -LiteralPath $programs)) {",
    "  $destDirs.Add($programs)",
    "}",
    "",
    "$createdLnk = $null",
    "foreach ($dir in $destDirs) {",
    "  foreach ($existingSc in @('Sabaidee Lody & Café Shop.lnk', 'Sabaidee Lody & Café Shop.url', 'Lody Coffee Shop.lnk', 'Lody Coffee Shop.url')) {",
    "    $lp = Join-Path $dir $existingSc",
    "    if (Test-Path -LiteralPath $lp) { Remove-Item -LiteralPath $lp -Force -ErrorAction SilentlyContinue }",
    "  }",
    "  $targetLnk = Join-Path $dir 'Lody Coffee Shop.lnk'",
    "  $targetUrl = Join-Path $dir 'Lody Coffee Shop.url'",
    "  if ($browser) {",
    "    $lnk = $ws.CreateShortcut($targetLnk)",
    "    $lnk.TargetPath = $browser",
    "    $lnk.Arguments = '--app=' + $appUrl + ' --user-data-dir=\"' + $appProfileDir + '\" --start-maximized --no-first-run --no-default-browser-check'",
    "    $lnk.WorkingDirectory = (Split-Path -Parent $browser)",
    "    $lnk.WindowStyle = 3",
    "    $lnk.Description = 'Lody Coffee Shop'",
    "    if ($iconLoc) { $lnk.IconLocation = $iconLoc }",
    "    $lnk.Save()",
    "    if (-not $createdLnk) { $createdLnk = $targetLnk }",
    "    Write-Host ('      - Shortcut : ' + $targetLnk)",
    "  } else {",
    "    $lines = @('[InternetShortcut]', ('URL=' + $appUrl))",
    "    if ($icoPath -and (Test-Path -LiteralPath $icoPath)) {",
    "      $lines += ('IconFile=' + $icoPath)",
    "      $lines += 'IconIndex=0'",
    "    }",
    "    [System.IO.File]::WriteAllLines($targetUrl, $lines)",
    "    Write-Host ('      - Shortcut : ' + $targetUrl)",
    "  }",
    "}",
    "if (-not $optDesktop) { Write-Host '      - Desktop  : Skipped (unchecked)' }",
    "if (-not $optStartMenu -and -not $optTaskbar) { Write-Host '      - StartMenu: Skipped (unchecked)' }",
    "if ($browser -and $destDirs.Count -gt 0) {",
    "  Write-Host ('      - Target   : ' + $browser + ' --app=' + $appUrl + ' --start-maximized')",
    "}",
    "",
    "# Try taskbar pin verb if requested (Windows 11 restricts silent pinning; opens Explorer highlight as helper)",
    "if ($optTaskbar -and $createdLnk -and (Test-Path -LiteralPath $createdLnk)) {",
    "  $pinned = $false",
    "  try {",
    "    $shell = New-Object -ComObject Shell.Application",
    "    $folder = $shell.Namespace((Split-Path -Parent $createdLnk))",
    "    $item = $folder.ParseName((Split-Path -Leaf $createdLnk))",
    "    foreach ($verb in $item.Verbs()) {",
    "      $vn = ($verb.Name -replace '&','').ToLowerInvariant()",
    "      if ($vn -match 'pin to taskbar|taskbarpin') {",
    "        $verb.DoIt()",
    "        $pinned = $true",
    "        break",
    "      }",
    "    }",
    "  } catch {}",
    "  if ($pinned) {",
    "    Write-Host '      - Taskbar  : Pinned successfully!'",
    "  } else {",
    "    Write-Host '      - Taskbar  : Windows blocks silent auto-pin. Right-click \"Lody Coffee Shop\" -> Show more options -> Pin to taskbar.'",
    "    try { Start-Process 'explorer.exe' -ArgumentList ('/select,\"' + $createdLnk + '\"') } catch {}",
    "  }",
    "}",
    "",
    "# Direct node.exe Startup shortcut (spawns hidden background server & exits immediately, no VBS/PS1)",
    "if ($startup -and (Test-Path -LiteralPath $startup)) {",
    "  foreach ($legacyStartupName in @('Sabaidee Lody & Café Shop Server.lnk')) {",
    "    $legacyStartupPath = Join-Path $startup $legacyStartupName",
    "    if (Test-Path -LiteralPath $legacyStartupPath) { Remove-Item -LiteralPath $legacyStartupPath -Force -ErrorAction SilentlyContinue }",
    "  }",
    "  $sPath = Join-Path $startup 'Lody Coffee Shop Server.lnk'",
    "  if ($optStartup -and $nodeExe -and (Test-Path -LiteralPath $nodeExe)) {",
    "    if (Test-Path -LiteralPath $sPath) { Remove-Item -LiteralPath $sPath -Force -ErrorAction SilentlyContinue }",
    "    $sLnk = $ws.CreateShortcut($sPath)",
    "    $sLnk.TargetPath = $nodeExe",
    "    $sLnk.Arguments = '\"' + $srvScript + '\" --daemon --port=' + $env:SL_APP_PORT",
    "    $sLnk.WorkingDirectory = $appDir",
    "    $sLnk.WindowStyle = 7",
    "    $sLnk.Description = 'Auto-start Lody Coffee Shop background server'",
    "    if ($iconLoc) { $sLnk.IconLocation = $iconLoc }",
    "    $sLnk.Save()",
    "    Write-Host ('      - Startup  : ' + $sPath)",
    "  } else {",
    "    if (Test-Path -LiteralPath $sPath) { Remove-Item -LiteralPath $sPath -Force -ErrorAction SilentlyContinue }",
    "    Write-Host '      - Startup  : Disabled (unchecked)'",
    "  }",
    "}",
  ].join('\r\n');

  const tmpPs = path.join(os.tmpdir(), `sabaidee_lody_shortcuts_${process.pid}.ps1`);
  try {
    fs.writeFileSync(tmpPs, `\uFEFF${psScript}\r\n`, 'utf8');
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpPs],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          SL_APP_DIR: __dirname,
          SL_SRV_SCRIPT: __filename,
          SL_NODE_EXE: process.execPath,
          SL_APP_PORT: String(PORT),
          SL_APP_URL: `http://localhost:${PORT}`,
          SL_PROFILE_DIR: appProfileDir,
          SL_ICO_PATH: dstIco,
          SL_OPT_DESKTOP: optDesktop ? '1' : '0',
          SL_OPT_STARTMENU: optStartMenu ? '1' : '0',
          SL_OPT_TASKBAR: optTaskbar ? '1' : '0',
          SL_OPT_STARTUP: optStartup ? '1' : '0',
        },
      }
    );
  } finally {
    try { fs.unlinkSync(tmpPs); } catch {}
  }

  if (optFirewall) {
    openWindowsFirewallRule(PORT, process.execPath);
  }
  process.exit(0);
}

if (ARGS.has('--stop')) {
  await runStopCommand();
}
if (ARGS.has('--daemon')) {
  await runDaemonCommand();
}
if (ARGS.has('--launch')) {
  runLaunchCommand();
}
if (ARGS.has('--setup-wizard')) {
  runSetupWizardCommand();
}
if (ARGS.has('--open-firewall')) {
  const ok = openWindowsFirewallRule(PORT, process.execPath);
  process.exit(ok ? 0 : 1);
}
if (ARGS.has('--install-shortcuts')) {
  runInstallShortcutsCommand();
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const VIRTUAL_IFACE_RE =
  /(vethernet|wsl|hyper-v|virtualbox|vbox|vmware|vmnet|docker|container|veth|br-|virbr|tailscale|zerotier|wireguard|^wg\d|openvpn|nordlynx|proton|mullvad|cloudflare|warp|tap|tun|utun|ppp|vpn|hamachi|radmin|bluetooth|npcap|loopback|local area connection\*|wi-fi direct)/i;
const PHYSICAL_WIFI_RE = /(wi-?fi|wlan|wireless|airport|wlp|wlx|en0)/i;
const PHYSICAL_ETH_RE = /(ethernet|lan|eth\d|enp|eno|en\d)/i;
const USB_TETHER_RE = /(rndis|usb|tether|android|iphone|apple\s*mobile)/i;

function isCgnatOrVirtualIp(address) {
  if (address.startsWith('192.168.56.')) return true; // VirtualBox Host-Only default
  if (address.startsWith('192.168.137.1')) return true; // Windows ICS / Hotspot host
  if (address.startsWith('172.17.') || address.startsWith('172.18.')) return true; // Docker bridge defaults
  const cgnat = address.match(/^100\.(\d+)\./);
  if (cgnat) {
    const second = Number(cgnat[1]);
    if (second >= 64 && second <= 127) return true; // Tailscale / CGNAT
  }
  return false;
}

function scoreLanEntry(name, address) {
  const isVirtual = VIRTUAL_IFACE_RE.test(name) || isCgnatOrVirtualIp(address);
  const isUsb = !isVirtual && (USB_TETHER_RE.test(name) || address.startsWith('192.168.42.') || address.startsWith('172.20.10.'));
  let score = isVirtual ? -100 : 0;

  if (!isVirtual && PHYSICAL_WIFI_RE.test(name)) score += 60;
  else if (isUsb) score += 52;
  else if (!isVirtual && PHYSICAL_ETH_RE.test(name)) score += 45;

  if (/^192\.168\.(0|1|2|3|10|11|50|68|100)\./.test(address)) score += 35;
  else if (address.startsWith('192.168.')) score += 20;
  else if (/^10\.(0|1|10)\./.test(address)) score += 25;
  else if (address.startsWith('10.')) score += 15;
  else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(address)) score += 5;

  // Virtual host-only adapters typically assign .1 to the host PC
  if (address.endsWith('.1') && !address.startsWith('192.168.1.1')) score -= 25;

  return { score, virtual: isVirtual, usb: isUsb };
}

function getLanEntries(port) {
  const entriesOut = [];
  const seen = new Set();
  let interfaces;
  try {
    interfaces = os.networkInterfaces();
  } catch {
    return entriesOut;
  }
  for (const [ifaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      const isV4 = info.family === 'IPv4' || info.family === 4;
      if (
        isV4 &&
        !info.internal &&
        !info.address.startsWith('169.254.') &&
        !info.address.startsWith('127.') &&
        !seen.has(info.address)
      ) {
        seen.add(info.address);
        const { score, virtual, usb } = scoreLanEntry(ifaceName, info.address);
        entriesOut.push({
          name: ifaceName,
          address: info.address,
          url: `http://${info.address}:${port}`,
          virtual,
          usb,
          score,
        });
      }
    }
  }
  entriesOut.sort((a, b) => b.score - a.score);
  return entriesOut.map(({ name, address, url, virtual, usb }) => ({
    name,
    address,
    url,
    virtual,
    usb,
  }));
}

function getLanUrls(port) {
  return getLanEntries(port).map((e) => e.url);
}

function writePidFile() {
  if (IS_CLOUD_RUN) return;
  try {
    fs.writeFileSync(PID_FILE, String(process.pid), 'utf8');
  } catch {
    // Non-fatal on read-only paths
  }
}

function removePidFile() {
  if (IS_CLOUD_RUN) return;
  try {
    if (fs.existsSync(PID_FILE)) {
      const current = fs.readFileSync(PID_FILE, 'utf8').trim();
      if (current === String(process.pid)) {
        fs.unlinkSync(PID_FILE);
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

function sendFile(res, filePath, isHead) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const relPath = path.relative(DIST_DIR, filePath);
  const isImmutableAsset = relPath.startsWith(`assets${path.sep}`) || relPath.startsWith('assets/');

  const headers = {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    ...(ext === '.html'
      ? {
          'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
          'Cross-Origin-Embedder-Policy': 'unsafe-none',
        }
      : {}),
    'Cache-Control':
      ext === '.html' || ext === '.webmanifest' || path.basename(filePath) === 'sw.js'
        ? 'no-cache, no-store, must-revalidate'
        : isImmutableAsset
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
  };

  fs.stat(filePath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      if (!res.headersSent) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Not Found');
      return;
    }

    res.writeHead(200, { ...headers, 'Content-Length': stats.size });
    if (isHead) {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      if (!res.writableEnded) res.end('Internal Server Error');
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
  });
}

if (!fs.existsSync(INDEX_FILE)) {
  console.error('');
  console.error('[Lody Coffee Shop] Build folder "dist/index.html" was not found.');
  console.error('Please run Install-Sabaidee-Lody-Cafe-Shop.bat (Windows) or "npm install && npm run build" first.');
  console.error('');
  process.exit(1);
}

const customerDisplayByBranch = new Map();
const MAX_CUSTOMER_DISPLAY_BODY = 131072; // 128 KB

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';

  let pathname = '/';
  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || '/', 'http://localhost');
    pathname = decodeURIComponent(parsedUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (pathname.startsWith('/api/voice-') || pathname === '/api/verify-slip') {
    void handleVoiceHttpRequest(req, res, pathname).catch((err) => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Server error' }));
      }
    });
    return;
  }

  if (pathname === '/api/customer-display') {
    if (method === 'POST') {
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;
      req.on('data', (chunk) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_CUSTOMER_DISPLAY_BODY) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Payload too large' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const bodyStr = Buffer.concat(chunks).toString('utf8');
          const parsed = JSON.parse(bodyStr);
          if (!parsed || typeof parsed !== 'object' || typeof parsed.branchId !== 'string' || !parsed.branchId) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: 'branchId required' }));
            return;
          }
          customerDisplayByBranch.set(parsed.branchId, parsed);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid JSON' }));
        }
      });
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      const branchId = parsedUrl.searchParams.get('branchId') || '';
      const state = branchId ? customerDisplayByBranch.get(branchId) || null : null;
      const payload = JSON.stringify({ state });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload),
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      });
      res.end(method === 'HEAD' ? undefined : payload);
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  if (pathname === '/api/local-display-autostart') {
    if (IS_CLOUD_RUN) {
      const payload = JSON.stringify({ supported: false, enabled: false, screen2Running: false });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(payload);
      return;
    }

    if (method === 'POST') {
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;
      req.on('data', (chunk) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > 8192) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Payload too large' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const saved = writeDisplayAutostartConfig(parsed);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          });
          res.end(JSON.stringify({ supported: true, ...saved }));
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid JSON' }));
        }
      });
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      const cfg = readDisplayAutostartConfig();
      const winCheck =
        process.platform === 'win32'
          ? detectWindowsSecondaryScreenAndRunning()
          : { running: false, secondary: null };
      const payload = JSON.stringify({
        supported: process.platform === 'win32',
        ...cfg,
        screen2Running: winCheck.running || Date.now() - screen2LastSpawnAt < 15000,
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload),
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      });
      res.end(method === 'HEAD' ? undefined : payload);
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  if (pathname === '/healthz' || pathname === '/health' || pathname === '/_ah/health') {
    const lanEntries = IS_CLOUD_RUN ? [] : getLanEntries(activePort);
    const payload = JSON.stringify({
      status: 'ok',
      app: 'SabaideeLodyCafeShop',
      pid: process.pid,
      port: activePort,
      lanUrls: lanEntries.map((e) => e.url),
      lanInterfaces: lanEntries,
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(method === 'HEAD' ? undefined : payload);
    return;
  }

  const normalized = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '');
  const candidate = path.resolve(
    DIST_DIR,
    `.${normalized.startsWith(path.sep) ? normalized : path.sep + normalized}`
  );

  // Prevent directory traversal outside dist/
  if (candidate !== DIST_DIR && !candidate.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const isHead = method === 'HEAD';

  fs.stat(candidate, (err, stats) => {
    if (!err && stats.isFile()) {
      sendFile(res, candidate, isHead);
      return;
    }

    if (!err && stats.isDirectory()) {
      const nestedIndex = path.join(candidate, 'index.html');
      if (fs.existsSync(nestedIndex)) {
        sendFile(res, nestedIndex, isHead);
        return;
      }
    }

    if (pathname === '/favicon.ico') {
      const icoPath = path.join(DIST_DIR, 'sabaidee-lody-cafe.ico');
      if (fs.existsSync(icoPath)) {
        sendFile(res, icoPath, isHead);
        return;
      }
      res.writeHead(204, { 'Cache-Control': 'public, max-age=86400' });
      res.end();
      return;
    }

    // Return 404 only for missing versioned asset files; fallback all page refreshes to dist/index.html
    const ext = path.extname(pathname).toLowerCase();
    const isAssetPath = pathname.startsWith('/assets/') || pathname.startsWith('/src/assets/');
    if (isAssetPath && ext && ext !== '.html') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    sendFile(res, INDEX_FILE, isHead);
  });
});

attachGeminiLiveWs(server);

server.on('clientError', (_err, socket) => {
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

let retriedFallbackPort = false;
server.on('error', (err) => {
  if (
    err &&
    err.code === 'EADDRINUSE' &&
    IS_CLOUD_RUN &&
    !HAS_EXPLICIT_PORT &&
    !retriedFallbackPort &&
    activePort !== FALLBACK_APP_PORT
  ) {
    retriedFallbackPort = true;
    console.warn(
      `[Lody Coffee Shop] Port ${activePort} is already in use; retrying on ${HOST}:${FALLBACK_APP_PORT}.`
    );
    activePort = FALLBACK_APP_PORT;
    server.listen(activePort, HOST);
    return;
  }
  if (err && err.code === 'EADDRINUSE') {
    console.error(`[Lody Coffee Shop] Port ${activePort} is already in use.`);
    console.error(`Another app or Lody Coffee Shop may already be running at http://localhost:${activePort}`);
  } else {
    console.error('[Lody Coffee Shop] Server error:', err);
  }
  removePidFile();
  process.exit(1);
});

server.on('listening', () => {
  writePidFile();
  const lanUrls = IS_CLOUD_RUN ? [] : getLanUrls(activePort);
  console.log('');
  console.log('======================================================');
  console.log(`  Lody Coffee Shop - ${IS_CLOUD_RUN ? 'Production' : 'Local'} POS Server Running`);
  console.log('======================================================');
  console.log(`  Local:    http://localhost:${activePort}`);
  if (lanUrls.length > 0) {
    for (const url of lanUrls) {
      console.log(`  Wi-Fi:    ${url}  (Tablet / Phone / KDS)`);
    }
  }
  console.log(`  PID:      ${process.pid}`);
  console.log('======================================================');
  console.log('');
  if (!IS_CLOUD_RUN && process.platform === 'win32') {
    setTimeout(() => {
      try {
        launchScreen2IfConfigured(false);
      } catch {}
    }, 1800).unref();
  }
});

server.listen(activePort, HOST);

function shutdown() {
  removePidFile();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', removePidFile);
process.on('uncaughtException', (err) => {
  console.error('[Lody Coffee Shop] Uncaught exception (kept alive):', err?.message || err);
});
