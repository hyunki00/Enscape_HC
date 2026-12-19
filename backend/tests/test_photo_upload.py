"""Regression tests: invalid uploads must not cause HTTP 500 or create trips."""
import io

from PIL import Image
from fastapi.testclient import TestClient
from app.main import app

from app import ai, config


def test_invalid_agent_image(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "agent")
    result = ai.read_odometer(b"<html>not an image</html>")
    assert result["status"] == "failed"
    assert result["odo_km"] is None


def test_invalid_photo_upload():
    response = TestClient(app).post("/api/ai/odometer",
                      files={"photo": ("invalid.jpg", b"not an image", "image/jpeg")})
    assert response.status_code == 422


def test_valid_photo_conversion():
    buf = io.BytesIO()
    Image.new("RGB", (20, 20)).save(buf, "PNG")
    converted, mime = ai.shrink_image(buf.getvalue())
    assert mime == "image/jpeg"
    with Image.open(io.BytesIO(converted)) as im:
        assert im.format == "JPEG"
