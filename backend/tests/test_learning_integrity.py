from uuid import uuid4


def _place(client, learner, answers=None):
    session = client.post(
        f"/api/diagnosis/placement/sessions?course_id={learner['course_id']}",
        headers=learner["headers"],
    )
    assert session.status_code == 201, session.text
    questions = session.json()["questions"]
    payload_answers = answers or [
        {"question_id": question["question_id"], "answer": "placeholder"}
        for question in questions
    ]
    return session.json()["session_id"], questions, payload_answers


def test_placement_replay_is_idempotent_and_immutable(client, learner):
    session_id, questions, _ = _place(client, learner)
    answers = []
    for question in questions:
        if question["question_id"] == "chain_partial_x":
            answers.append({"question_id": question["question_id"], "answer": "2x"})
        elif question["question_id"] == "chain_partial_y":
            answers.append({"question_id": question["question_id"], "answer": "2y"})
        elif question["question_id"] == "chain_chain_rule":
            answers.append({"question_id": question["question_id"], "answer": "2"})
        else:
            answers.append({"question_id": question["question_id"], "answer": "unknown"})
    first = client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={"session_id": session_id, "course_id": learner["course_id"], "answers": answers},
    )
    assert first.status_code == 200, first.text
    replay = client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={"session_id": session_id, "course_id": learner["course_id"], "answers": answers},
    )
    assert replay.status_code == 200
    assert replay.json()["session_id"] == session_id
    mutated = [{**item, "answer": "changed"} for item in answers]
    conflict = client.post(
        "/api/diagnosis/placement",
        headers=learner["headers"],
        json={"session_id": session_id, "course_id": learner["course_id"], "answers": mutated},
    )
    assert conflict.status_code == 409


def test_assisted_quiz_does_not_change_unaided_mastery(client, learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    assert sample.status_code == 200
    unaided = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"unaided-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": learner["course_id"],
            "assistance_condition": "unaided",
        },
    )
    assert unaided.status_code == 200, unaided.text
    before = client.get("/api/v1/progress/overview", headers=learner["headers"]).json()["cognitive_mastery"]
    assisted = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"assisted-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": learner["course_id"],
            "assistance_condition": "ai-assisted",
        },
    )
    assert assisted.status_code == 200
    after = client.get("/api/v1/progress/overview", headers=learner["headers"]).json()
    assert after["cognitive_mastery"] == before
    progress = client.get(f"/api/progress?course_id={learner['course_id']}", headers=learner["headers"]).json()
    assert progress["assisted_attempts"] >= 1
    assert progress["unaided_attempts"] >= 1


def test_progress_overview_uses_real_retention_curve(client, learner):
    empty = client.get("/api/v1/progress/overview", headers=learner["headers"])
    assert empty.status_code == 200
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"curve-{uuid4().hex}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": learner["course_id"],
            "assistance_condition": "unaided",
        },
    )
    overview = client.get("/api/v1/progress/overview", headers=learner["headers"]).json()
    assert overview["cognitive_mastery"] > 0
    assert overview["memory_decay_curve"]
    days = [point["day"] for point in overview["memory_decay_curve"]]
    assert days == [1, 3, 7, 14, 30]
    retentions = [point["predicted_retention"] for point in overview["memory_decay_curve"]]
    assert retentions == sorted(retentions, reverse=True)
    assert overview["retention_index"] > 0


def test_review_quality_bounds_and_replay(client, learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"review-src-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": learner["course_id"],
            "assistance_condition": "unaided",
        },
    )
    too_high = client.post(
        "/api/scheduler/reviews",
        headers=learner["headers"],
        json={
            "attempt_id": f"review-bad-{learner['suffix']}",
            "concept": "Multivariable chain rule",
            "quality": 6,
            "course_id": learner["course_id"],
            "assistance_condition": "unaided",
        },
    )
    assert too_high.status_code == 422
    payload = {
        "attempt_id": f"review-ok-{learner['suffix']}",
        "concept": "Multivariable chain rule",
        "quality": 4,
        "course_id": learner["course_id"],
        "assistance_condition": "unaided",
    }
    first = client.post("/api/scheduler/reviews", headers=learner["headers"], json=payload)
    replay = client.post("/api/scheduler/reviews", headers=learner["headers"], json=payload)
    assert first.status_code == 200, first.text
    assert replay.status_code == 200
    assert replay.json() == first.json()
