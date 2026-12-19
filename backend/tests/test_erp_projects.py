from app import erp


def test_nested_camelcase_project_response():
    result, count, recognized = erp._parse_projects({
        "code": 200, "data": {"projects": [
            {"projectCode": "P-01", "projectName": "테스트"},
            {"prj_no": "P-02", "prj_nm": "테스트2"},
        ]}})
    assert result == [{"code": "P-01", "name": "테스트"}, {"code": "P-02", "name": "테스트2"}]
    assert count == 2 and recognized


def test_flat_project_response_and_limit():
    result, count, recognized = erp._parse_projects(
        {"results": [{"code": "A", "name": "가"}, {"code": "B", "name": "나"}]}, limit=1)
    assert result == [{"code": "A", "name": "가"}]
    assert count == 2 and recognized


def test_empty_and_unrecognized(monkeypatch):
    monkeypatch.setattr(erp, "get", lambda *a, **kw: {"data": {"items": []}})
    assert erp.search_projects_details("테스트")[1]["state"] == "empty"
    monkeypatch.setattr(erp, "get", lambda *a, **kw: {"code": "OK", "message": "success"})
    assert erp.search_projects_details("테스트")[1]["state"] == "unrecognized"
    monkeypatch.setattr(erp, "get", lambda *a, **kw: {"items": [{"unknown": "x"}]})
    assert erp.search_projects_details("테스트")[1] == {"state": "unrecognized", "raw_count": 1, "parsed_count": 0}


def test_query_contract(monkeypatch):
    def fake(path, params, ttl):
        assert path == "/projects/search"
        assert len(params["q"]) == 50 and params["limit"] == 10
        return []
    monkeypatch.setattr(erp, "get", fake)
    assert erp.search_projects_details("x" * 60, 99)[1]["state"] == "empty"
    assert erp.search_projects_details("x")[1]["state"] == "idle"
