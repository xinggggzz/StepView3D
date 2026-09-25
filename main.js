const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let fileToOpenOnReady = null;

// Check command line arguments for opened file (e.g. drag-and-drop onto exe or "Open with")
const args = process.argv.slice(1);
for (const arg of args) {
  if (arg && !arg.startsWith('--') && fs.existsSync(arg)) {
    const ext = path.extname(arg).toLowerCase();
    if (['.stp', '.step', '.stl', '.obj'].includes(ext)) {
      fileToOpenOnReady = arg;
      break;
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1024,
    minHeight: 650,
    backgroundColor: '#f8fafc',
    title: 'StepView 3D - 极速轻量3D图纸查看器',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false // allow loading local wasm and files
    },
    show: false
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    fs.appendFileSync(path.join(__dirname, 'renderer.log'), `[Level ${level}][Line ${line}][Source ${sourceId}] ${message}\n`);
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    fs.appendFileSync(path.join(__dirname, 'renderer.log'), `[Fail Load] ${errorCode}: ${errorDescription}\n`);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (fileToOpenOnReady) {
      setTimeout(() => {
        mainWindow.webContents.send('open-file-path', fileToOpenOnReady);
      }, 600);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Open File Dialog Handler
ipcMain.handle('dialog:openFile', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择3D图纸文件 (可多选)',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '3D CAD 图纸 (*.stp, *.step, *.stl, *.obj)', extensions: ['stp', 'step', 'stl', 'obj'] },
      { name: 'STEP / STP 图纸 (*.stp, *.step)', extensions: ['stp', 'step'] },
      { name: 'STL 模型 (*.stl)', extensions: ['stl'] },
      { name: 'OBJ 模型 (*.obj)', extensions: ['obj'] },
      { name: '所有文件 (*.*)', extensions: ['*'] }
    ]
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const files = [];
  for (const filePath of result.filePaths) {
    try {
      const buffer = await fs.promises.readFile(filePath);
      const fileName = path.basename(filePath);
      const stats = await fs.promises.stat(filePath);
      files.push({
        filePath,
        fileName,
        size: stats.size,
        buffer
      });
    } catch (err) {
      console.error('Failed to read file:', filePath, err);
    }
  }
  return files;
});

// Read File by Path (for Drag and Drop or CLI)
ipcMain.handle('file:readBuffer', async (event, filePath) => {
  try {
    const buffer = await fs.promises.readFile(filePath);
    const fileName = path.basename(filePath);
    const stats = await fs.promises.stat(filePath);
    return {
      filePath,
      fileName,
      size: stats.size,
      buffer
    };
  } catch (err) {
    console.error('Failed to read file from path:', err);
    throw err;
  }
});

// Save Screenshot Handler
ipcMain.handle('dialog:saveScreenshot', async (event, dataUrl) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '保存图纸截图',
    defaultPath: `StepView3D_Screenshot_${Date.now()}.png`,
    filters: [
      { name: 'PNG 图像 (*.png)', extensions: ['png'] }
    ]
  });

  if (result.canceled || !result.filePath) {
    return false;
  }

  const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
  await fs.promises.writeFile(result.filePath, base64Data, 'base64');
  return true;
});

// Window controls
ipcMain.handle('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.handle('window:maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.handle('window:close', () => {
  if (mainWindow) mainWindow.close();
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
