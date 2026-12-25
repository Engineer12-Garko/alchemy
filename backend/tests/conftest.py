"""Isolated pytest fixtures. Environment is set before the app is imported."""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND_ROOT))

_db_fd, _db_path = tempfile.mkstemp(prefix="alchemy-pytest-", suffix=".db")
os.close(_db_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_db_path.replace(os.sep, '/')}"
os.environ["APP_ENV"] = "development"
os.environ["AUTH_ENABLED"] = "true"
os.environ["JWT_SECRET"] = "isolated-auth-test-secret-at-least-32-chars"
os.environ.pop("VERCEL", None)
os.environ.pop("OPENAI_API_KEY", None)
os.environ.pop("OPENAI_BASE_URL", None)
os.environ.pop("OPENAI_MODEL", None)
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GEMINI_MODEL", None)
os.environ["AI_PROVIDER"] = "auto"

from fastapi.testclient import TestClient  # noqa: E402
from app.core.database import Base, engine  # noqa: E402
import app.models  # noqa: E402,F401
import app.modules_dev1.auth.models  # noqa: E402,F401
import app.modules_dev1.learner_model.models  # noqa: E402,F401
from app.main import app as fastapi_app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _create_schema():
    Base.metadata.create_all(bind=engine)
    yield
    engine.dispose()
    try:
        os.remove(_db_path)
    except OSError:
        pass


@pytest.fixture
def client():
    with TestClient(fastapi_app) as test_client:
        yield test_client


@pytest.fixture
def learner(client: TestClient):
    suffix = uuid4().hex
    email = f"learner-{suffix}@example.com"
    password = "correct-horse-battery-staple"
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "display_name": "Test Learner"},
    )
    assert response.status_code == 201, response.text
    token = response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    course = client.post(
        "/api/courses",
        headers=headers,
        json={"code": f"C{suffix[:6].upper()}", "name": "Calculus", "subject": "Mathematics"},
    )
    assert course.status_code == 201, course.text
    return {
        "email": email,
        "password": password,
        "headers": headers,
        "user": response.json()["user"],
        "course_id": course.json()["id"],
        "suffix": suffix,
    }


@pytest.fixture
def other_learner(client: TestClient):
    suffix = uuid4().hex
    email = f"other-{suffix}@example.com"
    password = "other-correct-horse-battery"
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "display_name": "Other Learner"},
    )
    assert response.status_code == 201, response.text
    token = response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    course = client.post(
        "/api/courses",
        headers=headers,
        json={"code": f"O{suffix[:6].upper()}", "name": "Physics", "subject": "Physics"},
    )
    assert course.status_code == 201, course.text
    return {
        "headers": headers,
        "user": response.json()["user"],
        "course_id": course.json()["id"],
    }
