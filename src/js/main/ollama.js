import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Ollama } from 'ollama';

/**
 * Returns the directories that may hold Ollama models, in priority order.
 * OLLAMA_MODELS wins; otherwise the per-user default (same on Windows, macOS and Linux),
 * plus the system-wide location used by the Linux installer's systemd service.
 * @returns {string[]} Candidate model directories
 */
function getModelDirs() {
  if (process.env.OLLAMA_MODELS) {
    return [process.env.OLLAMA_MODELS];
  }
  const dirs = [path.join(os.homedir(), '.ollama', 'models')];
  if (process.platform === 'linux') {
    dirs.push(path.join('/usr', 'share', 'ollama', '.ollama', 'models'));
  }
  return dirs;
}

/**
 * Recursively collects the manifest files under a directory.
 * @param {string} dir - The directory to walk
 * @returns {Promise<string[]>} Absolute paths of the manifest files
 */
async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(full) : [full];
  }));
  return nested.flat();
}

/**
 * Lists installed models by reading Ollama's manifests from disk; works without a running server.
 * Manifests live at manifests/<host>/<namespace>/<model>/<tag>.
 * @returns {Promise<string[]>} The names of the installed models
 */
async function listOllamaModelsFromDisk() {
  const names = new Set();
  for (const root of getModelDirs()) {
    const manifests = path.join(root, 'manifests');
    let files;
    try {
      files = await walkFiles(manifests);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EACCES' || error.code === 'ENOTDIR') continue;
      throw error;
    }
    for (const file of files) {
      const [host, namespace, ...rest] = path.relative(manifests, file).split(path.sep);
      const tag = rest.pop();
      if (!host || !namespace || !tag || rest.length === 0) continue;
      let prefix = `${host}/${namespace}/`;
      if (host === 'registry.ollama.ai') {
        prefix = namespace === 'library' ? '' : `${namespace}/`;
      }
      names.add(`${prefix}${rest.join('/')}:${tag}`);
    }
  }
  return [...names].sort();
}

/**
 * Lists the models installed in Ollama. Asks the server when it is running and
 * falls back to reading the model store on disk otherwise.
 * @param {number} port - The port the Ollama server is listening on
 * @returns {Promise<string[]>} The names of the installed models
 */
async function listOllamaModels(port) {
  try {
    const client = new Ollama({ host: `http://127.0.0.1:${port}` });
    const { models } = await client.list();
    return models.map((model) => model.name);
  } catch {
    return listOllamaModelsFromDisk();
  }
}

/**
 * Finds the Ollama executable: first on PATH, then in the default install locations.
 * @returns {Promise<string|null>} The executable path, or null if it could not be found
 */
async function findOllamaExecutable() {
  const exeName = process.platform === 'win32' ? 'ollama.exe' : 'ollama';
  const candidates = (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .map((dir) => path.join(dir, exeName));
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', exeName));
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Ollama.app/Contents/Resources/ollama');
  }
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

/**
 * Builds the command used to launch an Ollama server on the given port.
 * @param {object} config - The Ollama provider configuration
 * @param {number} config.port - The port to listen on
 * @returns {Promise<{command: string, args: string[], env: object}>} The launch description
 */
async function buildOllamaLaunch({ port }) {
  const command = await findOllamaExecutable();
  if (!command) {
    throw new Error('Ollama was not found. Install it from https://ollama.com and try again.');
  }
  return { command, args: ['serve'], env: { OLLAMA_HOST: `127.0.0.1:${port}` } };
}

export { listOllamaModels, buildOllamaLaunch };
