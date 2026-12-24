const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const daemon = require('./daemon');

const isDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const projectRoot = path.resolve(__dirname, '..', '..', '..');
const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
// Restrict renderer-initiated .rssh imports to paths explicitly authorized by OS open or file dialog.
const allowedRSSHPaths = new Set();

function authorizeRSSHPath(filePath) {
  const resolved = path.resolve(filePath);
  allowedRSSHPaths.add(resolved);
  return resolved;
}

function buildImportUrl(apiBaseUrl) {
  const candidate = typeof apiBaseUrl === 'string' && apiBaseUrl.trim() ? apiBaseUrl.trim() : DEFAULT_API_BASE_URL;
  const parsed = new URL(candidate);
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error('Package import IPC only allows local backend endpoints.');
  }
  const cleanBase = candidate.replace(/\/+$/, '');
  return new URL(`${cleanBase}/packages/import`);
}

function streamRSSHImport(filePath, apiBaseUrl) {
  return new Promise((resolve, reject) => {
    let targetUrl;
    try {
      targetUrl = buildImportUrl(apiBaseUrl);
    } catch (err) {
      reject(err);
      return;
    }

    const stats = fs.statSync(filePath);
    const fileName = path.basename(filePath).replace(/["\r\n]/g, '_');
    const boundary = `----AxiomBoundary${crypto.randomBytes(12).toString('hex')}`;
    const preamble = Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
        `Content-Type: application/octet-stream\r\n\r\n`,
      'utf8'
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const contentLength = preamble.length + stats.size + epilogue.length;

    const transport = targetUrl.protocol === 'https:' ? https : http;
    const headers = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': contentLength,
    };
    const localToken = daemon.getLocalApiToken();
    if (localToken) {
      headers['X-Axiom-Local-Token'] = localToken;
    }
    const req = transport.request(
      targetUrl,
      {
        method: 'POST',
        headers,
        timeout: 120000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const rawBody = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = rawBody ? JSON.parse(rawBody) : null;
          } catch {
            parsed = null;
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve({ ok: true, status: res.statusCode, data: parsed });
          } else {
            resolve({
              ok: false,
              status: res.statusCode || 500,
              error: (parsed && parsed.detail) || `Import failed with HTTP ${res.statusCode}`,
            });
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Timed out while uploading .rssh package to local API.'));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.write(preamble);
    const readStream = fs.createReadStream(filePath);
    readStream.on('error', (err) => req.destroy(err));
    readStream.on('end', () => {
      req.end(epilogue);
    });
    readStream.pipe(req, { end: false });
  });
}

function getRendererBundleCandidates() {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'web-dist', 'index.html'));
  }
  candidates.push(
    path.join(__dirname, '..', 'web-dist', 'index.html'),
    path.join(projectRoot, 'apps', 'web', 'dist', 'index.html')
  );
  return candidates;
}

function resolveRendererBundlePath() {
  for (const candidate of getRendererBundleCandidates()) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function buildMissingRendererHtml() {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Axiom Desktop - Web Bundle Missing</title>
  <style>
    body { margin: 0; background: #000; color: #f5f5f7; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .card { max-width: 540px; padding: 32px; border-radius: 20px; background: #161618; border: 1px solid rgba(255,255,255,0.1); }
    h1 { margin: 0 0 12px; font-size: 20px; }
    p { margin: 0 0 14px; color: #a1a1a6; line-height: 1.5; font-size: 14px; }
    code { background: #0e0e10; border: 1px solid rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 6px; color: #38bdf8; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Axiom frontend bundle not found</h1>
    <p>No compiled web bundle (<code>apps/web/dist/index.html</code>) or active Vite dev server (<code>http://127.0.0.1:7575</code>) was detected.</p>
    <p>Run <code>npm run build:web</code> for production desktop mode, or <code>npm run dev:web</code> before launching in development mode.</p>
  </div>
</body>
</html>`;
  return `data:text/html;charset=UTF-8,${encodeURIComponent(html)}`;
}

let mainWindow = null;
let pendingRSSHFile = null;

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  console.log('[Axiom Desktop] Another instance is already running. Quitting duplicate.');
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();

      // Check if second instance was invoked with a .rssh file
      const rsshArg = commandLine.find((arg) => typeof arg === 'string' && arg.toLowerCase().endsWith('.rssh'));
      if (rsshArg && fs.existsSync(rsshArg)) {
        handleRSSHFile(rsshArg);
      }
    }
  });
}

function handleRSSHFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return;
  const resolvedPath = authorizeRSSHPath(filePath);
  console.log('[Axiom Desktop] Mounting .rssh package:', resolvedPath);

  if (mainWindow && mainWindow.webContents && !mainWindow.webContents.isLoading()) {
    try {
      const stats = fs.statSync(resolvedPath);
      const fileName = path.basename(resolvedPath);
      mainWindow.webContents.send('mount-rssh-package', {
        filePath: resolvedPath,
        fileName,
        sizeBytes: stats.size,
      });
    } catch (e) {
      console.error('[Axiom Desktop] Error reading .rssh file stats:', e);
    }
  } else {
    pendingRSSHFile = resolvedPath;
  }
}

// macOS open-file event
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (filePath.toLowerCase().endsWith('.rssh')) {
    handleRSSHFile(filePath);
  }
});

// Parse initial command line arguments for .rssh file on Windows/Linux
const initialRSSHArg = process.argv.find((arg) => typeof arg === 'string' && arg.toLowerCase().endsWith('.rssh'));
if (initialRSSHArg && fs.existsSync(initialRSSHArg)) {
  pendingRSSHFile = initialRSSHArg;
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#000000',
    title: 'Axiom — Air-Gapped Curriculum Platform',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    autoHideMenuBar: true,
  });

  Menu.setApplicationMenu(null);

  // Initialize local FastAPI & Ollama daemons
  daemon.ensureBackendRunning(projectRoot).then((backendStatus) => {
    daemon.checkOllamaStatus().then((ollamaStatus) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('daemon-status', {
          backend: backendStatus,
          ollama: ollamaStatus,
        });
      }
    });
  });

  // Determine renderer source: dev server in --dev mode, bundled dist/index.html in production
  const devUrl = 'http://127.0.0.1:7575';
  const bundlePath = resolveRendererBundlePath();

  if (isDev) {
    const isDevServerRunning = await daemon.checkEndpoint(devUrl, 1200);
    if (isDevServerRunning) {
      await mainWindow.loadURL(devUrl);
    } else if (bundlePath) {
      console.warn(`[Axiom Desktop] Dev server not reachable at ${devUrl}, loading built bundle: ${bundlePath}`);
      await mainWindow.loadFile(bundlePath);
    } else {
      console.warn(`[Axiom Desktop] Neither dev server (${devUrl}) nor built web bundle found.`);
      await mainWindow.loadURL(buildMissingRendererHtml());
    }
  } else if (bundlePath) {
    console.log(`[Axiom Desktop] Loading bundled renderer: ${bundlePath}`);
    await mainWindow.loadFile(bundlePath);
  } else {
    const isDevServerRunning = await daemon.checkEndpoint(devUrl, 800);
    if (isDevServerRunning) {
      console.warn(`[Axiom Desktop] Built web bundle missing, falling back to running dev server: ${devUrl}`);
      await mainWindow.loadURL(devUrl);
    } else {
      console.error('[Axiom Desktop] No built web bundle found (expected apps/web/dist/index.html).');
      await mainWindow.loadURL(buildMissingRendererHtml());
    }
  }

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingRSSHFile) {
      handleRSSHFile(pendingRSSHFile);
      pendingRSSHFile = null;
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Setup IPC handlers
ipcMain.on('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window:maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window:close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.handle('window:is-maximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

ipcMain.handle('rssh:select-file', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Axiom Subject Package (.rssh)',
    filters: [
      { name: 'Axiom Subject Package (*.rssh)', extensions: ['rssh'] },
      { name: 'All Files (*.*)', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });

  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }

  const selectedPath = authorizeRSSHPath(result.filePaths[0]);
  const stats = fs.statSync(selectedPath);
  return {
    canceled: false,
    filePath: selectedPath,
    fileName: path.basename(selectedPath),
    sizeBytes: stats.size,
  };
});

ipcMain.handle('rssh:import-file', async (_event, filePath, apiBaseUrl) => {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    return { ok: false, status: 400, error: 'Missing .rssh file path.' };
  }
  const resolvedPath = path.resolve(filePath);
  if (!allowedRSSHPaths.has(resolvedPath)) {
    return { ok: false, status: 403, error: 'Package path was not authorized by OS open or file dialog.' };
  }
  const lower = resolvedPath.toLowerCase();
  if (!lower.endsWith('.rssh') && !lower.endsWith('.zip')) {
    return { ok: false, status: 400, error: 'Only .rssh or .zip packages can be imported.' };
  }
  if (!fs.existsSync(resolvedPath)) {
    return { ok: false, status: 404, error: 'Selected .rssh file no longer exists on disk.' };
  }

  try {
    return await streamRSSHImport(resolvedPath, apiBaseUrl);
  } catch (err) {
    return { ok: false, status: 500, error: err && err.message ? err.message : 'Failed to import .rssh package.' };
  }
});

ipcMain.handle('daemon:get-status', async () => {
  const backendHealthy = await daemon.checkEndpoint('http://127.0.0.1:8000/api/v1/health', 1000);
  const ollamaStatus = await daemon.checkOllamaStatus();
  return {
    backend: {
      url: 'http://127.0.0.1:8000',
      online: backendHealthy,
    },
    ollama: ollamaStatus,
  };
});

ipcMain.handle('daemon:get-api-token', (event) => {
  const senderUrl = event?.senderFrame?.url || '';
  const isAllowedOrigin =
    senderUrl.startsWith('file://') ||
    senderUrl.startsWith('http://127.0.0.1:7575') ||
    senderUrl.startsWith('http://localhost:7575');
  if (!isAllowedOrigin) {
    return null;
  }
  return daemon.getLocalApiToken();
});

ipcMain.handle('shell:open-external', async (_event, url) => {
  if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  daemon.stopDaemons();
});
