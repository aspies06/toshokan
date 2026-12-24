# Toshokan LM

> A local-first desktop app for building, managing, and querying LLM knowledge bases from your own documents.

Toshokan LM is an Electron-based desktop application that combines a JavaScript/React UI with a Python pipeline for ingesting source documents, chunking them, generating embeddings, and storing everything in a local library (SQLite + vector store). All data stays on your machine.

## Features

- 📚 Ingest local documents into a structured library
- 🧩 Automatic document chunking and embedding
- 🔍 Vector similarity search (local vector DB)
- 🖥️ Cross-platform desktop UI (Electron + React)
- 🐍 Python pipeline orchestrated from Node
- 🔒 Local-first — no data leaves your machine

## Tech Stack

| Layer            | Technology                         |
| ---------------- | ---------------------------------- |
| Desktop shell    | Electron + Electron Forge + Vite   |
| UI               | React (JSX)                        |
| Pipeline         | Python 3                           |
| Chat server      | Python 3                           |
| Storage          | SQLite + local vector DB           |

## Project Structure

```
src/
├── js/
│   └── main/    # Electron main process (Node.js)
├── ui/          # React UI (renderer)
└── python/      # Python packages, run as modules from this folder
    ├── pipeline/  # Document pipeline
    ├── server/    # Chat server
    └── shared/    # Code shared by pipeline and server
tests/           # Unit and functional tests
```

## Development Setup

### Prerequisites

- **Node.js** (latest stable, or via [nvm](https://github.com/nvm-sh/nvm))
- **Python 3.10+**
- **pip**

### 1. Install Node.js

**Option A — Standalone:**
Download the latest stable release for your OS from [nodejs.org](https://nodejs.org/en/download).

**Option B — nvm (recommended):**
```bash
nvm install lts        # or: nvm install latest
nvm use lts

# verify
node -v
npm -v
```

### 2. Install Node dependencies
```bash
npm install
```

### 3. Set up the Python environment
At the repo root, create and activate a virtual environment:
```bash
python -m venv .venv

# Mac / Linux
source .venv/bin/activate

# Windows (PowerShell)
.\.venv\Scripts\Activate.ps1
```

Install dependencies into the venv:
```bash
pip install -r requirements-dev.txt
```

> `requirements-dev.txt` includes the dev toolchain; runtime deps live in `requirements.txt` and are installed alongside.

### 4. Run the app
```bash
npm start
```

The app runs the Python scripts with the first working interpreter it finds, checking `PYTHON_PATH`, then `py`, `python` and `python3`. To use the virtual environment from step 3, set `PYTHON_PATH` to its interpreter before starting (for example `.venv\Scripts\python.exe` on Windows).

### 5. Package a distributable
```bash
npm run package   # local platform
npm run make      # installers for all platforms
```

## Debugging Python in VS Code

The app runs each Python script as a module (`python -m pipeline.process_doc`) with `src/python` as the working directory, so imports such as `shared.db` resolve against that folder. Debug configurations must do the same: use `module` rather than `program`, and set `cwd` to `src/python`.

Add the following to `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Python: chat server",
      "type": "debugpy",
      "request": "launch",
      "module": "server.server",
      "cwd": "${workspaceFolder}/src/python",
      "python": "${workspaceFolder}/.venv/Scripts/python.exe",
      "args": ["--port", "8000", "--config", "${env:APPDATA}/Toshokan LM/UserData"],
      "console": "integratedTerminal",
      "justMyCode": true
    },
    {
      "name": "Python: process_doc",
      "type": "debugpy",
      "request": "launch",
      "module": "pipeline.process_doc",
      "cwd": "${workspaceFolder}/src/python",
      "python": "${workspaceFolder}/.venv/Scripts/python.exe",
      "args": [
        "--loc", "${input:sourceFile}",
        "--cid", "1",
        "--config", "${env:APPDATA}/Toshokan LM/UserData"
      ],
      "console": "integratedTerminal",
      "justMyCode": true
    }
  ],
  "inputs": [
    {
      "id": "sourceFile",
      "type": "promptString",
      "description": "Path or URL of the document to ingest"
    }
  ]
}
```

Notes:

- **Interpreter:** `python` points at the Windows venv layout. On Mac / Linux use `${workspaceFolder}/.venv/bin/python`, or omit the line after selecting the venv in VS Code.
- **Config folder:** `--config` is the folder containing `settings.json` and `library.db`. The path above is the app's real user data folder on Windows (`%APPDATA%\Toshokan LM\UserData`), so debugging `process_doc` writes to your actual library. Point it at a scratch folder containing its own `settings.json` to avoid that.
- **Port:** the chat server config uses port 8000, the same as the app. Stop the app's server first, or choose another port.
- **Collection:** `--cid` must be the ID of an existing collection.

## License

See [LICENSE](./LICENSE).

---
Built with ❤️ by [Aidan Spies](mailto:spiesaidan@gmail.com).