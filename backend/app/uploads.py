"""Upload validation helpers for study materials, OCR images, and audio."""

from __future__ import annotations

import re
from io import BytesIO
from pathlib import Path

from fastapi import HTTPException, UploadFile
from pypdf import PdfReader

from app.core.config import get_settings

VERCEL_SAFE_UPLOAD_BYTES = 4 * 1024 * 1024
MATERIAL_EXTENSIONS = (".pdf", ".txt", ".md", ".csv")
TEXT_EXTENSIONS = (".txt", ".md", ".csv")
TEXT_CONTENT_TYPES = {"text/plain", "text/markdown", "text/x-markdown", "text/csv"}
AUDIO_EXTENSIONS = {
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".mp3": "audio/mpeg",
    ".mpeg": "audio/mpeg",
    ".mpga": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".flac": "audio/flac",
}
VISION_MODEL_HINTS = ("vision", "gpt-4o", "gpt-4.1", "qwen/", "llama-4", "gemini", "muse-spark")


def max_upload_bytes() -> int:
    settings = get_settings()
    configured = settings.max_upload_mb * 1024 * 1024
    if settings.is_production:
        return min(configured, VERCEL_SAFE_UPLOAD_BYTES)
    return configured


def max_upload_label() -> str:
    size = max_upload_bytes()
    megabytes = size / (1024 * 1024)
    if megabytes == int(megabytes):
        return f"{int(megabytes)} MB"
    return f"{megabytes:.1f} MB"


def enforce_upload_size(content: bytes) -> None:
    if len(content) > max_upload_bytes():
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {max_upload_label()} upload limit",
        )


async def read_upload(file: UploadFile) -> bytes:
    content = await file.read(max_upload_bytes() + 1)
    enforce_upload_size(content)
    return content


def sanitize_filename(name: str | None, default: str = "upload") -> str:
    cleaned = Path(name or default).name
    cleaned = re.sub(r"[\x00-\x1f\x7f]", "", cleaned).strip().strip(".")
    return (cleaned or default)[:255]


def _looks_like_text(value: str) -> bool:
    if not value:
        return False
    printable = sum(1 for char in value if char.isprintable() or char in "\n\r\t")
    return printable / len(value) >= 0.85


def decode_text_content(content: bytes) -> str:
    if not content or not content.strip():
        raise HTTPException(status_code=422, detail="The uploaded file is empty")
    if b"\x00" in content:
        raise HTTPException(status_code=422, detail="The uploaded file is not valid UTF-8 text")
    text: str | None = None
    for encoding in ("utf-8-sig", "utf-8"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        for encoding in ("cp1252", "latin-1"):
            try:
                candidate = content.decode(encoding)
            except UnicodeDecodeError:
                continue
            if _looks_like_text(candidate):
                text = candidate
                break
    if text is None:
        raise HTTPException(status_code=422, detail="Text uploads must be UTF-8 or Latin-1 encoded")
    text = text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="The uploaded file is empty")
    return text


def classify_material(filename: str, content_type: str) -> str:
    lowered = filename.lower()
    declared = (content_type or "").split(";")[0].strip().lower()
    if lowered.endswith(".pdf") or declared == "application/pdf":
        return "pdf"
    if lowered.endswith(TEXT_EXTENSIONS) or declared in TEXT_CONTENT_TYPES:
        return "text"
    raise HTTPException(status_code=415, detail="Supported documents are PDF, TXT, Markdown and CSV.")


def extract_pdf_text(content: bytes) -> str:
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=422, detail="The uploaded PDF has an invalid file signature")
    try:
        reader = PdfReader(BytesIO(content))
        if getattr(reader, "is_encrypted", False):
            try:
                unlocked = reader.decrypt("")
            except Exception as error:
                raise HTTPException(
                    status_code=422,
                    detail="This PDF is encrypted. Upload an unlocked PDF or paste the text.",
                ) from error
            if not unlocked:
                raise HTTPException(
                    status_code=422,
                    detail="This PDF is encrypted. Upload an unlocked PDF or paste the text.",
                )
        extracted = "\n".join((page.extract_text() or "") for page in reader.pages).strip()
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=422, detail="Could not read a valid PDF file") from error
    if not extracted:
        raise HTTPException(status_code=422, detail="PDF contains no extractable text; use OCR for image-only pages.")
    return extracted


def detect_image_media_type(content: bytes) -> str | None:
    if content.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if content.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if content.startswith(b"RIFF") and len(content) >= 12 and content[8:12] == b"WEBP":
        return "image/webp"
    return None


def detect_audio_media_type(content: bytes) -> str | None:
    if content.startswith(b"RIFF") and len(content) >= 12 and content[8:12] == b"WAVE":
        return "audio/wav"
    if content.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if content.startswith(b"OggS"):
        return "audio/ogg"
    if content.startswith(b"fLaC"):
        return "audio/flac"
    if content.startswith(b"ID3") or content[:2] in {b"\xff\xfb", b"\xff\xf3", b"\xff\xf2", b"\xff\xfa"}:
        return "audio/mpeg"
    if len(content) >= 12 and content[4:8] == b"ftyp":
        return "audio/mp4"
    return None


def model_looks_vision_capable(model: str) -> bool:
    lowered = model.lower()
    return any(hint in lowered for hint in VISION_MODEL_HINTS)
