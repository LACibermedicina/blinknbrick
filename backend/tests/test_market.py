"""Rede 3D: cadastro de impressor, mapa sem endereço exato, base de peças, pedido com reserva, entrega por QR, Stripe."""
import hashlib, hmac, json, os, sys, time, uuid

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("asyncpg")
if not os.getenv("DATABASE_URL"):
    pytest.skip("DATABASE_URL não definido (precisa de Postgres)", allow_module_level=True)
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi.testclient import TestClient  # noqa: E402
import main, market  # noqa: E402

PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


def user(client, email=None):
    email = email or f"t{uuid.uuid4().hex[:12]}@exemplo.com"
    r = client.post("/api/auth/register", json={"email": email, "password": "senha-bem-longa", "consent": True, "terms": True})
    if r.status_code == 409:
        r = client.post("/api/auth/login", json={"email": email, "password": "senha-bem-longa"})
    return {"Authorization": "Bearer " + r.json()["token"]}


def grant(client, email, amount):
    adm = user(client, os.environ["ADMIN_EMAIL"])
    r = client.post("/api/admin/credits", headers=adm, json={"email": email, "amount": amount})
    assert r.status_code == 201, r.text


def printer(client):
    h = user(client)
    r = client.put("/api/maker/me", headers=h, json={"is_printer": True, "is_maker": True, "address": "Rua Secreta, 123",
                                                    "city": "Campinas", "region": "SP", "lat": -22.90556, "lon": -47.06083,
                                                    "delivery": ["retirada", "correio"]})
    assert r.status_code == 200, r.text
    assert client.post("/api/maker/printers", headers=h, json={"model": "Bambu Lab A1", "materials": ["PLA", "PETG"],
                                                               "vol_x": 256, "vol_y": 256, "vol_z": 256}).status_code == 201
    uid = client.get("/api/video/token", params={"room": "x"}, headers=h).json()["uid"]
    return h, uid


def test_factory_parts_are_seeded_and_public(client):
    h = user(client)
    rows = client.get("/api/parts", headers=h).json()
    off = {r["kind"]: r for r in rows if r["official"]}
    assert {"slope_window", "hinge_plate"} <= set(off)
    assert off["hinge_plate"]["author"] == "Acervo blinknbrick" and not off["hinge_plate"]["mine"]
    assert client.delete(f"/api/parts/{off['hinge_plate']['id']}", headers=h).status_code == 204  # não é dono: nada acontece
    assert client.get(f"/api/parts/{off['hinge_plate']['id']}", headers=h).status_code == 200


def test_printer_requires_location_and_map_hides_address(client):
    h = user(client)
    assert client.put("/api/maker/me", headers=h, json={"is_printer": True}).status_code == 400
    ph, puid = printer(client)
    me = client.get("/api/maker/me", headers=ph).json()
    assert me["address"] == "Rua Secreta, 123" and me["lat"] == -22.90556
    near = client.get("/api/printers/near", params={"lat": -22.91, "lon": -47.07}, headers=h).json()
    row = next(r for r in near if r["user_id"] == puid)
    assert "address" not in json.dumps(row) and "Secreta" not in json.dumps(row)
    assert (row["lat"], row["lon"]) != (-22.90556, -47.06083)
    assert abs(row["lat"] + 22.90556) < .01 and row["km"] >= 1 and row["printers"][0]["model"] == "Bambu Lab A1"


def test_parts_visibility_rules(client):
    h = user(client)
    base = {"name": "Placa", "kind": "plate", "params": {"w": 40, "d": 20, "h": 3}, "preview": PNG}
    # qualquer usuário escolhe compartilhar na hora de salvar; privada só o dono vê
    shared = client.post("/api/parts", headers=h, json=base | {"name": "Placa compartilhada", "visibility": "public"}).json()["id"]
    pid = client.post("/api/parts", headers=h, json=base).json()["id"]
    other = user(client)
    assert client.get(f"/api/parts/{pid}", headers=other).status_code == 404
    assert client.get(f"/api/parts/{shared}", headers=other).status_code == 200
    ids = lambda hh, sc, q="": {r["id"] for r in client.get("/api/parts", headers=hh, params={"scope": sc, "q": q, "limit": 200}).json()}
    assert shared in ids(other, "community") and pid not in ids(other, "community") and pid not in ids(other, "all")
    assert {pid, shared} <= ids(h, "all") and {pid, shared} == ids(h, "mine")
    assert not any(r["official"] for r in client.get("/api/parts", headers=other, params={"scope": "community"}).json())
    assert shared in ids(other, "all", "compartilhada") and shared not in ids(other, "all", "inexistente-xyz")
    sm = client.get("/api/parts/summary", headers=h).json()
    assert (sm["total"], sm["shared"], sm["private"]) == (2, 1, 1) and sm["community"] >= 1
    assert client.get("/api/parts", headers=h, params={"scope": "tudo"}).status_code == 400
    assert client.post("/api/parts", headers=h, json=base | {"kind": "relief"}).status_code == 400  # foto sem imagem
    assert client.post("/api/parts", headers=h, json=base | {"kind": "virus"}).status_code == 400
    stl = __import__("base64").b64encode(b"\0" * 80 + (1).to_bytes(4, "little") + b"\0" * 50).decode()
    assert client.post("/api/parts", headers=h, json={"name": "s", "kind": "stl", "stl_b64": stl}).status_code == 201


def test_order_escrow_and_qr_delivery(client):
    ph, puid = printer(client)
    rh = user(client)
    remail = client.get("/api/me", headers=rh).json()["email"]
    pid = client.post("/api/parts", headers=rh, json={"name": "Bucha", "kind": "tube", "params": {"d": 10, "di": 5, "h": 8}}).json()["id"]
    oid = client.post("/api/orders", headers=rh, json={"printer_uid": puid, "part_id": pid, "qty": 2, "material": "PETG"}).json()["id"]
    # o impressor vê a peça (privada) do pedido
    assert client.get(f"/api/parts/{pid}", headers=ph).status_code == 200
    assert client.post(f"/api/orders/{oid}/accept", headers=rh).status_code == 409          # ainda sem orçamento
    assert client.post(f"/api/orders/{oid}/quote", headers=rh, json={"price": 5}).status_code == 403
    assert client.post(f"/api/orders/{oid}/quote", headers=ph, json={"price": 15, "eta_days": 3}).status_code == 204
    assert client.post(f"/api/orders/{oid}/accept", headers=rh).status_code == 402          # sem saldo
    grant(client, remail, 20)
    code = client.post(f"/api/orders/{oid}/accept", headers=rh).json()["code"]
    w = client.get("/api/wallet", headers=rh).json()
    assert w["balance"] == 5 and w["held"] == 15
    assert client.get(f"/api/orders/{oid}", headers=ph).json()["code"] is None             # impressor não vê o código
    assert client.get(f"/api/orders/{oid}", headers=rh).json()["code"] == code
    assert client.post(f"/api/orders/{oid}/status", headers=ph, json={"status": "ready"}).status_code == 204
    assert client.post(f"/api/orders/{oid}/deliver", headers=ph, json={"code": "ERRADO12"}).status_code == 400
    assert client.post(f"/api/orders/{oid}/deliver", headers=rh, json={"code": code}).status_code == 403
    r = client.post(f"/api/orders/{oid}/deliver", headers=ph, json={"code": code.lower()[:4] + "-" + code[4:]})
    assert r.status_code == 200 and r.json()["credited"] == 15
    assert client.get("/api/wallet", headers=ph).json()["balance"] == 15
    assert client.get(f"/api/orders/{oid}", headers=rh).json()["status"] == "delivered"
    assert client.post(f"/api/orders/{oid}/deliver", headers=ph, json={"code": code}).json()["already"] is True
    assert client.get("/api/wallet", headers=ph).json()["balance"] == 15                    # não credita duas vezes


def test_cancel_refunds_and_messages(client):
    ph, puid = printer(client)
    rh = user(client)
    grant(client, client.get("/api/me", headers=rh).json()["email"], 30)
    part = next(r for r in client.get("/api/parts", headers=rh).json() if r["kind"] == "hinge_plate")
    oid = client.post("/api/orders", headers=rh, json={"printer_uid": puid, "part_id": part["id"]}).json()["id"]
    assert client.post(f"/api/orders/{oid}/messages", headers=rh, json={"body": "Posso retirar sábado?"}).status_code == 201
    assert [m["body"] for m in client.get(f"/api/orders/{oid}/messages", headers=ph).json()] == ["Posso retirar sábado?"]
    assert client.get(f"/api/orders/{oid}/messages", headers=user(client)).status_code == 404
    client.post(f"/api/orders/{oid}/quote", headers=ph, json={"price": 12})
    client.post(f"/api/orders/{oid}/accept", headers=rh)
    assert client.get("/api/wallet", headers=rh).json()["balance"] == 18
    assert client.delete("/api/me", headers=rh).status_code == 409                          # pedido em andamento
    client.post(f"/api/orders/{oid}/status", headers=ph, json={"status": "printing"})
    assert client.post(f"/api/orders/{oid}/cancel", headers=rh).status_code == 409          # já imprimindo
    assert client.post(f"/api/orders/{oid}/cancel", headers=ph).status_code == 204
    assert client.get("/api/wallet", headers=rh).json()["balance"] == 30


def test_stripe_webhook_credits_once(client):
    rh = user(client)
    uid = client.get("/api/video/token", params={"room": "x"}, headers=rh).json()["uid"]
    ev = {"type": "checkout.session.completed", "data": {"object": {"id": "cs_test_" + uuid.uuid4().hex, "payment_status": "paid",
                                                                   "metadata": {"app": "blinknbrick", "user_id": str(uid), "credits": "50"}}}}
    body = json.dumps(ev).encode()
    t = int(time.time())
    sig = hmac.new(b"whsec_teste", f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    hdr = {"stripe-signature": f"t={t},v1={sig}", "content-type": "application/json"}
    assert client.post("/api/stripe/webhook", content=body, headers={**hdr, "stripe-signature": f"t={t},v1=00"}).status_code == 400
    for _ in range(2):
        assert client.post("/api/stripe/webhook", content=body, headers=hdr).status_code == 200
    assert client.get("/api/wallet", headers=rh).json()["balance"] == 50


def test_stripe_signature_tolerance():
    body, t = b'{"a":1}', 1_700_000_000
    sig = hmac.new(b"k", f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    assert market.stripe_sig_ok(body, f"t={t},v1={sig}", "k", now=t + 10)
    assert not market.stripe_sig_ok(body, f"t={t},v1={sig}", "k", now=t + 1000)
    assert not market.stripe_sig_ok(body, f"t={t},v1={sig}", "outra", now=t)


def _signed(ev):
    body, t = json.dumps(ev).encode(), int(time.time())
    sig = hmac.new(b"whsec_teste", f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    return body, {"stripe-signature": f"t={t},v1={sig}", "content-type": "application/json"}


def test_stripe_ignores_payments_of_other_apps(client):
    """A conta Stripe é a mesma do APPET: pagamento sem metadata.app=blinknbrick não credita nada aqui."""
    rh = user(client)
    uid = client.get("/api/video/token", params={"room": "x"}, headers=rh).json()["uid"]
    obj = {"id": "cs_test_" + uuid.uuid4().hex, "payment_status": "paid", "client_reference_id": "pedido-appet",
           "metadata": {"userId": str(uid), "user_id": str(uid), "credits": "100", "orderId": "pedido-appet"}}
    body, hdr = _signed({"type": "checkout.session.completed", "data": {"object": obj}})
    assert client.post("/api/stripe/webhook", content=body, headers=hdr).status_code == 200
    assert client.get("/api/wallet", headers=rh).json()["balance"] == 0


def test_checkout_needs_payment_config(client):
    assert client.post("/api/wallet/checkout", headers=user(client), json={"pack": "20"}).status_code == 503


def test_mercadopago_credit_checks_amount_and_account(client, monkeypatch):
    rh = user(client)
    uid = client.get("/api/video/token", params={"room": "x"}, headers=rh).json()["uid"]
    monkeypatch.setattr(market, "MP_TOKEN", "TEST-token")
    pays = {"1": {"id": 1, "status": "approved", "transaction_amount": 20.0, "external_reference": f"bnb:{uid}:20:ab12"},
            "2": {"id": 2, "status": "approved", "transaction_amount": 1.0, "external_reference": f"bnb:{uid}:20:cd34"},   # valor adulterado
            "3": {"id": 3, "status": "approved", "transaction_amount": 20.0, "external_reference": "pedido-appet"}}
    async def fake(pid):
        return pays[pid]
    monkeypatch.setattr(market, "mp_payment", fake)
    for pid in ("1", "1", "2", "3"):
        assert client.post("/api/wallet/webhook/mercadopago", params={"type": "payment", "data.id": pid}).status_code == 200
    assert client.get("/api/wallet", headers=rh).json()["balance"] == 20
    assert client.post("/api/wallet/confirm-mp", headers=user(client), json={"payment_id": "1"}).status_code == 403


def test_takedown_hides_public_part_but_owner_still_sees(client):
    adm = user(client, os.environ["ADMIN_EMAIL"])
    ph, _ = printer(client)  # maker: pode publicar
    pid = client.post("/api/parts", headers=ph, json={"name": "Logo de terceiro", "kind": "plate", "params": {"w": 30, "d": 30, "h": 2},
                                                      "visibility": "public"}).json()["id"]
    other = user(client)
    assert any(p["id"] == pid for p in client.get("/api/parts", headers=other).json())
    assert client.post("/api/admin/takedown", headers=other, json={"kind": "part", "id": pid}).status_code == 403
    assert client.post("/api/admin/takedown", headers=adm, json={"kind": "part", "id": pid, "reason": "Notificação DMCA #12"}).status_code == 200
    assert not any(p["id"] == pid for p in client.get("/api/parts", headers=other).json())
    assert client.get(f"/api/parts/{pid}", headers=other).status_code == 404
    mine = client.get(f"/api/parts/{pid}", headers=ph).json()
    assert mine["removed"] and mine["takedown_reason"] == "Notificação DMCA #12"
    client.post("/api/admin/takedown", headers=adm, json={"kind": "part", "id": pid, "restore": True})
    assert client.get(f"/api/parts/{pid}", headers=other).status_code == 200


def test_geo_down_vs_not_found_and_reverse(client, monkeypatch):
    import market
    h = user(client)

    async def down(q):
        raise market.GeoDown("nominatim: HTTP 429; photon: timeout")
    monkeypatch.setattr(market, "_lookup", down)
    market._geo_cache.clear()
    r = client.get("/api/geo", params={"q": "Lugar Qualquer"}, headers=h)
    assert r.status_code == 502 and r.json()["code"].startswith("E-") and "429" not in r.text

    calls = []

    async def notfound(q):
        calls.append(q)
        return None
    monkeypatch.setattr(market, "_lookup", notfound)
    market._geo_cache.clear()
    r = client.get("/api/geo", params={"q": "Rua Inexistente 1, Bairro, Cidade"}, headers=h)
    assert r.status_code == 404 and len(calls) == 3  # tenta o endereço e depois só as partes finais

    async def rev(lat, lon):
        return {"lat": lat, "lon": lon, "city": "Campinas", "region": "São Paulo", "label": "Campinas"}
    monkeypatch.setattr(market, "reverse", rev)
    assert client.get("/api/geo/reverse", params={"lat": -22.9, "lon": -47.06}, headers=h).json()["city"] == "Campinas"
    # ponto marcado no mapa sem cidade: a cidade vem do ponto
    r = client.put("/api/maker/me", headers=h, json={"is_printer": True, "lat": -22.9, "lon": -47.06})
    assert r.status_code == 200 and r.json()["city"] == "Campinas"


def test_checkout_falls_back_when_pmc_missing(client, monkeypatch):
    """Como no APPET: se o pmc_ não existe na conta Stripe, abre com os métodos padrão (e avisa o administrador)."""
    import market
    calls = []

    async def fake(method, path, data=None):
        calls.append(dict(data or {}))
        if "payment_method_configuration" in (data or {}):
            raise market.StripeError({"param": "payment_method_configuration", "message": "No such payment_method_configuration: 'pmc_x'"}, 400)
        return {"id": "cs_test_1", "client_secret": "cs_test_1_secret"}
    monkeypatch.setattr(market, "stripe", fake)
    monkeypatch.setattr(market, "PMC", "pmc_x")
    monkeypatch.setattr(market, "PROVIDER", "stripe")
    monkeypatch.setattr(market, "STRIPE_KEY", "sk_test_x")
    monkeypatch.setattr(market, "STRIPE_PK", "pk_test_x")
    h = user(client)
    pack = next(iter(market.PACKS))
    r = client.post("/api/wallet/checkout", headers=h, json={"pack": pack})
    assert r.status_code == 200 and r.json()["client_secret"] == "cs_test_1_secret"
    assert calls[0]["payment_method_configuration"] == "pmc_x" and "payment_method_configuration" not in calls[1]
    assert market.PMC == ""  # não tenta de novo
    assert calls[1]["metadata[app]"] == "blinknbrick" and calls[1]["ui_mode"] == "form"


def test_figure_part_keeps_only_colors_and_style(client):
    """Personagem a partir de foto: o servidor guarda só cores e estilo; foto nunca (nem escondida nos parâmetros)."""
    h = user(client)
    body = {"name": "Eu em bloquinho", "kind": "figure", "visibility": "private", "size_mm": [18, 16, 42], "grams": 3.3,
            "params": {"skin": "#C68642", "hair": "#2b1b10", "top": "#ff0000", "style": "comprido", "glasses": 1, "h": 500,
                       "foto": "data:image/jpeg;base64,AAAA", "face": [1, 2, 3], "bottom": "url(javascript:x)"}}
    pid = client.post("/api/parts", headers=h, json=body).json()["id"]
    p = client.get(f"/api/parts/{pid}", headers=h).json()
    assert p["kind"] == "figure" and p["img"] is None
    assert p["params"] == {"h": 120.0, "skin": "#c68642", "hair": "#2b1b10", "top": "#ff0000", "style": "comprido",
                           "glasses": True, "beard": False, "cap": False, "base": True}
    # com imagem é recusado (personagem não guarda foto)
    r = client.post("/api/parts", headers=h, json=body | {"img": "data:image/png;base64,iVBORw0KGgo="})
    assert r.status_code == 400


def test_articulated_part_routines(client):
    """Peça articulada: o servidor limpa modelo, pose e rotinas; só o dono grava rotinas na peça, e só em peça articulada."""
    h = user(client)
    body = {"name": "Meu robô", "kind": "articulated", "visibility": "private", "size_mm": [100, 30, 80], "grams": 20,
            "params": {"model": "robo", "h": 999, "pose": {"cotovelo": 500, "xx": 1}, "foto": "data:image/png;base64,AA",
                       "motions": [{"name": "Pegar<script>", "target": ["giro", "nada"], "loop": 1,
                                    "keys": [{"t": 2, "a": {"giro": 90}}, {"t": -1, "a": {"giro": 0, "garraA": 99}}, {"t": 1, "a": {"zz": 3}}]}]}}
    pid = client.post("/api/parts", headers=h, json=body).json()["id"]
    p = client.get(f"/api/parts/{pid}", headers=h).json()["params"]
    assert p["model"] == "robo" and p["h"] == 200 and p["pose"] == {"cotovelo": 135} and "foto" not in p
    m = p["motions"][0]
    assert m["name"] == "Pegarscript" and m["target"] == ["giro"] and m["loop"] is True and m["on"] is True
    assert m["keys"] == [{"t": 0, "a": {"giro": 0, "garraA": 45}}, {"t": 2, "a": {"giro": 90}}]
    # grava novas rotinas na própria peça
    new = {"model": "robo", "motions": [{"name": "Varredura", "target": "all", "keys": [{"t": 0, "a": {"giro": -90}}, {"t": 2, "a": {"giro": 90}}]}]}
    assert client.patch(f"/api/parts/{pid}", headers=h, json={"params": new, "size_mm": [90, 30, 70]}).status_code == 204
    p = client.get(f"/api/parts/{pid}", headers=h).json()
    assert [x["name"] for x in p["params"]["motions"]] == ["Varredura"] and p["params"]["motions"][0]["target"] == "all"
    # outro usuário não grava; peça não articulada não aceita params
    assert client.patch(f"/api/parts/{pid}", headers=user(client), json={"params": new}).status_code == 404
    other = client.post("/api/parts", headers=h, json={"name": "Bloco", "kind": "block", "params": {}}).json()["id"]
    assert client.patch(f"/api/parts/{other}", headers=h, json={"params": new}).status_code == 400


def test_articulated_examples_in_catalog(client):
    h = user(client)
    rows = client.get("/api/parts?scope=all&kind=articulated", headers=h).json()
    names = {r["name"] for r in rows}
    assert {"Braço robótico articulado (exemplo)", "Boneco articulado (exemplo)"} <= names
    rid = next(r["id"] for r in rows if r["name"].startswith("Braço"))
    assert client.get(f"/api/parts/{rid}", headers=h).json()["params"] == {"model": "robo"}


def test_shape_part_cleaned(client):
    """Peça desenhada: o servidor limpa a grade (só 0/1, até 16×16), a altura e o topo; desenho vazio é recusado."""
    h = user(client)
    r = client.post("/api/parts", headers=h, json={"name": "L", "kind": "shape", "visibility": "private",
                                                     "params": {"cells": ["1x0", "111", "1"], "hu": 99, "iface": "x", "extra": 1}})
    assert r.status_code == 201, r.text
    p = client.get(f"/api/parts/{r.json()['id']}", headers=h).json()["params"]
    assert p == {"cells": ["100", "111", "100"], "hu": 12, "iface": "studs", "clr": .12, "foot": .4}
    assert client.post("/api/parts", headers=h, json={"name": "vazia", "kind": "shape", "params": {"cells": ["000"]}}).status_code == 400
