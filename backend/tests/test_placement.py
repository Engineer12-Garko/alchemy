def test_math_placement_keeps_chain_rule_and_adds_concepts(client, learner):
    catalog = client.get(
        f"/api/diagnosis/placement?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert catalog.status_code == 200
    questions = catalog.json()["questions"]
    ids = {item["question_id"] for item in questions}
    concepts = {item["concept"] for item in questions}
    assert {"chain_partial_x", "chain_partial_y", "chain_chain_rule"} <= ids
    assert "Multivariable chain rule" in concepts
    assert len(concepts) >= 3
    for item in questions:
        assert "accepted_answers" not in item
        assert "answer" not in item


def test_non_math_course_gets_course_aware_placement(client, learner):
    course = client.post(
        "/api/courses",
        headers=learner["headers"],
        json={"code": f"CS{learner['suffix'][:4].upper()}", "name": "Intro CS", "subject": "Computer Science"},
    )
    session = client.post(
        f"/api/diagnosis/placement/sessions?course_id={course.json()['id']}",
        headers=learner["headers"],
    )
    assert session.status_code == 201, session.text
    questions = session.json()["questions"]
    concepts = {item["concept"] for item in questions}
    assert len(questions) >= 3
    assert len(concepts) >= 2
    answers = [{"question_id": item["question_id"], "answer": "placeholder"} for item in questions]
    submitted = client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={
            "session_id": session.json()["session_id"],
            "course_id": course.json()["id"],
            "answers": answers,
        },
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["grading_method"] == "deterministic"
    assert "gaps" in submitted.json()


def test_incomplete_placement_is_rejected_without_partial_persist(client, learner):
    session = client.post(
        f"/api/diagnosis/placement/sessions?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    questions = session.json()["questions"]
    response = client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={
            "session_id": session.json()["session_id"],
            "course_id": learner["course_id"],
            "answers": [{"question_id": questions[0]["question_id"], "answer": "2x"}],
        },
    )
    assert response.status_code == 422
    diagnosis = client.get(f"/api/diagnosis?course_id={learner['course_id']}", headers=learner["headers"]).json()
    assert diagnosis["attempts"] == 0
