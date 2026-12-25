def test_legacy_v2_routes_are_gone_with_replacements(client):
    routes = [
        ("/api/v2/llm/generate", {"prompt": "hi", "system_role": "tutor"}),
        ("/api/v2/vision/analyze", {"image_base64": "abc"}),
        ("/api/v2/ingestion/process", {"filename": "a.txt", "content": "hi"}),
        ("/api/v2/modules/session/solution", {}),
        ("/api/v2/diagnosis/analyze", {"concept": "chain"}),
    ]
    for path, payload in routes:
        response = client.post(path, json=payload)
        assert response.status_code == 410, (path, response.status_code, response.text)
        detail = response.json()["detail"]
        assert "replacement" in str(detail).lower() or "/api/" in str(detail)
        assert "SIMULATED" not in response.text
