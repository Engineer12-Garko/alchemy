def test_material_upload_and_keyword_search(client, learner, other_learner):
    uploaded = client.post(
        f"/api/materials?course_id={learner['course_id']}",
        headers=learner["headers"],
        files={"file": ("chain.md", b"The multivariable chain rule combines partial derivatives along each branch.", "text/markdown")},
    )
    assert uploaded.status_code == 201, uploaded.text
    search = client.get(
        f"/api/materials/search?q=chain%20rule&course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert search.status_code == 200, search.text
    results = search.json()["results"]
    assert results
    assert results[0]["filename"] == "chain.md"
    assert "chain" in results[0]["snippet"].lower()
    hidden = client.get(
        "/api/materials/search?q=chain%20rule",
        headers=other_learner["headers"],
    )
    assert hidden.status_code == 200
    assert hidden.json()["results"] == []


def test_empty_search_query_is_rejected(client, learner):
    response = client.get("/api/materials/search?q=", headers=learner["headers"])
    assert response.status_code == 422


def test_resource_recommendations_follow_gaps(client, learner):
    session = client.post(
        f"/api/diagnosis/placement/sessions?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    questions = session.json()["questions"]
    answers = [{"question_id": item["question_id"], "answer": "nope"} for item in questions]
    placed = client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={"session_id": session.json()["session_id"], "course_id": learner["course_id"], "answers": answers},
    )
    assert placed.status_code == 200
    recs = client.get(
        f"/api/resources/recommendations?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert recs.status_code == 200, recs.text
    items = recs.json()["recommendations"]
    assert items
    assert all({"title", "kind", "concept", "reason"} <= set(item) for item in items)


def test_explainers_are_interactive_and_concept_scoped(client, learner):
    listing = client.get("/api/explainers", headers=learner["headers"])
    assert listing.status_code == 200
    explainers = listing.json()["explainers"]
    assert explainers
    detail = client.get("/api/explainers/multivariable-chain-rule", headers=learner["headers"])
    assert detail.status_code == 200, detail.text
    body = detail.json()
    assert body["widget"] in {"graph", "steps", "slider"}
    assert body["steps"]
    missing = client.get("/api/explainers/not-a-concept", headers=learner["headers"])
    assert missing.status_code == 404


def test_planner_recommendations_use_gaps_reviews_and_deadlines(client, learner):
    session = client.post(
        f"/api/diagnosis/placement/sessions?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    questions = session.json()["questions"]
    client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={
            "session_id": session.json()["session_id"],
            "course_id": learner["course_id"],
            "answers": [{"question_id": item["question_id"], "answer": "nope"} for item in questions],
        },
    )
    exam = client.post(
        "/api/planner/tasks",
        headers=learner["headers"],
        json={
            "title": "Calculus midterm",
            "description": "Exam covering chain rule",
            "due_at": "2026-12-28T09:00:00+00:00",
            "duration_minutes": 90,
            "course_id": learner["course_id"],
            "kind": "exam",
        },
    )
    assert exam.status_code == 201, exam.text
    recs = client.get(
        f"/api/planner/recommendations?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert recs.status_code == 200, recs.text
    body = recs.json()
    assert body["recommendations"]
    sources = {item["source"] for item in body["recommendations"]}
    assert sources & {"gap", "review", "exam", "deadline"}
    manual = client.get(f"/api/planner/tasks?course_id={learner['course_id']}", headers=learner["headers"])
    assert any(task["title"] == "Calculus midterm" for task in manual.json())


def test_malformed_pdf_is_a_client_error(client, learner):
    response = client.post(
        "/api/materials",
        headers=learner["headers"],
        files={"file": ("notes.pdf", b"%PDF-not-a-real-pdf", "application/pdf")},
    )
    assert response.status_code == 422
