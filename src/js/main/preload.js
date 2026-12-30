// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
    // gets all the user collections
    getCollections: () => ipcRenderer.invoke('get:collections'),
    // adds a collection to library
    addCollection: (collection) => ipcRenderer.invoke('add:collection', collection),
    // returns a collection by id
    getCollectionById: (collectionId) => ipcRenderer.invoke('get:collection', collectionId),
    // returns the current settings
    getSettings: () => ipcRenderer.invoke('get:settings'),
    // saves the settings
    saveSettings: (settings) => ipcRenderer.invoke('save:settings', settings),
    // lists the models installed in the Ollama server on the given port
    getOllamaModels: (port) => ipcRenderer.invoke('get:ollamaModels', port),
    // checks whether a provider's server is responding; resolves to 'running', 'loading', 'other' or 'stopped'
    getProviderStatus: (name, port) => ipcRenderer.invoke('get:providerStatus', name, port),
    // launches a provider's server with the given settings; resolves to { started } or { error }
    startProvider: (name, config) => ipcRenderer.invoke('start:provider', name, config),
    // stops a server launched by this app; resolves to { stopped }, false if this app didn't launch it
    stopProvider: (name) => ipcRenderer.invoke('stop:provider', name),
    // lists the llama.cpp models downloaded to the Hugging Face cache, as "user/repo:quant" names
    getLlamaModels: () => ipcRenderer.invoke('get:llamaModels'),
    // downloads a llama.cpp model; resolves to { downloaded: true } or { error }
    downloadLlamaModel: (config) => ipcRenderer.invoke('download:llamaModel', config),
    // locates the llama.cpp executable in its default install location; resolves to the path or null
    findLlamaExecutable: () => ipcRenderer.invoke('find:llamaExecutable'),
    // opens a file dialog to select an executable; resolves to the path or null if cancelled
    selectExecutable: () => ipcRenderer.invoke('select:executable'),
    // get the sources for a given collection
    getSources: (collectionId) => ipcRenderer.invoke('get:sources', collectionId),
    // gets full path of file from the file object
    getFilePath: (fileObj) => webUtils.getPathForFile(fileObj),
    // uploads content from a file or remote URL
    uploadContent: (fileOrUrl, collectionId) => ipcRenderer.invoke('upload:content', fileOrUrl, collectionId),
    // Listens for events from the main process and invokes the provided callback with the event data
    registerListener: (channel, callback) => {
        ipcRenderer.on(channel, (event, data) => callback(data));
    },
});
