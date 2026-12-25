from app.modules_dev1.scheduler.fsrs import calculate_retention, update_memory_state


def test_retention_decays_over_time():
    early = calculate_retention(5.0, 1.0)
    later = calculate_retention(5.0, 14.0)
    assert 0 < later < early <= 1


def test_fsrs_lapse_shortens_interval():
    stability, difficulty, interval = update_memory_state(8.0, 5.0, 0.9, 1)
    assert interval == 1
    assert stability < 8.0
    assert 1.0 <= difficulty <= 10.0


def test_unaided_quiz_creates_review_and_mastery(client, learner):
    sample = client.get(f"/api/quizzes/sample?course_id={learner['course_id']}", headers=learner["headers"])
    grade = client.post(
        "/api/quizzes/grade",
        headers=learner["headers"],
        json={
            "attempt_id": f"fsrs-{learner['suffix']}",
            "question_id": sample.json()["id"],
            "answer": "2",
            "work": "",
            "course_id": learner["course_id"],
            "assistance_condition": "unaided",
        },
    )
    assert grade.status_code == 200
    reviews = client.get(f"/api/scheduler/reviews?course_id={learner['course_id']}", headers=learner["headers"])
    assert reviews.status_code == 200
    assert any(item["concept"] == "Multivariable chain rule" for item in reviews.json())
    overview = client.get("/api/v1/progress/overview", headers=learner["headers"]).json()
    assert overview["cognitive_mastery"] > 0
