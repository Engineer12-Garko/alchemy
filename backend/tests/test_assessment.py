def test_step_grading_uses_server_owned_reference(client, learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    question_id = sample.json()["id"]
    forged = client.post(
        "/api/v1/assessment/submit",
        headers=learner["headers"],
        json={
            "course_id": learner["course_id"],
            "concept_id": "Multivariable chain rule",
            "question_id": question_id,
            "raw_final_answer": "2",
            "canonical_answer": "forged",
            "step_evaluations": [
                {"step_id": "branches", "step_name": "Show both branches", "response": "dz/dx and dz/dy", "is_correct": True},
                {"step_id": "value", "step_name": "Evaluate", "response": "2", "is_correct": True},
            ],
            "turnaround_seconds": 12,
            "assistance_condition": "unaided",
            "attempt_id": f"step-{learner['suffix']}",
        },
    )
    assert forged.status_code == 200, forged.text
    body = forged.json()
    assert body["question_id"] == question_id
    assert "score_ratio" in body
    assert all("is_correct" in step for step in body["step_evaluations"])
    # Client-supplied correctness must not be trusted: a wrong final answer cannot score as mastered.
    wrong = client.post(
        "/api/v1/assessment/submit",
        headers=learner["headers"],
        json={
            "course_id": learner["course_id"],
            "concept_id": "Multivariable chain rule",
            "question_id": question_id,
            "raw_final_answer": "0",
            "step_evaluations": [
                {"step_id": "branches", "step_name": "Show both branches", "response": "guess", "is_correct": True},
                {"step_id": "value", "step_name": "Evaluate", "response": "0", "is_correct": True},
            ],
            "turnaround_seconds": 8,
            "assistance_condition": "unaided",
            "attempt_id": f"step-wrong-{learner['suffix']}",
        },
    )
    assert wrong.status_code == 200, wrong.text
    assert wrong.json()["score_ratio"] < 0.7
    assert wrong.json()["verdict"] != "Mastered"


def test_step_grading_requires_owned_question(client, learner, other_learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    response = client.post(
        "/api/v1/assessment/submit",
        headers=other_learner["headers"],
        json={
            "course_id": other_learner["course_id"],
            "concept_id": "Multivariable chain rule",
            "question_id": sample.json()["id"],
            "raw_final_answer": "2",
            "step_evaluations": [
                {"step_id": "value", "step_name": "Evaluate", "response": "2"},
            ],
            "turnaround_seconds": 5,
            "assistance_condition": "unaided",
            "attempt_id": f"stolen-{learner['suffix']}",
        },
    )
    assert response.status_code == 404


def test_method_module_enforces_step_order(client, learner):
    session = client.post("/api/method-modules/visual/sessions", headers=learner["headers"])
    assert session.status_code == 201
    session_id = session.json()["session_id"]
    locked = client.post(
        f"/api/method-modules/sessions/{session_id}/steps/combine",
        headers=learner["headers"],
        json={"response": "skip ahead"},
    )
    assert locked.status_code == 409
    solution = client.get(f"/api/method-modules/sessions/{session_id}/solution", headers=learner["headers"])
    assert solution.status_code == 403
