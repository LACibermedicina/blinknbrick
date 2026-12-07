"""Testes de integração da API: precisam de Postgres (DATABASE_URL). No CI, o GitHub Actions sobe um."""
import os, sys, uuid

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("asyncpg")
if not os.getenv("DATABASE_URL"):
    pytest.skip("DATABASE_URL não definido (precisa de Postgres)", allow_module_level=True)

APP, CERT = "970ca35de60c44645bbae8a215061b33", "5cfd2fd1755d40ecb72977518be15d3b"
os.environ.setdefault("JWT_SECRET", "segredo-de-teste-" + "x" * 32)
os.environ["AGORA_APP_ID"], os.environ["AGORA_APP_CERTIFICATE"] = APP, CERT
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi.testclient import TestClient  # noqa: E402
import agora, main  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


def new_user(client) -> dict:
    email = f"t{uuid.uuid4().hex[:12]}@exemplo.com"
    r = client.post("/api/auth/register", json={"email": email, "password": "senha-bem-longa", "consent": True})
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def test_health(client):
    assert client.get("/api/health").json()["ok"] is True


def test_register_requires_consent_and_long_password(client):
    e = f"t{uuid.uuid4().hex[:12]}@exemplo.com"
    assert client.post("/api/auth/register", json={"email": e, "password": "senha-bem-longa"}).status_code == 400
    assert client.post("/api/auth/register", json={"email": e, "password": "curta", "consent": True}).status_code == 400


def test_cloud_data_roundtrip_is_private(client):
    a, b = new_user(client), new_user(client)
    body = {"v": 1, "items": [{"id": "x1", "upd": 5, "name": "Casinha", "bricks": []}], "del": {"x0": 4}}
    assert client.get("/api/data/projects", headers=a).json() is None
    assert client.put("/api/data/projects", headers=a, json=body).status_code == 204
    assert client.get("/api/data/projects", headers=a).json() == body
    assert client.get("/api/data/projects", headers=b).json() is None
    assert client.get("/api/data/segredos", headers=a).status_code == 404
    assert client.get("/api/data/projects").status_code == 401
    exp = client.get("/api/me/export", headers=a).json()
    assert {"kind": "projects", "body": body} in [{"kind": d["kind"], "body": d["body"]} for d in exp["data"]]


def test_video_token(client):
    h = new_user(client)
    r = client.get("/api/video/token", params={"room": "geral"}, headers=h)
    assert r.status_code == 200, r.text
    v = r.json()
    assert v["app_id"] == APP and v["channel"] == "bnb-geral"
    svc = agora.decode(v["token"])["services"][0]
    assert svc["channel"] == "bnb-geral" and svc["uid"] == str(v["uid"])
    assert client.get("/api/video/token", params={"room": "sala com espaço"}, headers=h).status_code == 400
    assert client.get("/api/video/token", params={"room": "geral"}).status_code == 401


def test_video_token_modes(client, monkeypatch):
    h = new_user(client)
    monkeypatch.setattr(main, "AGORA_CERT", "")
    assert client.get("/api/video/token", params={"room": "geral"}, headers=h).json()["token"] is None
    monkeypatch.setattr(main, "AGORA_APP_ID", "")
    assert client.get("/api/video/token", params={"room": "geral"}, headers=h).status_code == 503
