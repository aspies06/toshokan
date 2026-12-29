import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PythonShell } from 'python-shell';
import { appRoot, pythonRoot } from './files.js';

const execFileAsync = promisify(execFile);

let cachedPythonPath = null;

/**
 * Detects a working Python interpreter on the system
 * Tries PYTHON_PATH, the repository virtual environment, then system Python commands.
 * @returns {Promise<string>} The command to use for Python
 */
async function detectPythonCommand() {
    if (cachedPythonPath) return cachedPythonPath;

    const venvPython = process.platform === 'win32'
        ? path.join(appRoot, '.venv', 'Scripts', 'python.exe')
        : path.join(appRoot, '.venv', 'bin', 'python');
    const commands = [
        process.env.PYTHON_PATH,
        venvPython,
        'py',
        'python',
        'python3'
    ].filter(Boolean);

    for (const cmd of commands) {
        try {
            await execFileAsync(cmd, ['--version']);
            cachedPythonPath = cmd;
            return cmd;
        } catch (err) {
            continue;
        }
    }

    throw new Error('No working Python interpreter found. Please install Python and ensure it is in your PATH.');
}

/**
 * Resolves the script name and PythonShell options shared by all script runners.
 * @param {string} scriptPath - Absolute or relative path to the .py file.
 * @param {Array<string>} args - Arguments to pass to sys.argv.
 * @param {Object} options - Optional configuration overrides.
 * @returns {Promise<{scriptName: string, shellOptions: Object}>}
 */
async function prepareScript(scriptPath, args, options) {
    const absolutePath = path.resolve(scriptPath);
    const pythonPath = await detectPythonCommand();

    // Python puts the script's own directory (not the cwd) on sys.path, so sibling packages
    // such as `shared` are only importable when the script runs as a module from the Python root.
    const moduleName = path
        .relative(pythonRoot, absolutePath)
        .replace(/\.py$/i, '')
        .split(path.sep)
        .join('.');

    return {
        scriptName: moduleName,
        shellOptions: {
            mode: 'text',
            pythonPath,
            cwd: pythonRoot,
            args,
            pythonOptions: ['-u', '-m'], // -u: unbuffered output so logs print immediately; -m: run as module
            ...options
        }
    };
}

/**
 * Executes a Python script asynchronously and returns its output.
 * 
 * @param {string} scriptPath - Absolute or relative path to the .py file.
 * @param {Array<string>} args - Arguments to pass to sys.argv.
 * @param {Object} [options={}] - Optional configuration overrides.
 * @returns {Promise<any>} The raw text output.
 */
async function invokeScript(scriptPath, args = [], options = {}) {
    const { scriptName, shellOptions } = await prepareScript(scriptPath, args, options);

    try {
        const results = await PythonShell.run(scriptName, shellOptions);
        if (!results || results.length === 0) {
            return null;
        }
        return results.join(os.EOL);
    } catch (err) {
        console.error('Full Python error object:', err);
        const detail = err.stderr || err.message
        throw new Error(`[Python Script Error in ${scriptName}]: ${detail}`);
    }
}

/**
 * Executes a Python script asynchronously and keeps it running until the process is terminated.
 * @param {string} scriptPath - Absolute or relative path to the .py file. 
 * @param {Array<String>} args - Arguments to pass to sys.argv. 
 * @param {Object} options - Optional configuration overrides.
 * @returns {PythonShell} The PythonShell instance for the running script.
 */
async function startScript(scriptPath, args = [], options = {}) {
    const { scriptName, shellOptions } = await prepareScript(scriptPath, args, options);
    const shell = new PythonShell(scriptName, shellOptions);

    shell.on('message', (line) => console.log(`[${scriptName}]`, line));
    shell.on('stderr', (line) => console.error(`[${scriptName}]`, line));
    // Without an 'error' listener, a non-zero exit throws an uncaught exception
    shell.on('error', (err) => console.error(`[${scriptName}] exited with error:`, err));

    return shell;
}

export { invokeScript, startScript };