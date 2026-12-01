const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const COMPANION_WINDOW_NAMES = new Set([
  'frametrace_google_companion',
  'frametrace_browser_window',
]);

const MEDIA_MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.ogv': 'video/ogg',
};

const MAX_IPC_FILE_BYTES = 512 * 1024 * 1024; // 512 MB safety cap per file read
const FOLDER_READ_CONCURRENCY = 8;

let mainWindow = null;
let serverProcess = null;
let serverPort = null;
let isQuitting = false;

function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  if (rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close((err) => {
        if (err) reject(err);
        else if (!port) reject(new Error('Failed to bind a free localhost port.'));
        else resolve(port);
      });
    });
  });
}

function checkHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: '/api/health', timeout: 800 },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode === 200) {
            try {
              const json = JSON.parse(body);
              resolve(Boolean(json && json.ok));
              return;
            } catch {
              // ignore malformed payload
            }
          }
          resolve(false);
        });
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function waitForServerReady(port, childProc, getLogs, timeoutMs = 20000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    let settled = false;

    const onEarlyExit = (code, signal) => {
      if (settled) return;
      settled = true;
      reject(
        new Error(
          `Backend server exited prematurely (code=${code}, signal=${signal}).\n${getLogs()}`
        )
      );
    };

    childProc.once('exit', onEarlyExit);

    const poll = async () => {
      while (!settled) {
        const healthy = await checkHealth(port);
        if (settled) return;
        if (healthy) {
          settled = true;
          childProc.removeListener('exit', onEarlyExit);
          resolve();
          return;
        }
        if (Date.now() - startedAt > timeoutMs) {
          settled = true;
          childProc.removeListener('exit', onEarlyExit);
          reject(
            new Error(
              `Timed out waiting for FrameTrace server on port ${port}.\n${getLogs()}`
            )
          );
          return;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    };

    void poll();
  });
}

function stopServerProcess() {
  if (!serverProcess) return;
  const proc = serverProcess;
  serverProcess = null;
  if (!proc.killed) {
    try {
      proc.kill();
    } catch {
      // ignore if process already exited
    }
  }
}

async function startBackendServer() {
  const port = await findFreePort();
  serverPort = port;

  const appRoot = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked')
    : path.resolve(__dirname, '..');

  const serverEntry = path.join(appRoot, 'dist-server', 'server.mjs');
  const distDir = path.join(appRoot, 'dist');

  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Missing bundled server entry: ${serverEntry}`);
  }

  let logBuffer = '';
  const appendLog = (chunk) => {
    logBuffer = (logBuffer + String(chunk)).slice(-4000);
  };

  const child = spawn(process.execPath, [serverEntry], {
    cwd: appRoot,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      FRAMETRACE_DIST_DIR: distDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  serverProcess = child;

  child.stdout?.on('data', (chunk) => {
    appendLog(chunk);
  });
  child.stderr?.on('data', (chunk) => {
    appendLog(chunk);
  });
  child.on('exit', () => {
    if (serverProcess === child) {
      serverProcess = null;
    }
  });

  await waitForServerReady(port, child, () => logBuffer);
  return port;
}

function attachSecondaryWindowGuards(win, localOrigin) {
  win.setAutoHideMenuBar(true);
  win.webContents.setWindowOpenHandler((details) => {
    if (COMPANION_WINDOW_NAMES.has(details.frameName) && isSafeHttpUrl(details.url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1180,
          height: 820,
          minWidth: 800,
          minHeight: 600,
          backgroundColor: '#0B0C0E',
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    if (isSafeHttpUrl(details.url)) {
      void shell.openExternal(details.url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (win === mainWindow && !targetUrl.startsWith(localOrigin)) {
      event.preventDefault();
      if (isSafeHttpUrl(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });
}

function createMainWindow(port) {
  const localOrigin = `http://127.0.0.1:${port}`;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'FrameTrace Pro',
    backgroundColor: '#0B0C0E',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachSecondaryWindowGuards(mainWindow, localOrigin);

  mainWindow.webContents.on('did-create-window', (childWindow) => {
    attachSecondaryWindowGuards(childWindow, localOrigin);
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(localOrigin);
}

async function collectMediaEntriesRecursively(rootDir) {
  const rootName = path.basename(rootDir) || rootDir;
  const collected = [];

  async function walk(currentDir, relPrefix) {
    let entries;
    try {
      entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(currentDir, entry.name);
      const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        await walk(fullPath, nextRel);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const mimeType = MEDIA_MIME_BY_EXT[ext];
        if (!mimeType) continue;

        try {
          const stat = await fs.promises.stat(fullPath);
          if (!stat.isFile() || stat.size > MAX_IPC_FILE_BYTES) continue;
          collected.push({
            name: entry.name,
            relativePath: `${rootName}/${nextRel}`,
            fullPath,
            sizeBytes: stat.size,
            mimeType,
          });
        } catch {
          // Skip unreadable files
        }
      }
    }
  }

  await walk(rootDir, '');
  return { rootName, collected };
}

async function readCollectedFilesInBatches(entries, concurrency = FOLDER_READ_CONCURRENCY) {
  const results = new Array(entries.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= entries.length) break;
      const item = entries[idx];
      try {
        const buffer = await fs.promises.readFile(item.fullPath);
        results[idx] = {
          name: item.name,
          relativePath: item.relativePath,
          fullPath: item.fullPath,
          sizeBytes: item.sizeBytes,
          mimeType: item.mimeType,
          data: buffer,
        };
      } catch {
        // Skip files that cannot be read
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, entries.length)) },
    () => worker()
  );
  await Promise.all(workers);

  return results.filter(Boolean);
}

function registerIpcHandlers() {
  ipcMain.handle('frametrace:pick-media-folder', async () => {
    const dialogResult = await dialog.showOpenDialog(
      mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
      {
        title: 'Select Media Folder to Scan',
        properties: ['openDirectory'],
      }
    );

    if (dialogResult.canceled || !dialogResult.filePaths || dialogResult.filePaths.length === 0) {
      return {
        canceled: true,
        folderPath: '',
        folderName: '',
        files: [],
      };
    }

    const folderPath = dialogResult.filePaths[0];
    const { rootName, collected } = await collectMediaEntriesRecursively(folderPath);
    const files = await readCollectedFilesInBatches(collected, FOLDER_READ_CONCURRENCY);

    return {
      canceled: false,
      folderPath,
      folderName: rootName,
      files,
    };
  });

  ipcMain.handle('frametrace:trash-files', async (_event, rawPaths) => {
    if (!Array.isArray(rawPaths)) {
      return {
        ok: false,
        trashed: [],
        failed: [{ path: '', error: 'Expected an array of local file paths.' }],
      };
    }

    const seen = new Set();
    const trashed = [];
    const failed = [];

    for (const rawPath of rawPaths) {
      if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.includes('\0')) {
        continue;
      }

      if (!path.isAbsolute(rawPath)) {
        failed.push({ path: rawPath, error: 'Path must be an absolute local path.' });
        continue;
      }

      const resolvedPath = path.resolve(rawPath);
      const dedupeKey = process.platform === 'win32' ? resolvedPath.toLowerCase() : resolvedPath;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const ext = path.extname(resolvedPath).toLowerCase();
      if (!MEDIA_MIME_BY_EXT[ext]) {
        failed.push({ path: rawPath, error: 'Refused to trash non-media file type.' });
        continue;
      }

      try {
        const stat = await fs.promises.lstat(resolvedPath);
        if (!stat.isFile()) {
          failed.push({ path: rawPath, error: 'Target is not a regular file.' });
          continue;
        }
        await shell.trashItem(resolvedPath);
        trashed.push(rawPath);
      } catch (err) {
        failed.push({
          path: rawPath,
          error: err instanceof Error ? err.message : 'Failed to move file to Recycle Bin.',
        });
      }
    }

    return {
      ok: failed.length === 0,
      trashed,
      failed,
    };
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  stopServerProcess();
});

app.on('will-quit', () => {
  stopServerProcess();
});

app.on('window-all-closed', () => {
  isQuitting = true;
  stopServerProcess();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

process.on('exit', () => {
  stopServerProcess();
});

app.whenReady().then(async () => {
  registerIpcHandlers();

  try {
    const port = await startBackendServer();
    createMainWindow(port);

    app.on('activate', () => {
      if (!isQuitting && BrowserWindow.getAllWindows().length === 0 && serverPort) {
        createMainWindow(serverPort);
      }
    });
  } catch (err) {
    stopServerProcess();
    const message = err instanceof Error ? err.message : String(err);
    dialog.showErrorBox('FrameTrace Pro Failed to Start', message);
    app.quit();
  }
});
