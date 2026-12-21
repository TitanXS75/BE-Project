"""Local Embedding Generation Engine supporting OllamaEmbeddings with explicit hash fallback opt-in."""

import hashlib
import logging
import math
from typing import List, Optional, Set
import httpx
from app.config import settings

logger = logging.getLogger(__name__)

try:
    from langchain_ollama import OllamaEmbeddings
except ImportError:
    try:
        from langchain_community.embeddings import OllamaEmbeddings
    except ImportError:
        OllamaEmbeddings = None


class EmbeddingUnavailableError(RuntimeError):
    """Raised when the configured local embedding model cannot be reached and hash fallback is disabled."""


class EmbeddingGenerator:
    """Local embedding generator using OllamaEmbeddings with opt-in deterministic hash fallback."""

    def __init__(
        self,
        model_name: Optional[str] = None,
        dimension: int = 384,
        allow_hash_fallback: Optional[bool] = None,
    ):
        self.model_name = model_name or settings.DEFAULT_EMBEDDING_MODEL
        self.dimension = dimension
        self.allow_hash_fallback = (
            settings.ALLOW_HASH_EMBEDDING_FALLBACK
            if allow_hash_fallback is None
            else allow_hash_fallback
        )
        self.last_provider: str = "ollama"
        self.used_fallback: bool = False
        self.providers_used: Set[str] = set()
        self._warned_fallback: bool = False

        if OllamaEmbeddings is not None:
            try:
                self._langchain_embedder = OllamaEmbeddings(
                    model=self.model_name,
                    base_url=settings.OLLAMA_BASE_URL,
                )
            except Exception:
                self._langchain_embedder = None
        else:
            self._langchain_embedder = None

    async def generate_embedding(self, text: str) -> List[float]:
        """Generates embedding vector for a single text chunk."""
        # 1. Attempt using LangChain OllamaEmbeddings
        if self._langchain_embedder is not None:
            try:
                emb = await self._langchain_embedder.aembed_query(text)
                if emb:
                    self.last_provider = "ollama"
                    self.providers_used.add("ollama")
                    return emb if len(emb) == self.dimension else self._adjust_dimension(emb, self.dimension)
            except Exception:
                pass

        # 2. Direct Ollama API call
        last_error: Optional[str] = None
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.post(
                    f"{settings.OLLAMA_BASE_URL}/api/embeddings",
                    json={"model": self.model_name, "prompt": text},
                )
                if resp.status_code == 200:
                    emb = resp.json().get("embedding")
                    if emb:
                        self.last_provider = "ollama"
                        self.providers_used.add("ollama")
                        return emb if len(emb) == self.dimension else self._adjust_dimension(emb, self.dimension)
                    last_error = "Ollama returned empty embedding vector."
                else:
                    last_error = f"Ollama returned HTTP {resp.status_code}: {resp.text[:200]}"
        except Exception as exc:
            last_error = str(exc)

        # 3. Require explicit opt-in before falling back to weak deterministic hash vectors
        if not self.allow_hash_fallback:
            raise EmbeddingUnavailableError(
                f"Embedding model '{self.model_name}' is unreachable at {settings.OLLAMA_BASE_URL}"
                f"{f' ({last_error})' if last_error else ''}. "
                f"Start Ollama and run 'ollama pull {self.model_name}', or explicitly enable "
                "hash fallback via AXIOM_ALLOW_HASH_FALLBACK=1 / --allow-hash-fallback."
            )

        self.last_provider = "hash-fallback"
        self.used_fallback = True
        self.providers_used.add("hash-fallback")
        if not self._warned_fallback:
            logger.warning(
                "Ollama embedding model '%s' is unavailable (%s). "
                "Using deterministic hash-fallback vectors because hash fallback was explicitly enabled. "
                "Semantic retrieval quality will be degraded.",
                self.model_name,
                last_error or "unreachable",
            )
            self._warned_fallback = True

        return self._generate_deterministic_embedding(text, self.dimension)

    @property
    def provider_summary(self) -> str:
        """Returns the effective provider label recorded in manifests and API responses."""
        if self.used_fallback and "ollama" in self.providers_used:
            return "mixed"
        if self.used_fallback:
            return "hash-fallback"
        return self.last_provider

    async def generate_batch(self, texts: List[str]) -> List[List[float]]:
        """Generates embeddings for a batch of text chunks."""
        embeddings = []
        for text in texts:
            emb = await self.generate_embedding(text)
            embeddings.append(emb)
        return embeddings

    @staticmethod
    def _generate_deterministic_embedding(text: str, dim: int = 384) -> List[float]:
        """Creates a normalized semantic hash vector from text tokens and n-grams."""
        vector = [0.0] * dim
        words = text.lower().split()

        if not words:
            return vector

        # Map word hashes into vector dimensions
        for i, word in enumerate(words):
            h = int(hashlib.md5(word.encode("utf-8")).hexdigest(), 16)
            idx = h % dim
            sign = 1.0 if ((h >> 4) & 1) == 0 else -1.0
            weight = 1.0 / (math.log(i + 2) + 1.0)
            vector[idx] += sign * weight

        # Also hash bigrams for phrase semantics
        for i in range(len(words) - 1):
            bigram = f"{words[i]}_{words[i+1]}"
            h = int(hashlib.sha256(bigram.encode("utf-8")).hexdigest(), 16)
            idx = h % dim
            sign = 1.0 if ((h >> 3) & 1) == 0 else -1.0
            vector[idx] += sign * 1.5

        # Normalize to unit length (L2 norm)
        norm = math.sqrt(sum(x * x for x in vector))
        if norm > 0:
            vector = [x / norm for x in vector]

        return vector

    @staticmethod
    def _adjust_dimension(vec: List[float], target_dim: int) -> List[float]:
        if len(vec) == target_dim:
            return vec
        elif len(vec) > target_dim:
            return vec[:target_dim]
        else:
            return vec + [0.0] * (target_dim - len(vec))
