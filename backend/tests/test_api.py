"""Testes de integração da API: precisam de Postgres (DATABASE_URL). No CI, o GitHub Actions sobe um."""
import json, os, sys, uuid

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("asyncpg")
if not os.getenv("DATABASE_URL"):
    pytest.skip("DATABASE_URL não definido (precisa de Postgres)", allow_module_level=True)

APP = os.environ["AGORA_APP_ID"]  # ambiente em conftest.py
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi.testclient import TestClient  # noqa: E402
import agora, main  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


def new_user(client) -> dict:
    email = f"t{uuid.uuid4().hex[:12]}@exemplo.com"
    r = client.post("/api/auth/register", json={"email": email, "password": "senha-bem-longa", "consent": True, "terms": True})
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def test_health(client):
    assert client.get("/api/health").json()["ok"] is True


def test_register_requires_consent_and_long_password(client):
    e = f"t{uuid.uuid4().hex[:12]}@exemplo.com"
    assert client.post("/api/auth/register", json={"email": e, "password": "senha-bem-longa"}).status_code == 400
    assert client.post("/api/auth/register", json={"email": e, "password": "curta", "consent": True, "terms": True}).status_code == 400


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


def test_terms_required_versioned_and_exported(client):
    e = f"t{uuid.uuid4().hex[:12]}@exemplo.com"
    r = client.post("/api/auth/register", json={"email": e, "password": "senha-bem-longa", "consent": True})
    assert r.status_code == 400 and "Termos" in r.json()["detail"]
    lg = client.get("/api/legal").json()
    assert lg["version"] == main.VERSION and lg["terms_version"] == main.TERMS_VERSION and lg["contact"]
    h = new_user(client)
    me = client.get("/api/me", headers=h).json()
    assert me["terms_version"] == main.TERMS_VERSION and me["terms_at"]
    assert client.post("/api/me/terms", json={"version": "1999-01-01"}, headers=h).status_code == 409
    assert client.post("/api/me/terms", json={"version": main.TERMS_VERSION}, headers=h).status_code == 200
    assert client.post("/api/me/terms", json={"version": main.TERMS_VERSION}).status_code == 401
    assert client.get("/api/me/export", headers=h).json()["user"]["terms_version"] == main.TERMS_VERSION


def test_frontend_terms_and_changelog_match_backend():
    import pathlib
    root = pathlib.Path(__file__).resolve().parents[2]
    legal = (root / "frontend/assets/legal.js").read_text(encoding="utf-8")
    assert f"TERMS_V:'{main.TERMS_VERSION}'" in legal
    log = json.loads((root / "frontend/assets/changelog.json").read_text(encoding="utf-8"))
    assert log[0]["version"] == (root / "VERSION").read_text().strip()
    assert all(x["version"] and x["date"] and x["items"] for x in log)


def test_errors_hide_details_and_reach_admin(client):
    import errlog
    from fastapi import HTTPException

    # rota de teste que vaza uma chave e outra que quebra
    @main.app.get("/api/_teste/503")
    async def _boom503():
        raise HTTPException(503, "Stripe não configurado (sk_live_ABCDEF1234567890XYZ) whsec_abcdefgh12345678")

    @main.app.get("/api/_teste/crash")
    async def _crash():
        raise RuntimeError("falha interna com senha=supersecreta123")

    r = client.get("/api/_teste/503")
    assert r.status_code == 503
    body = r.json()
    assert body["code"].startswith("E-") and body["code"] in body["detail"]
    assert "sk_live" not in r.text and "Stripe" not in r.text and "whsec" not in r.text
    tr = client._transport  # mesmo cliente (mesmo pool), sem relançar a exceção no teste
    tr.raise_server_exceptions = False
    try:
        r2 = client.get("/api/_teste/crash")
    finally:
        tr.raise_server_exceptions = True
    assert r2.status_code == 500 and "RuntimeError" not in r2.text and r2.json()["code"].startswith("E-")
    # 4xx continuam com a mensagem para o usuário
    assert client.get("/api/me").status_code == 401
    # navegador relata e recebe código
    fr = client.post("/api/errors", json={"message": "TypeError: x is undefined", "stack": "at a.js:1 Bearer eyJabcdefghijk.abcdefghijk.abcdefghijk", "where": "/"})
    assert fr.status_code == 200 and fr.json()["code"].startswith("E-")
    # rota interna exige a chave
    assert client.post("/api/internal/errors", json={"message": "x"}).status_code == 403
    ir = client.post("/api/internal/errors", json={"message": "IA caiu", "source": "ai"},
                     headers={"X-Internal-Key": errlog.internal_key(main.JWT_SECRET)})
    assert ir.status_code == 200
    # usuário comum não vê o painel
    h = new_user(client)
    assert client.get("/api/admin/errors", headers=h).status_code == 403
    # administrador vê, sem segredos, e resolve
    ra = client.post("/api/auth/register", json={"email": os.environ["ADMIN_EMAIL"], "password": "senha-bem-longa", "consent": True, "terms": True})
    if ra.status_code == 409:
        ra = client.post("/api/auth/login", json={"email": os.environ["ADMIN_EMAIL"], "password": "senha-bem-longa"})
    ha = {"Authorization": "Bearer " + ra.json()["token"]}
    eid = int(body["code"][2:])
    it = client.get(f"/api/admin/errors/{eid}", headers=ha).json()
    assert "Stripe não configurado" in it["message"] and "sk_live_***" in it["message"] and "ABCDEF1234567890XYZ" not in it["message"]
    assert "whsec_***" in it["message"]
    crash = client.get(f"/api/admin/errors/{int(r2.json()['code'][2:])}", headers=ha).json()
    assert "supersecreta123" not in crash["message"] + crash["detail"] and "Traceback" in crash["detail"]
    fe = client.get("/api/admin/errors?q=" + fr.json()["code"], headers=ha).json()
    assert fe and "<jwt>" in client.get(f"/api/admin/errors/{fe[0]['id']}", headers=ha).json()["detail"]
    # repetição em pouco tempo soma no mesmo registro
    again = client.get("/api/_teste/503").json()["code"]
    assert again == body["code"]
    assert client.get("/api/admin/errors/summary", headers=ha).json()["open"] >= 1
    assert client.post(f"/api/admin/errors/{eid}/resolve", json={"resolved": True}, headers=ha).status_code == 200
    assert client.get("/api/_teste/503").json()["code"] != body["code"]  # resolvido: novo registro


def test_scrub_removes_secrets():
    import errlog
    s = errlog.scrub("key sk_test_1234567890abcdef, mp APP_USR-1234567890123456789012-abc, postgresql://blink:pw@db/x, api_key=abc123456")
    assert "1234567890abcdef" not in s and "APP_USR-***" in s and "blink:pw" not in s and "abc123456" not in s


def test_clean_project_keeps_custom_parts():
    p = main.clean_project({"name": "Com personagem", "bricks": [
        {"w": 2, "l": 4, "t": "b", "x": 0, "y": 0, "z": 0, "c": 1},
        {"w": 3, "l": 2, "t": "c", "cp": 42, "hp": 13, "cn": "Eu em bloquinho", "x": 0, "y": 3, "z": 0, "c": 2, "extra": "x"},
        {"w": 2, "l": 2, "t": "c", "cp": 0, "x": 0, "y": 0, "z": 0}]})
    b0, b1, b2 = p["bricks"]
    assert b0["t"] == "b" and "cp" not in b0
    assert (b1["t"], b1["cp"], b1["hp"], b1["cn"]) == ("c", 42, 13, "Eu em bloquinho") and "extra" not in b1
    assert b2["t"] == "b"  # sem id de peça válido vira tijolo comum
