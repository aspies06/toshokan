from __future__ import annotations
import struct
import sqlite3
import sqlite_vec
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pipeline.source import Source

from docling_core.transforms.chunker.hybrid_chunker import HybridChunker
from docling_core.types.doc.document import DoclingDocument

from sentence_transformers import SentenceTransformer

class LibraryDB:
    """
    A class to manage the SQLite database for storing sources, chunks, and embeddings
    """
    def __init__(self, db_path: str, settings):
        self.db_path = db_path
        self.model = SentenceTransformer(settings.embedding.model)

    def connect(self) -> None:
        """
        Connect to SQLite database and load the vector database
        """
        self.conn = sqlite3.connect(self.db_path)
        self.conn.enable_load_extension(True)
        sqlite_vec.load(self.conn)
        self.conn.enable_load_extension(False)
        self.conn.execute("PRAGMA journal_mode = WAL;")
        self.conn.execute("PRAGMA foreign_keys = ON;")

    def add_source(self, source: Source, auto_commit: bool = True) -> int:
        """
        Add a source to the database and return the source ID. Raises an exception if the insertion fails.
        Args:
            source (Source): The source object to add to the database.
            auto_commit (bool): Whether to commit the transaction automatically.
        Returns:
            int: The ID of the newly added source.
        """
        cur = self.conn.execute(
            """
            INSERT INTO sources(
            collection_id, title, author, source_type, file_path, file_hash)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (source.cid, source.title, source.author, source.source_type, source.file_path, source.file_hash)
        )
        if cur.lastrowid is None:
            raise Exception("Failed to add source to the database.")
        
        if auto_commit:
            self.conn.commit()
        else:
            return cur.lastrowid

    def add_chunk(self, source_id: int, chunk_id: int, chunk: dict, auto_commit: bool = True) -> int:
        """
        Add a chunk and its embedding to the database. Raises an exception if the insertion fails.
        Args:
            source_id (int): The ID of the source document.
            chunk_id (int): The index of the chunk.
            chunk (dict): A dictionary containing the chunk's content, token count, and embedding.
            auto_commit (bool): Whether to commit the transaction automatically.
        Returns:
            int: The ID of the newly added chunk.
        """
        cur = self.conn.execute(
            """
            INSERT INTO chunks(
            source_id, chunk_index, content, token_count)
            VALUES (?, ?, ?, ?)
            """,
            (source_id, chunk_id, chunk["content"], chunk["token_count"])
        )
        id = cur.lastrowid
        if id is None:
            raise Exception("Failed to add chunk to the database.")

        self.conn.execute(
            """
            INSERT INTO vec_chunks(
            chunk_id, embedding)
            VALUES (?, ?)
            """,
            (id, chunk["embedding"])
        )

        if auto_commit:
            self.conn.commit()
        return id

    def embed_chunks(self, doc: DoclingDocument, source_id: int) -> None:
        """
        Chunks the document and creates embeddings for the chunks
        Args:
            doc: The document to embed.
            source_id (int): The ID of the source document in the database.
            db (LibraryDB): The database instance to store the embeddings.
            settings (Settings): The application settings.
        """
        chunker = HybridChunker()
        chunk_iter = chunker.chunk(doc)

        texts = [chunker.contextualize(chunk) for chunk in chunk_iter]
        embeddings = self.model.encode(texts)
        embedding_chunks = [
            {"content": text, "token_count": len(text.split()), "embedding": self.serialize_embedding(embedding.tolist())}
            for text, embedding in zip(texts, embeddings)
        ]

        for i, chunk in enumerate(embedding_chunks):
            self.add_chunk(source_id, i, chunk, False)
        
    def retrieve(self, query: str, top_k: int = 3) -> list[dict]:
        """
        Find the top k most relevant chunks for a query
        """
        query_emb = self.model.encode(query)
        ser_emb = self.serialize_embedding(query_emb.tolist())

        sql = """
            WITH matches AS (
                SELECT chunk_id, distance
                FROM vec_chunks
                WHERE embedding MATCH ? AND k = ? 
            )

            SELECT
                c.id as chunk_id,
                c.source_id,
                c.chunk_index,
                c.content,
                c.token_count,
                s.title,
                s.author,
                s.file_path,
                m.distance
            FROM matches as m
            JOIN chunks AS c on c.id = m.chunk_id
            JOIN sources AS s on s.id = c.source_id
            ORDER BY distance
        """

        cur = self.conn.execute(sql, (query_emb, top_k))
        columns = [col[0] for col in cur.description]
        return [dict(zip(columns, row)) for row in cur.fetchall()]

    def serialize_embedding(self, vector: list[float]) -> bytes:
        """
        Converts the embedding from floats to raw bytes.
        Args:
            vector (list[float]): The embedding vector to serialize.
        """
        return struct.pack(f"{len(vector)}f", *vector)

    def file_hash_exists(self, file_hash: str) -> bool:
        """
        Check if a file with the given hash already exists in the database.
        """
        cur = self.conn.cursor()
        cur.execute("SELECT file_hash FROM sources WHERE file_hash = ?", (file_hash,))
        return cur.fetchone() is not None

    def close(self) -> None:
        """
        Check if the connection is open before committing and closing it.
        """
        if self.conn:
            self.conn.close()

    def __enter__(self):
        """
        Context manager methods to allow using the LibraryDB class with a 'with' statement.
        """
        self.connect()
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        """
        Exit method to close the connection when exiting the 'with' block.
        """
        self.close()