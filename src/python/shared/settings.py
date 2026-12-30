from dataclasses import dataclass, field, fields
from typing import Optional
import json

@dataclass
class OllamaSettings:
    """
    Stores the settings for the Ollama chat provider
    """
    name: str = "ollama"
    port: int = 11434
    model: Optional[str] = None

@dataclass
class LlamaCppSettings:
    """
    Stores the settings for the llama.cpp chat provider
    """
    name: str = "llama.cpp"
    port: int = 9931
    execPath: Optional[str] = None
    huggingFaceToken: Optional[str] = None
    model: Optional[str] = None

@dataclass
class ChatProviders:
    """
    Stores the settings for each supported chat provider.
    The 'llama.cpp' key in the JSON is exposed as llama_cpp.
    """
    ollama: OllamaSettings = field(default_factory=OllamaSettings)
    llama_cpp: LlamaCppSettings = field(default_factory=LlamaCppSettings)

@dataclass
class ChatSettings:
    """
    Stores the chat settings. selectedProvider holds the 'name' of the selected provider.
    """
    selectedProvider: Optional[str] = None
    providers: ChatProviders = field(default_factory=ChatProviders)

@dataclass
class EmbeddingModel:
    """
    Stores name of embedding model and the embedding size
    """
    model: str
    vectorDimensions: int

@dataclass
class PipelineSettings:
    """
    Stores the settings for the document processing pipeline
    """
    embedding: EmbeddingModel

@dataclass
class Settings:
    """
    Stores the settings for the application that are used by the Python side
    """
    pipeline: PipelineSettings
    chat: ChatSettings = field(default_factory=ChatSettings)


def _build(cls, data):
    """
    Construct a dataclass from a dict, ignoring unknown keys and
    keeping the dataclass defaults for missing keys. A null 'name' is
    ignored so the provider name is never None.
    """
    if not isinstance(data, dict):
        return cls()
    known = {f.name for f in fields(cls)}
    return cls(**{k: v for k, v in data.items() if k in known and not (k == "name" and v is None)})


def _load_chat(chat_data) -> ChatSettings:
    if not isinstance(chat_data, dict):
        return ChatSettings()
    providers_data = chat_data.get("providers")
    if not isinstance(providers_data, dict):
        providers_data = {}
    providers = ChatProviders(
        ollama=_build(OllamaSettings, providers_data.get("ollama")),
        llama_cpp=_build(LlamaCppSettings, providers_data.get("llama.cpp")),
    )
    return ChatSettings(
        selectedProvider=chat_data.get("selectedProvider"),
        providers=providers,
    )


def load_settings(settings_file) -> Settings:
    """
    Load settings from a JSON file and return a Settings object.
    """
    with open(settings_file, 'r') as f:
        data = json.load(f)

    pipeline_data = data.get("pipeline")
    embedding_data = pipeline_data.get("embedding") if isinstance(pipeline_data, dict) else None
    if not isinstance(embedding_data, dict):
        raise ValueError("'pipeline.embedding' in settings must be an object with 'model' and 'vectorDimensions'")

    return Settings(
        pipeline=PipelineSettings(embedding=EmbeddingModel(**embedding_data)),
        chat=_load_chat(data.get("chat")),
    )