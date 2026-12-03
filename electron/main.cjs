const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

// Determine local data storage directory
const dataDir = path.join(app.getPath('userData'), 'MadrasaStorage');
const backupDir = path.join(dataDir, 'Backups');

// Ensure storage directories exist
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 850,
    minWidth: 1024,
    minHeight: 700,
    title: "Oxford Grammar Public School — School Management & ERP System",
    icon: path.join(__dirname, '../public/assets/app.ico'),
    backgroundColor: '#042f2e',
    show: false, // Show gracefully once ready
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: false,
    },
  });

  // Hide default menu bar for clean modern UI
  mainWindow.setMenuBarVisibility(false);

  // In production load the built dist/index.html, in dev load local dev server
  const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    mainWindow.loadFile(indexPath).catch((err) => {
      console.error('Failed to load index file:', err);
    });
  }

  // Gracefully show window when content is rendered to avoid any flash
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Diagnostic shortcut: F12 or Ctrl+Shift+I to open DevTools if needed
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if ((input.control && input.shift && input.key.toLowerCase() === 'i') || input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('Page failed to load:', errorCode, errorDescription, validatedURL);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers for Local Storage & Backups
ipcMain.handle('save-local-backup', async (event, backupData) => {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const latestFile = path.join(dataDir, 'madrasa_latest_data.json');
    const historyFile = path.join(backupDir, `backup_${timestamp}.json`);

    const jsonString = typeof backupData === 'string' ? backupData : JSON.stringify(backupData, null, 2);
    
    // Save both latest and history backup
    fs.writeFileSync(latestFile, jsonString, 'utf-8');
    fs.writeFileSync(historyFile, jsonString, 'utf-8');

    return {
      success: true,
      latestPath: latestFile,
      historyPath: historyFile,
      message: 'مقامی ہارڈ ڈسک پر بیک اپ کامیابی سے محفوظ ہو گیا ہے۔',
    };
  } catch (err) {
    console.error('Failed to save local backup', err);
    return { success: false, message: err.message };
  }
});

ipcMain.handle('read-local-backup', async () => {
  try {
    const latestFile = path.join(dataDir, 'madrasa_latest_data.json');
    if (fs.existsSync(latestFile)) {
      const data = fs.readFileSync(latestFile, 'utf-8');
      return { success: true, data: JSON.parse(data) };
    }
    return { success: false, message: 'کوئی پرانا بیک اپ نہیں ملا۔' };
  } catch (err) {
    return { success: false, message: err.message };
  }
});

ipcMain.handle('get-storage-path', () => {
  return dataDir;
});

ipcMain.handle('open-storage-folder', () => {
  shell.openPath(dataDir);
  return true;
});

ipcMain.handle('print-page', async (event, options = {}) => {
  if (!mainWindow) return { success: false };
  mainWindow.webContents.print({
    silent: false,
    printBackground: true,
    ...options,
  }, (success, failureReason) => {
    if (!success) console.log('Print failed: ', failureReason);
  });
  return { success: true };
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
