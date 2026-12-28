import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Finds the `llama` executable installed by the llama.app installer (https://llama.app).
 * The Windows script and Store app use WindowsApps; the Linux/macOS script uses ~/.local/bin
 * (keeping a copy in ~/.llama-app); the Homebrew cask links into the Homebrew bin directory.
 * @returns {Promise<string|null>} The executable path, or null if it is not in a default location
 */
async function findLlamaExecutable() {
  const home = os.homedir();
  const candidates = process.platform === 'win32'
    ? [path.join(process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local'), 'Microsoft', 'WindowsApps', 'llama.exe')]
    : [
      path.join(home, '.local', 'bin', 'llama'),
      path.join(home, '.llama-app', 'llama'),
      ...(process.platform === 'darwin' ? ['/opt/homebrew/bin/llama', '/usr/local/bin/llama'] : [])
    ];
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

const isLlamaApp = (execPath) => path.basename(execPath).toLowerCase().replace(/\.exe$/, '') === 'llama';

/**
 * Verifies the configured llama.cpp executable exists.
 * @param {string} execPath - The configured executable path
 */
async function assertExecutable(execPath) {
  if (!execPath) {
    throw new Error('Select the llama.cpp server executable first.');
  }
  try {
    await fs.access(execPath);
  } catch {
    throw new Error(`The llama.cpp server executable was not found: ${execPath}`);
  }
}

/**
 * Builds the command used to launch a llama.cpp server. The model is fetched from
 * Hugging Face (and cached by llama) on first run.
 * @param {object} config - The llama.cpp provider configuration
 * @param {number} config.port - The port to listen on
 * @param {string} config.execPath - The path to the llama (or llama-server) executable
 * @param {string} config.model - The Hugging Face model, e.g. "user/repo" or "user/repo:quant"
 * @param {string} [config.huggingFaceToken] - Optional Hugging Face access token
 * @returns {Promise<{command: string, args: string[], env: object}>} The launch description
 */
async function buildLlamaCppLaunch({ port, execPath, model, huggingFaceToken }) {
  await assertExecutable(execPath);
  if (!model) {
    throw new Error('Select a llama.cpp model first.');
  }
  if (!(await listLlamaModels()).includes(model)) {
    throw new Error(`${model} has not been downloaded. Download it first.`);
  }
  const env = huggingFaceToken ? { HF_TOKEN: huggingFaceToken } : {};
  // The llama.app binary is a multi-command tool (`llama serve`), unlike the standalone llama-server
  return {
    command: execPath,
    args: [...(isLlamaApp(execPath) ? ['serve'] : []), '--host', '127.0.0.1', '--port', String(port), '-hf', model],
    env
  };
}

/**
 * Builds the command used to download a model into the Hugging Face cache.
 * @param {object} config - The download configuration
 * @param {string} config.execPath - The path to the llama executable
 * @param {string} config.model - The Hugging Face model, e.g. "user/repo" or "user/repo:quant"
 * @param {string} [config.huggingFaceToken] - Optional Hugging Face access token
 * @returns {Promise<{command: string, args: string[], env: object}>} The command description
 */
async function buildLlamaCppDownload({ execPath, model, huggingFaceToken }) {
  await assertExecutable(execPath);
  if (!model) {
    throw new Error('Enter a model to download first.');
  }
  if (!isLlamaApp(execPath)) {
    throw new Error('Downloading models requires the llama executable from llama.app.');
  }
  return {
    command: execPath,
    args: ['download', '-hf', model],
    env: huggingFaceToken ? { HF_TOKEN: huggingFaceToken } : {}
  };
}

/**
 * Returns the Hugging Face hub cache directory, where llama stores downloaded models.
 * @returns {string} The cache directory
 */
function getHubCacheDir() {
  if (process.env.HF_HUB_CACHE) return process.env.HF_HUB_CACHE;
  if (process.env.HF_HOME) return path.join(process.env.HF_HOME, 'hub');
  const cacheHome = process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache');
  return path.join(cacheHome, 'huggingface', 'hub');
}

// Auxiliary files that are downloaded with a model but can't be served on their own
const AUXILIARY_GGUF = /^(mmproj|mtp|imatrix)/i;
const SHARD_SUFFIX = /-\d{5}-of-\d{5}(?=\.gguf$)/i;
const QUANT_SUFFIX = /(?:^|[-_.])((?:IQ|Q)\d\w*|BF16|F16|F32|MXFP4)\.gguf$/i;

/**
 * Lists the models downloaded to the Hugging Face cache, as "user/repo:quant" names that
 * can be passed to llama's -hf option.
 * @returns {Promise<string[]>} The downloaded model names, sorted
 */
async function listLlamaModels() {
  const hubDir = getHubCacheDir();
  let repos;
  try {
    repos = await fs.readdir(hubDir);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EACCES' || error.code === 'ENOTDIR') return [];
    throw error;
  }
  const names = new Set();
  for (const dir of repos.filter((name) => name.startsWith('models--'))) {
    const repo = dir.slice('models--'.length).replaceAll('--', '/');
    let snapshots;
    try {
      snapshots = await fs.readdir(path.join(hubDir, dir, 'snapshots'));
    } catch {
      continue;
    }
    for (const snapshot of snapshots) {
      const files = await fs.readdir(path.join(hubDir, dir, 'snapshots', snapshot)).catch(() => []);
      for (const file of files) {
        if (!file.toLowerCase().endsWith('.gguf') || AUXILIARY_GGUF.test(file)) continue;
        const quant = file.replace(SHARD_SUFFIX, '').match(QUANT_SUFFIX)?.[1];
        names.add(quant ? `${repo}:${quant.toUpperCase()}` : repo);
      }
    }
  }
  return [...names].sort();
}

export { buildLlamaCppLaunch, buildLlamaCppDownload, findLlamaExecutable, listLlamaModels };
