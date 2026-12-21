const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const daemon = require('./daemon');

const isDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const projectRoot = path.resolve(__dirname, '..', '..', '..');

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
  console.log('[Axiom Desktop] Mounting .rssh package:', filePath);

  if (mainWindow && mainWindow.webContents && !mainWindow.webContents.isLoading()) {
    try {
      const stats = fs.statSync(filePath);
      const fileName = path.basename(filePath);
      mainWindow.webContents.send('mount-rssh-package', {
        filePath,
        fileName,
        sizeBytes: stats.size,
      });
    } catch (e) {
      console.error('[Axiom Desktop] Error reading .rssh file stats:', e);
    }
  } else {
    pendingRSSHFile = filePath;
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

  const selectedPath = result.filePaths[0];
  const stats = fs.statSync(selectedPath);
  return {
    canceled: false,
    filePath: selectedPath,
    fileName: path.basename(selectedPath),
    sizeBytes: stats.size,
  };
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
