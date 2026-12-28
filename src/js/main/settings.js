import fs from 'node:fs';
import { 
  settingsFile, 
  ensureFileExists, 
  ensureFileExistsSync 
} from './files';

// Default settings for the application
const defaultSettings = {
  general: {
    windowDimensions: {
      width: 1200,
      height: 800
    }
  },
  chat: {
    selectedProvider: null,
    providers: {
      ollama: {
        name: 'ollama',
        port: 11434,
        model: null
      },
      'llama.cpp': {
        name: 'llama.cpp',
        port: 9931,
        execPath: null,
        huggingFaceToken: null,
        model: null
      }
    }
  },
  pipeline: {
    embedding: {
      model: 'all-MiniLM-L6-v2',
      vectorDimensions: 384
    }
  }
};

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Recursively merges source into target without mutating either.
 * Explicit null values in source overwrite the target value.
 * @param {object} target - The base object
 * @param {object} source - The object whose values take precedence
 * @returns {object} The merged object
 */
function deepMerge(target, source) {
  const result = { ...target };
  for (const [key, value] of Object.entries(source ?? {})) {
    result[key] = isPlainObject(value) && isPlainObject(target[key])
      ? deepMerge(target[key], value)
      : value;
  }
  return result;
}

/**
 * Parses the settings file contents, filling in any missing keys with defaults.
 * @param {string} data - Raw settings file contents
 * @returns {JSON} The application settings
 */
function parseSettings(data) {
  return deepMerge(defaultSettings, JSON.parse(data));
}

/**
 * Gets the application settings.
 * @returns {JSON} The application settings
 */
async function getSettings() {
  await ensureFileExists(settingsFile, JSON.stringify(defaultSettings));
  return fs.promises.readFile(settingsFile, 'utf-8')
    .then(parseSettings)
    .catch(err => {
      console.error('Error reading settings file:', err);
      throw err;
    });
}

/**
 * Gets the application settings synchronously.
 * @returns {JSON} The application settings
 */
function getSettingsSync() {
  ensureFileExistsSync(settingsFile, JSON.stringify(defaultSettings));
  try {
    const data = fs.readFileSync(settingsFile, 'utf-8');
    return parseSettings(data);
  } catch (err) {
    console.error('Error reading settings file:', err);
    throw err;
  }
}

/**
 * Writes the application settings.
 * @param {JSON} settings - The application settings
 * @returns {Promise<void>} A promise that resolves when the settings are written
 */
async function writeSettings(settings) {
  return fs.promises.writeFile(settingsFile, JSON.stringify(settings, null, 2), 'utf-8')
    .catch(err => {
      console.error('Error writing settings file:', err);
      throw err;
    });
}

/**
 * Saves the application settings, merging with the current settings.
 * @param {object} settings - The application settings
 */
async function saveSettings(settings) {
  try {
    const currentSettings = await getSettings();
    await writeSettings(deepMerge(currentSettings, settings));
  } catch (err) {
    console.error('Error reading current settings:', err);
    throw err;
  }
}

export { getSettings, getSettingsSync, writeSettings, saveSettings };