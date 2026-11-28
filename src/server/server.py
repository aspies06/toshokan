import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from chat import OllamaChatEngine, ChatServer
from shared.db import LibraryDB
from shared.settings import load_settings

# Main entry point for the script
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Create a FastAPI server for the chatbot")
    parser.add_argument("--config", type=str, required=True, help="Path of the root configuration folder")
    parser.add_argument("--model", type=str, default="llama3.2", help="Model to use for the chatbot")
    parser.add_argument("--port", type=int, default=8000, help="Port number to run the server on")

    args = parser.parse_args()

    settings = load_settings(os.path.join(args.config, "settings.json"))
    db_path = os.path.join(args.config, "library.db")

    with LibraryDB(db_path, settings) as db:
        engine = OllamaChatEngine(db, args.model)
        server = ChatServer(engine, args.port)
        server.start()