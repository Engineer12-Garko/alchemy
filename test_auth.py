"""Isolated end-to-end smoke tests for the HTTP authentication workflow."""

import os
import sys
import tempfile
from pathlib import Path
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor

REPO_ROOT = Path(__file__).resolve().parent
BACKEND_ROOT = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND_ROOT))

# Set these before importing the app so tests never touch a developer or
# production database, even when those environment variables are already set.
_db_fd, _db_path = tempfile.mkstemp(prefix="alchemy-auth-", suffix=".db")
os.close(_db_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_db_path.replace(os.sep, '/') }"
os.environ["APP_ENV"] = "development"
os.environ["AUTH_ENABLED"] = "true"
os.environ["JWT_SECRET"] = "isolated-auth-test-secret-at-least-32-chars"
os.environ.pop("VERCEL", None)

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.core.database import engine  # noqa: E402


def main() -> int:
    client = TestClient(app)
    suffix = uuid4().hex
    email = f"auth-test-{suffix}@example.com"
    password = "correct-horse-battery-staple"
    try:
        route_keys = [
            (method, route.path)
            for route in app.routes
            if hasattr(route, "methods")
            for method in (route.methods or set())
            if method not in {"HEAD", "OPTIONS"}
        ]
        duplicates = sorted({key for key in route_keys if route_keys.count(key) > 1})
        assert not duplicates, f"Duplicate method/path routes: {duplicates}"

        response = client.get("/api/auth/me")
        assert response.status_code == 401, response.text

        response = client.post(
            "/api/auth/register",
            json={"email": email, "password": password, "display_name": "Test Learner"},
        )
        assert response.status_code == 201, response.text
        registered = response.json()
        assert registered["access_token"]
        assert registered["user"]["email"] == email

        duplicate = client.post(
            "/api/auth/register",
            json={"email": email, "password": password, "display_name": "Test Learner"},
        )
        assert duplicate.status_code == 409, duplicate.text

        login = client.post("/api/auth/login", json={"email": email, "password": password})
        assert login.status_code == 200, login.text
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        me = client.get("/api/auth/me", headers=headers)
        assert me.status_code == 200, me.text
        assert me.json()["id"] == registered["user"]["id"]

        course = client.post(
            "/api/courses",
            headers=headers,
            json={"code": "TEST", "name": "Test Course", "subject": "Mathematics"},
        )
        assert course.status_code == 201, course.text
        course_id = course.json()["id"]
        course_two = client.post(
            "/api/courses",
            headers=headers,
            json={"code": "TEST2", "name": "Second Test Course", "subject": "Mathematics"},
        )
        assert course_two.status_code == 201, course_two.text
        course_two_id = course_two.json()["id"]
        placement_session = client.post(
            f"/api/diagnosis/placement/sessions?course_id={course_id}",
            headers=headers,
        )
        assert placement_session.status_code == 201, placement_session.text
        session_id = placement_session.json()["session_id"]

        placement = client.post(
            "/api/diagnosis/placement",
            headers=headers,
            json={
                "session_id": session_id,
                "course_id": course_id,
                "answers": [
                    {"question_id": "chain_partial_x", "answer": "2x"},
                    {"question_id": "chain_partial_y", "answer": "2y"},
                    {"question_id": "chain_chain_rule", "answer": "2"},
                    {"question_id": "limits_basic", "answer": "2"},
                    {"question_id": "derivative_power", "answer": "3x^2"},
                ]
            },
        )
        assert placement.status_code == 200, placement.text
        assert placement.json()["average_score"] == 100
        assert placement.json()["grading_method"] == "deterministic"

        invalid_login = client.post(
            "/api/auth/login", json={"email": email, "password": "wrong-password"}
        )
        assert invalid_login.status_code == 401, invalid_login.text

        placement_replay = client.post(
            "/api/diagnosis/placement",
            headers=headers,
            json={
                "session_id": session_id,
                "course_id": course_id,
                "answers": [
                    {"question_id": "chain_partial_x", "answer": "2x"},
                    {"question_id": "chain_partial_y", "answer": "2y"},
                    {"question_id": "chain_chain_rule", "answer": "2"},
                    {"question_id": "limits_basic", "answer": "2"},
                    {"question_id": "derivative_power", "answer": "3x^2"},
                ]
            },
        )
        assert placement_replay.status_code == 200, placement_replay.text
        assert placement_replay.json()["session_id"] == session_id

        immutable_replay = client.post(
            "/api/diagnosis/placement",
            headers=headers,
            json={
                "session_id": session_id,
                "course_id": course_id,
                "answers": [
                    {"question_id": "chain_partial_x", "answer": "wrong"},
                    {"question_id": "chain_partial_y", "answer": "wrong"},
                    {"question_id": "chain_chain_rule", "answer": "wrong"},
                ]
            },
        )
        assert immutable_replay.status_code == 409, immutable_replay.text

        unknown_placement_answer = client.post(
            "/api/diagnosis/placement/sessions?course_id=" + str(course_id),
            headers=headers,
        )
        unknown_session_id = unknown_placement_answer.json()["session_id"]
        unknown_submission = client.post(
            "/api/diagnosis/placement",
            headers=headers,
            json={
                "session_id": unknown_session_id,
                "course_id": course_id,
                "answers": [
                    {"question_id": "not-configured", "answer": "2"},
                    {"question_id": "chain_partial_y", "answer": "2y"},
                    {"question_id": "chain_chain_rule", "answer": "2"},
                ]
            },
        )
        assert unknown_submission.status_code == 422, unknown_submission.text

        duplicate_answer = client.post(
            "/api/diagnosis/placement/sessions?course_id=" + str(course_id),
            headers=headers,
        )
        duplicate_session_id = duplicate_answer.json()["session_id"]
        duplicate_submission = client.post(
            "/api/diagnosis/placement",
            headers=headers,
            json={
                "session_id": duplicate_session_id,
                "course_id": course_id,
                "answers": [
                    {"question_id": "chain_partial_x", "answer": "2x"},
                    {"question_id": "chain_partial_x", "answer": "2x"},
                    {"question_id": "chain_partial_y", "answer": "2y"},
                    {"question_id": "chain_chain_rule", "answer": "2"},
                ]
            },
        )
        assert duplicate_submission.status_code == 422, duplicate_submission.text

        missing_answer = client.post(
            "/api/diagnosis/placement/sessions?course_id=" + str(course_id),
            headers=headers,
        )
        missing_session_id = missing_answer.json()["session_id"]
        missing_submission = client.post(
            "/api/diagnosis/placement",
            headers=headers,
            json={
                "session_id": missing_session_id,
                "course_id": course_id,
                "answers": [
                    {"question_id": "chain_partial_x", "answer": "2x"},
                    {"question_id": "chain_partial_y", "answer": ""},
                    {"question_id": "chain_chain_rule", "answer": "2"},
                ]
            },
        )
        assert missing_submission.status_code == 422, missing_submission.text

        sample = client.get(f"/api/quizzes/sample?course_id={course_id}", headers=headers)
        assert sample.status_code == 200, sample.text
        grade = client.post(
            "/api/quizzes/grade",
            headers=headers,
            json={"attempt_id": f"quiz-{suffix}-1", "question_id": sample.json()["id"], "answer": "2", "work": "", "course_id": course_id, "assistance_condition": "unaided"},
        )
        assert grade.status_code == 200, grade.text
        assert grade.json()["correct"] is True
        assert grade.json()["score"] == 100
        assert grade.json()["reasoning_complete"] is None

        grade_replay = client.post(
            "/api/quizzes/grade",
            headers=headers,
            json={"attempt_id": f"quiz-{suffix}-1", "question_id": sample.json()["id"], "answer": "2", "work": "", "course_id": course_id, "assistance_condition": "unaided"},
        )
        assert grade_replay.status_code == 200, grade_replay.text
        assert grade_replay.json() == grade.json()

        cross_course_grade = client.post(
            "/api/quizzes/grade",
            headers=headers,
            json={"attempt_id": f"quiz-{suffix}-cross", "question_id": sample.json()["id"], "answer": "2", "work": "", "course_id": course_two_id, "assistance_condition": "unaided"},
        )
        assert cross_course_grade.status_code == 409, cross_course_grade.text

        concurrent_payload = {
            "attempt_id": f"quiz-{suffix}-concurrent",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": course_id,
            "assistance_condition": "unaided",
        }
        with ThreadPoolExecutor(max_workers=2) as pool:
            concurrent_responses = list(pool.map(
                lambda _: client.post("/api/quizzes/grade", headers=headers, json=concurrent_payload),
                range(2),
            ))
        assert all(response.status_code == 200 for response in concurrent_responses), [
            response.text for response in concurrent_responses
        ]

        overview_before_assisted = client.get("/api/v1/progress/overview", headers=headers)
        assisted_grade = client.post(
            "/api/quizzes/grade",
            headers=headers,
            json={"attempt_id": f"quiz-{suffix}-assisted", "question_id": sample.json()["id"], "answer": "2", "work": "", "course_id": course_id, "assistance_condition": "ai-assisted"},
        )
        assert assisted_grade.status_code == 200, assisted_grade.text
        overview_after_assisted = client.get("/api/v1/progress/overview", headers=headers)
        assert overview_after_assisted.json()["cognitive_mastery"] == overview_before_assisted.json()["cognitive_mastery"]
        course_progress = client.get(f"/api/progress?course_id={course_id}", headers=headers)
        assert course_progress.status_code == 200, course_progress.text
        assert course_progress.json()["assisted_attempts"] >= 1
        assert course_progress.json()["unaided_attempts"] >= 1

        missing_assistance = client.post(
            "/api/quizzes/grade",
            headers=headers,
            json={"attempt_id": f"quiz-{suffix}-missing", "question_id": sample.json()["id"], "answer": "2", "work": "", "course_id": course_id},
        )
        assert missing_assistance.status_code == 422, missing_assistance.text

        invalid_assistance = client.post(
            "/api/quizzes/grade",
            headers=headers,
            json={"attempt_id": f"quiz-{suffix}-invalid", "question_id": sample.json()["id"], "answer": "2", "work": "", "course_id": course_id, "assistance_condition": "unknown"},
        )
        assert invalid_assistance.status_code == 422, invalid_assistance.text

        # Repeated unscoped review writes must target the same row despite SQL
        # NULL uniqueness semantics.
        grade_again = client.post(
            "/api/quizzes/grade",
            headers=headers,
            json={"attempt_id": f"quiz-{suffix}-2", "question_id": sample.json()["id"], "answer": "2", "work": "", "course_id": course_id, "assistance_condition": "unaided"},
        )
        assert grade_again.status_code == 200, grade_again.text
        reviews = client.get("/api/scheduler/reviews", headers=headers)
        assert reviews.status_code == 200, reviews.text
        assert len(reviews.json()) == 1

        review_submit = client.post(
            "/api/scheduler/reviews",
            headers=headers,
            json={"attempt_id": f"review-{suffix}-1", "concept": "Multivariable chain rule", "quality": 4, "course_id": course_id, "assistance_condition": "unaided"},
        )
        assert review_submit.status_code == 200, review_submit.text
        review_replay = client.post(
            "/api/scheduler/reviews",
            headers=headers,
            json={"attempt_id": f"review-{suffix}-1", "concept": "Multivariable chain rule", "quality": 4, "course_id": course_id, "assistance_condition": "unaided"},
        )
        assert review_replay.status_code == 200, review_replay.text
        assert review_replay.json() == review_submit.json()

        overview = client.get("/api/v1/progress/overview", headers=headers)
        assert overview.status_code == 200, overview.text
        assert overview.json()["cognitive_mastery"] > 0

        spoofed_pdf = client.post(
            "/api/materials",
            headers=headers,
            files={"file": ("notes.pdf", b"plain text pretending to be a PDF", "application/pdf")},
        )
        assert spoofed_pdf.status_code == 422, spoofed_pdf.text

        spoofed_text = client.post(
            "/api/materials",
            headers=headers,
            files={"file": ("notes.txt", b"hello\x00binary", "text/plain")},
        )
        assert spoofed_text.status_code == 422, spoofed_text.text

        spoofed_image = client.post(
            "/api/multimodal/ocr",
            headers=headers,
            files={"file": ("handwriting.png", b"not an image", "image/png")},
        )
        assert spoofed_image.status_code == 422, spoofed_image.text

        empty_text = client.post(
            "/api/materials",
            headers=headers,
            files={"file": ("empty.txt", b"", "text/plain")},
        )
        assert empty_text.status_code == 422, empty_text.text

        latin1_text = client.post(
            "/api/materials",
            headers=headers,
            files={"file": ("cafe.txt", "Café notes".encode("latin-1"), "text/plain")},
        )
        assert latin1_text.status_code == 201, latin1_text.text

        octet_markdown = client.post(
            "/api/materials",
            headers=headers,
            files={"file": ("notes.md", b"# Chain rule notes", "application/octet-stream")},
        )
        assert octet_markdown.status_code == 201, octet_markdown.text

        octet_image = client.post(
            "/api/multimodal/ocr",
            headers=headers,
            files={"file": ("handwriting.png", b"not an image", "application/octet-stream")},
        )
        assert octet_image.status_code == 415, octet_image.text

        valid_text = client.post(
            "/api/materials",
            headers=headers,
            files={"file": ("notes.txt", b"Chain rule lecture notes", "text/plain")},
        )
        assert valid_text.status_code == 201, valid_text.text
        material_id = valid_text.json()["id"]
        search = client.get("/api/materials/search?q=Chain%20rule", headers=headers)
        assert search.status_code == 200, search.text
        assert any(item["id"] == material_id for item in search.json()["results"])

        other_register = client.post(
            "/api/auth/register",
            json={
                "email": f"auth-other-{suffix}@example.com",
                "password": "other-correct-horse-battery",
                "display_name": "Other Learner",
            },
        )
        assert other_register.status_code == 201, other_register.text
        other_login = client.post(
            "/api/auth/login",
            json={
                "email": f"auth-other-{suffix}@example.com",
                "password": "other-correct-horse-battery",
            },
        )
        other_headers = {"Authorization": f"Bearer {other_login.json()['access_token']}"}
        cross_material = client.get(f"/api/materials/{material_id}", headers=other_headers)
        assert cross_material.status_code == 404, cross_material.text

        print("PASS: auth, ownership, upload signature, and unscoped review smoke tests")
        return 0
    finally:
        client.close()
        engine.dispose()
        try:
            os.remove(_db_path)
        except OSError:
            pass


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"FAIL: {error}", file=sys.stderr)
        raise
