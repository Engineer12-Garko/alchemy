"""Upload, OCR, transcription, ownership, and size-limit coverage."""

from __future__ import annotations

import json
from datetime import timedelta
from io import BytesIO

import httpx
import pytest
import respx
from pypdf import PdfWriter

from app.core.config import get_settings
from app.core.security import create_access_token
from app import api as api_module
from tests.upload_fixtures import MINIMAL_PDF, PNG_1X1, WAV_HEADER, WEBM_HEADER


def _chat_response(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


@pytest.fixture
def openai_settings(monkeypatch):
    settings = get_settings()
    targets = [settings]
    if api_module.settings is not settings:
        targets.append(api_module.settings)
    for target in targets:
        monkeypatch.setattr(target, "ai_provider", "openai")
        monkeypatch.setattr(target, "openai_base_url", "https://api.openai.test/v1")
        monkeypatch.setattr(target, "openai_api_key", "sk-test")
        monkeypatch.setattr(target, "openai_model", "openai/gpt-oss-120b")
        monkeypatch.setattr(target, "openai_vision_model", "qwen/qwen3.8-27b")
        monkeypatch.setattr(target, "openai_transcription_model", "whisper-large-v3-turbo")
        monkeypatch.setattr(target, "gemini_api_key", "")
        monkeypatch.setattr(target, "gemini_model", "")
    return api_module.settings


def test_text_markdown_csv_and_pdf_uploads_succeed(client, learner):
    headers = learner["headers"]
    course_id = learner["course_id"]
    cases = [
        ("notes.txt", b"Chain rule lecture notes", "text/plain"),
        ("notes.md", b"# Chain rule\nPartial derivatives.", "text/markdown"),
        ("notes.csv", b"concept,score\nchain rule,80\n", "text/csv"),
        ("notes.pdf", MINIMAL_PDF, "application/pdf"),
    ]
    for filename, content, content_type in cases:
        response = client.post(
            f"/api/materials?course_id={course_id}",
            headers=headers,
            files={"file": (filename, content, content_type)},
        )
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["filename"] == filename
        assert body["characters_extracted"] > 0
        detail = client.get(f"/api/materials/{body['id']}", headers=headers)
        assert detail.status_code == 200
        assert detail.json()["text"].strip()


def test_octet_stream_mime_does_not_reject_valid_documents(client, learner):
    headers = learner["headers"]
    for filename, content in (
        ("notes.txt", b"Plain lecture notes"),
        ("notes.md", b"# Markdown notes"),
        ("notes.csv", b"a,b\n1,2\n"),
        ("notes.pdf", MINIMAL_PDF),
    ):
        response = client.post(
            "/api/materials",
            headers=headers,
            files={"file": (filename, content, "application/octet-stream")},
        )
        assert response.status_code == 201, f"{filename}: {response.text}"


def test_latin1_text_is_accepted(client, learner):
    response = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("cafe.txt", "Café résumé notes".encode("latin-1"), "text/plain")},
    )
    assert response.status_code == 201, response.text
    detail = client.get(f"/api/materials/{response.json()['id']}", headers=learner["headers"])
    assert "Caf" in detail.json()["text"]


def test_empty_and_whitespace_text_uploads_are_rejected(client, learner):
    headers = learner["headers"]
    for filename, content in (("empty.txt", b""), ("blank.txt", b"  \n\t  ")):
        response = client.post(
            "/api/materials",
            headers=headers,
            files={"file": (filename, content, "text/plain")},
        )
        assert response.status_code == 422, response.text
        assert "empty" in response.json()["detail"].lower()
    listing = client.get("/api/materials", headers=headers)
    assert listing.json() == []


def test_unsupported_docx_and_html_are_rejected(client, learner):
    headers = learner["headers"]
    docx = client.post(
        "/api/materials",
        headers=headers,
        files={"file": ("notes.docx", b"PK\x03\x04fake-docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert docx.status_code == 415, docx.text
    html = client.post(
        "/api/materials",
        headers=headers,
        files={"file": ("page.html", b"<html>notes</html>", "text/html")},
    )
    assert html.status_code == 415, html.text


def test_malformed_and_scanned_pdfs_are_client_errors(client, learner):
    headers = learner["headers"]
    malformed = client.post(
        "/api/materials",
        headers=headers,
        files={"file": ("broken.pdf", b"%PDF-not-a-real-pdf", "application/pdf")},
    )
    assert malformed.status_code == 422, malformed.text
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buffer = BytesIO()
    writer.write(buffer)
    scanned = client.post(
        "/api/materials",
        headers=headers,
        files={"file": ("scan.pdf", buffer.getvalue(), "application/pdf")},
    )
    assert scanned.status_code == 422, scanned.text
    assert "ocr" in scanned.json()["detail"].lower() or "extractable" in scanned.json()["detail"].lower()
    listing = client.get("/api/materials", headers=headers)
    assert listing.json() == []


def test_encrypted_pdf_is_a_client_error(client, learner):
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.encrypt("secret")
    buffer = BytesIO()
    writer.write(buffer)
    response = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("locked.pdf", buffer.getvalue(), "application/pdf")},
    )
    assert response.status_code == 422, response.text
    assert response.status_code != 500


def test_oversized_upload_returns_friendly_413(client, learner, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "max_upload_mb", 1)
    payload = b"a" * (1024 * 1024 + 20)
    response = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("big.txt", payload, "text/plain")},
    )
    assert response.status_code == 413, response.text
    assert "MB" in response.json()["detail"]


def test_vercel_upload_limit_is_enforced_before_platform_413(client, learner, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    payload = b"a" * (4 * 1024 * 1024 + 50)
    response = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("big.txt", payload, "text/plain")},
    )
    assert response.status_code == 413, response.text
    detail = response.json()["detail"].lower()
    assert "4" in detail
    assert "mb" in detail


def test_missing_and_foreign_course_ids_are_rejected(client, learner, other_learner):
    missing = client.post(
        "/api/materials?course_id=999999",
        headers=learner["headers"],
        files={"file": ("notes.txt", b"hello notes", "text/plain")},
    )
    assert missing.status_code == 404
    foreign = client.post(
        f"/api/materials?course_id={other_learner['course_id']}",
        headers=learner["headers"],
        files={"file": ("notes.txt", b"hello notes", "text/plain")},
    )
    assert foreign.status_code == 404


def test_unauthenticated_and_expired_tokens_cannot_upload(client, learner):
    unauth = client.post("/api/materials", files={"file": ("notes.txt", b"hello notes", "text/plain")})
    assert unauth.status_code == 401
    expired = create_access_token({"sub": learner["user"]["id"]}, expires_delta=timedelta(seconds=-5))
    response = client.post(
        "/api/materials",
        headers={"Authorization": f"Bearer {expired}"},
        files={"file": ("notes.txt", b"hello notes", "text/plain")},
    )
    assert response.status_code == 401
    ocr = client.post(
        "/api/multimodal/ocr",
        headers={"Authorization": f"Bearer {expired}"},
        files={"file": ("eq.png", PNG_1X1, "image/png")},
    )
    assert ocr.status_code == 401
    audio = client.post(
        "/api/multimodal/transcribe",
        headers={"Authorization": f"Bearer {expired}"},
        files={"file": ("note.webm", WEBM_HEADER, "audio/webm")},
    )
    assert audio.status_code == 401


def test_filename_is_sanitized_and_cannot_escape_directories(client, learner):
    response = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("../../etc/passwd.txt", b"safe lecture notes", "text/plain")},
    )
    assert response.status_code == 201, response.text
    assert response.json()["filename"] == "passwd.txt"
    assert "/" not in response.json()["filename"]
    assert ".." not in response.json()["filename"]


def test_search_finds_material_immediately_after_upload(client, learner):
    uploaded = client.post(
        f"/api/materials?course_id={learner['course_id']}",
        headers=learner["headers"],
        files={"file": ("chain.md", b"The multivariable chain rule combines partial derivatives.", "text/markdown")},
    )
    assert uploaded.status_code == 201, uploaded.text
    search = client.get(
        f"/api/materials/search?q=chain%20rule&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert search.status_code == 200, search.text
    results = search.json()["results"]
    assert results
    assert results[0]["id"] == uploaded.json()["id"]


def test_duplicate_upload_creates_a_second_owned_row(client, learner):
    headers = learner["headers"]
    first = client.post("/api/materials", headers=headers, files={"file": ("notes.txt", b"same notes", "text/plain")})
    second = client.post("/api/materials", headers=headers, files={"file": ("notes.txt", b"same notes", "text/plain")})
    assert first.status_code == 201 and second.status_code == 201
    assert first.json()["id"] != second.json()["id"]
    listing = client.get("/api/materials", headers=headers)
    assert len(listing.json()) == 2


def test_other_learner_cannot_read_uploaded_material(client, learner, other_learner):
    uploaded = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("secret.txt", b"private notes", "text/plain")},
    )
    material_id = uploaded.json()["id"]
    hidden = client.get(f"/api/materials/{material_id}", headers=other_learner["headers"])
    assert hidden.status_code == 404
    listing = client.get("/api/materials", headers=other_learner["headers"])
    assert listing.json() == []


def test_upload_limits_endpoint_reports_effective_cap(client, learner, monkeypatch):
    local = client.get("/api/uploads/limits", headers=learner["headers"])
    assert local.status_code == 200, local.text
    body = local.json()
    assert body["max_bytes"] >= 1024 * 1024
    assert ".pdf" in body["material_extensions"]
    monkeypatch.setenv("VERCEL", "1")
    vercel = client.get("/api/uploads/limits", headers=learner["headers"])
    assert vercel.json()["max_bytes"] <= 4 * 1024 * 1024


@respx.mock
def test_ocr_accepts_octet_stream_png_and_uses_vision_model(client, learner, openai_settings):
    route = respx.post("https://api.openai.test/v1/chat/completions").mock(return_value=_chat_response("x^2 + 1"))
    response = client.post(
        "/api/multimodal/ocr",
        headers=learner["headers"],
        files={"file": ("eq.png", PNG_1X1, "application/octet-stream")},
    )
    assert response.status_code == 200, response.text
    assert "x^2" in response.json()["transcription"]
    sent = json.loads(route.calls[0].request.content)
    assert sent["model"] == "qwen/qwen3.8-27b"
    image_part = sent["messages"][0]["content"][1]
    assert image_part["type"] == "image_url"
    assert image_part["image_url"]["url"].startswith("data:image/png;base64,")


def test_ocr_without_vision_model_returns_actionable_error(client, learner, openai_settings, monkeypatch):
    monkeypatch.setattr(openai_settings, "openai_vision_model", "")
    response = client.post(
        "/api/multimodal/ocr",
        headers=learner["headers"],
        files={"file": ("eq.png", PNG_1X1, "image/png")},
    )
    assert response.status_code == 503, response.text
    detail = response.json()["detail"]
    assert "OPENAI_VISION_MODEL" in detail
    assert "gpt-oss-120b" in detail or "vision" in detail.lower()


def test_ocr_rejects_empty_and_spoofed_images(client, learner, openai_settings):
    empty = client.post(
        "/api/multimodal/ocr",
        headers=learner["headers"],
        files={"file": ("eq.png", b"", "image/png")},
    )
    assert empty.status_code == 422
    spoofed = client.post(
        "/api/multimodal/ocr",
        headers=learner["headers"],
        files={"file": ("eq.png", b"not an image", "image/png")},
    )
    assert spoofed.status_code == 422


@respx.mock
def test_transcription_uses_dedicated_model_and_inferred_audio_type(client, learner, openai_settings):
    route = respx.post("https://api.openai.test/v1/audio/transcriptions").mock(
        return_value=httpx.Response(200, json={"text": "chain rule notes"})
    )
    response = client.post(
        "/api/multimodal/transcribe",
        headers=learner["headers"],
        files={"file": ("note.webm", WEBM_HEADER, "application/octet-stream")},
    )
    assert response.status_code == 200, response.text
    assert response.json()["transcription"] == "chain rule notes"
    request = route.calls[0].request
    body = request.content
    assert b"whisper-large-v3-turbo" in body
    assert b"openai/gpt-oss-120b" not in body
    assert b"audio/webm" in body or b"note.webm" in body


def test_transcription_without_dedicated_model_is_explicit(client, learner, openai_settings, monkeypatch):
    monkeypatch.setattr(openai_settings, "openai_transcription_model", "")
    response = client.post(
        "/api/multimodal/transcribe",
        headers=learner["headers"],
        files={"file": ("note.webm", WEBM_HEADER, "audio/webm")},
    )
    assert response.status_code == 503, response.text
    assert "OPENAI_TRANSCRIPTION_MODEL" in response.json()["detail"]


def test_transcription_rejects_empty_and_non_audio(client, learner, openai_settings):
    empty = client.post(
        "/api/multimodal/transcribe",
        headers=learner["headers"],
        files={"file": ("note.webm", b"", "audio/webm")},
    )
    assert empty.status_code == 422
    spoofed = client.post(
        "/api/multimodal/transcribe",
        headers=learner["headers"],
        files={"file": ("note.webm", MINIMAL_PDF, "audio/webm")},
    )
    assert spoofed.status_code == 422
    wav = client.post(
        "/api/multimodal/transcribe",
        headers=learner["headers"],
        files={"file": ("note.wav", WAV_HEADER, "audio/wav")},
    )
    # WAV header alone is valid enough to pass type checks; provider is unmocked so
    # this may 502, but it must not be a 415/422 type rejection.
    assert wav.status_code not in {415, 422}
