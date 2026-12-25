def test_sample_question_hides_reference_answer(client, learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    assert sample.status_code == 200
    body = sample.json()
    assert "expected_answer" not in body
    assert "answer" not in body
    assert body["prompt"]


def test_quiz_grade_without_course_id_is_handled_gracefully(client, learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    missing = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"missing-course-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "assistance_condition": "unaided",
        },
    )
    assert missing.status_code == 200, missing.text
    assert missing.json()["correct"] is True

    null_course = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"null-course-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": None,
            "assistance_condition": "unaided",
        },
    )
    assert null_course.status_code == 200, null_course.text


def test_quiz_grade_without_any_course_returns_clear_error(client, learner):
    sample = client.get("/api/quizzes/sample", headers=learner["headers"])
    assert sample.status_code == 200
    response = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"no-course-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "assistance_condition": "unaided",
        },
    )
    assert response.status_code == 400
    detail = str(response.json()["detail"]).lower()
    assert "course" in detail


def test_cross_course_grading_is_rejected(client, learner):
    second = client.post(
        "/api/courses",
        headers=learner["headers"],
        json={"code": f"X{learner['suffix'][:5].upper()}", "name": "Other", "subject": "Math"},
    )
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    response = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"cross-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": second.json()["id"],
            "assistance_condition": "unaided",
        },
    )
    assert response.status_code == 409


def test_quiz_replay_returns_original_result(client, learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    payload = {
        "attempt_id": f"replay-{learner['suffix']}",
        "question_id": sample.json()["id"],
        "answer": "2",
        "work": "",
        "course_id": learner["course_id"],
        "assistance_condition": "unaided",
    }
    first = client.post("/api/quizzes/grade", headers=learner["headers"], json=payload)
    replay = client.post("/api/quizzes/grade", headers=learner["headers"], json=payload)
    assert first.status_code == 200
    assert replay.json() == first.json()
    mismatch = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={**payload, "answer": "0"},
    )
    assert mismatch.status_code == 409
