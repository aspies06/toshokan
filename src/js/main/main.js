import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import started from 'electron-squirrel-startup';
import { addCollection, getCollectionById, getCollections, getSources } from './db.js';
import { getSettings, getSettingsSync, saveSettings } from './settings.js';
import { listOllamaModels } from './ollama.js';
import { probeProvider } from './serverStatus.js';
import { startProvider, stopProvider, stopAllProviders, isProviderAlive, downloadLlamaModel } from './serverProcess.js';
import { findLlamaExecutable, listLlamaModels } from './llama-cpp.js';
import { uploadContent, createServer, stopServer } from './ipc.js';

// fallback settings
const defaultWidth = 1200;
const defaultHeight = 800;

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

const startServer = async () => {
  // Start the chat server in a separate process
  createServer().catch((err) => console.error('Error starting server:', err));
}

const createWindow = () => {
  const settings = getSettingsSync();
  const { width, height } = settings.general?.windowDimensions || { width: defaultWidth, height: defaultHeight };
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: width,
    height: height,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // and load the index.html of the app.
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }

  // Open the DevTools.
  mainWindow.webContents.openDevTools();
};

// Registers event handlers
const registerEventHandlers = () => {
    // Handle IPC event for adding a collection
  ipcMain.handle('add:collection', async (event, collection) => {
    return addCollection(collection.name, collection.description);
  });
  
  // Handle IPC event for fetching collections
  ipcMain.handle('get:collections', async () => {
    return getCollections();
  });

  // Handle IPC event for fetching individual collection
  ipcMain.handle('get:collection', async (event, collectionId) => {
    return getCollectionById(collectionId);
  });

  // Handle IPC event for fetching settings
  ipcMain.handle('get:settings', async () => {
    return await getSettings();
  });

  // Handle IPC event for saving settings
  ipcMain.handle('save:settings', async (event, settings) => {
    return await saveSettings(settings);
  });

  // Handle IPC event for listing the models installed in Ollama
  ipcMain.handle('get:ollamaModels', async (event, port) => {
    return await listOllamaModels(port);
  });

  // Handle IPC event for checking whether a provider's server is responding on a port.
  // A server this app launched that isn't answering yet (e.g. downloading a model) counts as loading.
  ipcMain.handle('get:providerStatus', async (event, name, port) => {
    const status = await probeProvider(name, port);
    return status === 'stopped' && isProviderAlive(name) ? 'loading' : status;
  });

  // Handle IPC event for starting a provider's server; resolves to { started } or { error }
  ipcMain.handle('start:provider', async (event, name, config) => {
    try {
      return { started: (await startProvider(name, config)) === 'started' };
    } catch (err) {
      return { error: err.message };
    }
  });

  // Handle IPC event for stopping a provider's server; resolves to { stopped }, false if this app didn't launch it
  ipcMain.handle('stop:provider', async (event, name) => {
    return { stopped: stopProvider(name) };
  });

  // Handle IPC event for listing the llama.cpp models downloaded to the Hugging Face cache
  ipcMain.handle('get:llamaModels', async () => {
    return await listLlamaModels();
  });

  // Handle IPC event for downloading a llama.cpp model; resolves to { downloaded: true } or { error }
  ipcMain.handle('download:llamaModel', async (event, config) => {
    try {
      await downloadLlamaModel(config);
      return { downloaded: true };
    } catch (err) {
      return { error: err.message };
    }
  });

  // Handle IPC event for locating the llama.cpp executable in its default install location; resolves to the path or null
  ipcMain.handle('find:llamaExecutable', async () => {
    return await findLlamaExecutable();
  });

  // Handle IPC event for selecting an executable file; resolves to the path or null if cancelled
  ipcMain.handle('select:executable', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const filters = process.platform === 'win32'
      ? [{ name: 'Executables', extensions: ['exe'] }, { name: 'All Files', extensions: ['*'] }]
      : [];
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
    return canceled ? null : filePaths[0];
  });

  // Handle IPC event for fetching sources (for collection)
  ipcMain.handle('get:sources', async (event, collectionId) => {
    return await getSources(collectionId);
  });

  // Handle IPC event for uploading content
  ipcMain.handle('upload:content', async (event, fileOrUrl, collectionId) => {
    return await uploadContent(fileOrUrl, collectionId);
  });
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  createWindow();
  registerEventHandlers();
  startServer();

  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  stopServer();
  stopAllProviders();
});