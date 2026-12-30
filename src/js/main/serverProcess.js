import { spawn, spawnSync } from 'node:child_process';
import { buildOllamaLaunch } from './ollama.js';
import { buildLlamaCppLaunch, buildLlamaCppDownload } from './llama-cpp.js';
import { probeProvider } from './serverStatus.js';

const LAUNCHERS = {
  ollama: buildOllamaLaunch,
  'llama.cpp': buildLlamaCppLaunch
};

// Servers launched by this app, keyed by provider name
const children = new Map();
// Model download processes launched by this app
const downloads = new Set();

/**
 * Terminates a child process and, on Windows, any processes it spawned.
 * @param {import('node:child_process').ChildProcess} child - The process to terminate
 */
function killTree(child) {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    child.kill();
  }
}

/**
 * Starts a provider's server unless one is already answering on its port.
 * @param {string} name - The provider name ('ollama' or 'llama.cpp')
 * @param {object} config - The provider configuration; must include a valid port
 * @returns {Promise<'started'|'already-running'>} Resolves once the process has spawned;
 * the server may still be loading, so callers should keep polling its status.
 */
async function startProvider(name, config) {
  const launcher = LAUNCHERS[name];
  if (!launcher) {
    throw new Error(`Unknown provider: ${name}`);
  }
  const port = parseInt(config?.port);
  if (Number.isNaN(port)) {
    throw new Error('Enter a valid port first.');
  }

  const status = await probeProvider(name, port);
  if (status === 'running' || status === 'loading') return 'already-running';
  if (status === 'other') {
    throw new Error(`Port ${port} is in use by another service.`);
  }
  if (isProviderAlive(name)) return 'already-running';

  const { command, args, env } = await launcher({ ...config, port });
  const child = spawn(command, args, {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  const log = (data) => console.log(`[${name}] ${data.toString().trimEnd()}`);
  child.stdout.on('data', log);
  child.stderr.on('data', log);
  children.set(name, child);
  child.on('exit', (code) => {
    console.log(`[${name}] server exited with code ${code}`);
    if (children.get(name) === child) children.delete(name);
  });

  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', (err) => {
      if (children.get(name) === child) children.delete(name);
      reject(new Error(`Could not start ${name}: ${err.message}`));
    });
  });
  return 'started';
}

/**
 * Reports whether this app has launched a server for the provider that is still alive.
 * @param {string} name - The provider name
 * @returns {boolean} True if the launched process hasn't exited
 */
function isProviderAlive(name) {
  return children.get(name)?.exitCode === null;
}

/**
 * Downloads a llama.cpp model into the Hugging Face cache. Only one download runs at a time.
 * @param {object} config - The download configuration (execPath, model, huggingFaceToken)
 * @returns {Promise<void>} Resolves when the download finishes; rejects with the failure reason
 */
async function downloadLlamaModel(config) {
  if (downloads.size > 0) {
    throw new Error('A model download is already in progress.');
  }
  const { command, args, env } = await buildLlamaCppDownload(config);
  const child = spawn(command, args, {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  downloads.add(child);
  let output = '';
  const collect = (data) => {
    output = (output + data.toString()).slice(-2000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  try {
    await new Promise((resolve, reject) => {
      child.once('error', (err) => reject(new Error(`Could not start the download: ${err.message}`)));
      child.once('exit', (code) => {
        if (code === 0) return resolve();
        const reason = output.trim().split(/\r?\n/).filter(Boolean).pop() ?? `exit code ${code}`;
        reject(new Error(`Download failed: ${reason}`));
      });
    });
  } finally {
    downloads.delete(child);
  }
}

/**
 * Terminates a provider's server, but only if this app launched it.
 * @param {string} name - The provider name
 * @returns {boolean} True if a launched process was terminated; false if this app has no such process
 */
function stopProvider(name) {
  const child = children.get(name);
  if (!child) return false;
  children.delete(name);
  killTree(child);
  return true;
}

/**
 * Terminates every server and download launched by this app.
 */
function stopAllProviders() {
  for (const name of [...children.keys()]) {
    stopProvider(name);
  }
  for (const child of downloads) {
    killTree(child);
  }
}

// Safety net for exits that skip Electron's 'will-quit' (signals, app.exit(), uncaught errors)
process.on('exit', stopAllProviders);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => process.exit());
}

export { startProvider, stopProvider, stopAllProviders, isProviderAlive, downloadLlamaModel };
