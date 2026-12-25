from uuid import uuid4


def test_register_login_and_reject_whitespace_name(client):
    suffix = uuid4().hex
    rejected = client.post(
        "/api/auth/register",
        json={"email": f"ws-{suffix}@example.com", "password": "correct-horse-battery", "display_name": "   "},
    )
    assert rejected.status_code == 422

    created = client.post(
        "/api/auth/register",
        json={"email": f"ok-{suffix}@example.com", "password": "correct-horse-battery", "display_name": "Ada"},
    )
    assert created.status_code == 201
    token = created.json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["display_name"] == "Ada"

    login = client.post("/api/auth/login", json={"email": f"ok-{suffix}@example.com", "password": "correct-horse-battery"})
    assert login.status_code == 200

    prefs = client.patch(
        "/api/auth/preferences",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "display_name": "Ada Lovelace",
            "weekly_goal_hours": 6,
            "preferred_modality": "visual",
            "reminders_enabled": True,
        },
    )
    assert prefs.status_code == 200
    assert prefs.json()["display_name"] == "Ada Lovelace"


def test_protected_routes_require_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/courses").status_code == 401
    assert client.get("/api/progress").status_code == 401


def test_expired_or_invalid_token_is_rejected(client):
    response = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401


def test_learners_cannot_access_each_others_records(client, learner, other_learner):
    material = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("notes.txt", b"Chain rule notes", "text/plain")},
    )
    assert material.status_code == 201
    material_id = material.json()["id"]

    task = client.post(
        "/api/planner/tasks",
        headers=learner["headers"],
        json={
            "title": "Review chain rule",
            "due_at": "2026-12-30T12:00:00+00:00",
            "duration_minutes": 25,
            "course_id": learner["course_id"],
        },
    )
    assert task.status_code == 201
    task_id = task.json()["id"]

    assert client.get(f"/api/materials/{material_id}", headers=other_learner["headers"]).status_code == 404
    assert client.patch(
        f"/api/planner/tasks/{task_id}",
        headers=other_learner["headers"],
        json={"completed": True},
    ).status_code == 404
    assert client.delete(f"/api/planner/tasks/{task_id}", headers=other_learner["headers"]).status_code == 404
    foreign_course = client.get(
        f"/api/progress?course_id={learner['course_id']}",
        headers=other_learner["headers"],
    )
    assert foreign_course.status_code == 404


def test_duplicate_course_codes_are_per_learner(client, learner, other_learner):
    first = client.post(
        "/api/courses",
        headers=learner["headers"],
        json={"code": "SHARED", "name": "Shared code", "subject": "Math"},
    )
    second = client.post(
        "/api/courses",
        headers=other_learner["headers"],
        json={"code": "SHARED", "name": "Shared code", "subject": "Math"},
    )
    duplicate = client.post(
        "/api/courses",
        headers=learner["headers"],
        json={"code": "SHARED", "name": "Again", "subject": "Math"},
    )
    assert first.status_code == 201
    assert second.status_code == 201
    assert duplicate.status_code == 409
