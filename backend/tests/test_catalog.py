"""Catálogo: repertório inicial, grupos, importação do Rebrickable (simulada), LDraw achatado, repertório e montagens."""
import asyncio, gzip, os, struct, sys, uuid

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("asyncpg")
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import catalog  # noqa: E402

# ---- testes sem banco ----
@pytest.mark.parametrize("name,cat,want", [
    ("Brick 2 x 4", "Bricks", (2, 4, 3, "studs", True)), ("Brick 1 x 2 x 3", "Bricks", (1, 2, 9, "studs", True)),
    ("Plate 2 x 2", "Plates", (2, 2, 1, "studs", True)), ("Tile 1 x 4", "Tiles", (1, 4, 1, "smooth", True)),
    ("Slope 45° 2 x 3", "Bricks Sloped", (2, 3, 3, "slope45", True)), ("Plate 1 x 2 with Clip", "Plates Special", (1, 2, 3, "reference", False)),
    ("Technic Beam 1 x 5", "Technic Beams", (1, 5, 3, "reference", False))])
def test_neutral_model_has_no_part_id(name, cat, want):
    m = catalog.neutral(name, cat)
    assert (m["gridX"], m["gridY"], m["heightUnits"], m["interfaceType"], m["export3d"]) == want
    assert set(m) == {"gridX", "gridY", "heightUnits", "interfaceType", "export3d", "protected", "reason"}


@pytest.mark.parametrize("name,cat", [("Minifig Head", "Minifig Heads"), ("Minifig Helmet", "Minifig Headwear"), ("Horse", "Animals / Creatures"),
                                      ("Brick 1 x 2 with Print", "Bricks"), ("Tile 2 x 2 with Pattern", "Tiles Printed"), ("Sticker Sheet", "Stickers")])
def test_protected_categories_are_reference_only(name, cat):
    m = catalog.neutral(name, cat)
    assert m["protected"] and not m["export3d"] and "Exportação 3D indisponível" in m["reason"]


def test_no_geometry_sources_left():
    src = open(catalog.__file__).read().lower()
    assert "library.ldraw.org" not in src and ".dat" not in src.replace("data", "")


def test_families():
    names = {n: catalog.FAMILIES[catalog.family_of(n)][0] for n in ("Bricks", "Bricks Sloped", "Plates Special", "Tiles Round and Curved", "Technic Beams", "Minifig Heads", "Wheels and Tyres", "Windows and Doors", "Baseplates", "Stickers")}
    assert names == {"Bricks": "Tijolos", "Bricks Sloped": "Telhados e rampas", "Plates Special": "Placas", "Tiles Round and Curved": "Azulejos",
                     "Technic Beams": "Technic", "Minifig Heads": "Figuras (referência)", "Wheels and Tyres": "Rodas e veículos",
                     "Windows and Doors": "Portas e janelas", "Baseplates": "Placas", "Stickers": "Outras"}


def test_refs_are_links_only():
    r = catalog.refs("3001", {"BrickLink": ["3001"], "BrickOwl": ["771344"]})
    assert set(r) == {"rebrickable", "bricklink", "brickowl"} and r["bricklink"].endswith("P=3001") and "771344" in r["brickowl"]


# ---- integração (Postgres) ----
needs_db = pytest.mark.skipif(not os.getenv("DATABASE_URL"), reason="precisa de Postgres")


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient
    import main
    with TestClient(main.app) as c:
        yield c


def user(client):
    r = client.post("/api/auth/register", json={"email": f"t{uuid.uuid4().hex[:12]}@exemplo.com", "password": "senha-bem-longa", "consent": True, "terms": True})
    return {"Authorization": "Bearer " + r.json()["token"]}


@needs_db
def test_seed_groups_and_search(client):
    h = user(client)
    fams = {f["name"]: f for f in client.get("/api/catalog/groups", headers=h).json()}
    assert {"Tijolos", "Placas", "Azulejos", "Telhados e rampas"} <= set(fams)
    fam = next(i for i, f in enumerate(catalog.FAMILIES) if f[0] == "Tijolos")
    bricks = client.get("/api/catalog/parts", params={"family": fam}, headers=h).json()
    assert any(p["part_num"] == "3001" for p in bricks)
    hit = client.get("/api/catalog/parts", params={"q": "3001"}, headers=h).json()
    assert hit[0]["part_num"] == "3001" and hit[0]["img"].startswith("https://cdn.rebrickable.com/")
    d = client.get("/api/catalog/parts/3001", headers=h).json()
    assert d["refs"]["bricklink"].endswith("P=3001")
    assert any(c["name"] == "Red" for c in client.get("/api/catalog/colors", headers=h).json())


@needs_db
def test_import_upserts_from_csv(client):
    data = {"part_categories.csv.gz": [{"id": "11", "name": "Bricks"}, {"id": "99", "name": "Minifig Heads"}],
            "parts.csv.gz": [{"part_num": "3626c", "name": "Minifig Head", "part_cat_id": "99", "part_material": "Plastic"}],
            "colors.csv.gz": [{"id": "-1", "name": "[Unknown]", "rgb": "0033B2", "is_trans": "f"}, {"id": "85", "name": "Dark Bluish Gray?", "rgb": "6C6E68", "is_trans": "False"}]}

    async def fetch(n):
        return data[n]
    r = client.portal.call(catalog.import_catalog, fetch)
    assert r["parts"] == 1 and r["colors"] == 1
    h = user(client)
    assert client.get("/api/catalog/parts", params={"q": "minifig head"}, headers=h).json()[0]["cat"] == "Minifig Heads"


@needs_db
def test_inventory_and_builds(client):
    h = user(client)
    assert client.post("/api/inventory", headers=h, json={"part_num": "3001", "color_id": 4, "qty": 3}).json()["qty"] == 3
    assert client.post("/api/inventory", headers=h, json={"part_num": "3001", "color_id": 4, "qty": 2}).json()["qty"] == 5
    assert client.post("/api/inventory", headers=h, json={"part_num": "naoexiste"}).status_code == 404
    mine = client.get("/api/catalog/parts", params={"mine": True}, headers=h).json()
    assert [p["part_num"] for p in mine] == ["3001"] and mine[0]["have"] == 5
    assert client.post("/api/inventory", headers=h, json={"part_num": "3001", "color_id": 4, "qty": -5}).json()["qty"] == 0
    assert client.get("/api/inventory", headers=h).json() == []
    data = {"v": 1, "items": [{"p": "3001", "c": 4, "x": 0, "y": 0, "z": 0, "r": 0}]}
    bid = client.post("/api/builds", headers=h, json={"name": "Casinha", "data": data}).json()["id"]
    assert client.get(f"/api/builds/{bid}", headers=h).json()["data"] == data
    assert client.get(f"/api/builds/{bid}", headers=user(client)).status_code == 404
    assert client.put(f"/api/builds/{bid}", headers=h, json={"name": "Casa", "data": {"items": "x"}}).status_code == 400
    assert client.get("/api/builds", headers=h).json()[0]["n"] == 1


@needs_db
def test_model_endpoint_and_protected_lock(client):
    h = user(client)
    assert client.get("/api/catalog/parts/3001/model", headers=h).json() == {"gridX": 2, "gridY": 4, "heightUnits": 3, "interfaceType": "studs"}
    assert client.get("/api/catalog/parts/3794b/model", headers=h).status_code == 422          # forma sem equivalente paramétrico
    data = {"part_categories.csv.gz": [{"id": "65", "name": "Minifig Heads"}],
            "parts.csv.gz": [{"part_num": "3626cpr0001", "name": "Minifig Head with Smile Print", "part_cat_id": "65"}], "colors.csv.gz": []}

    async def fetch(n):
        return data[n]
    client.portal.call(catalog.import_catalog, fetch)
    r = client.get("/api/catalog/parts/3626cpr0001/model", headers=h)
    assert r.status_code == 403 and "Exportação 3D indisponível" in r.json()["detail"]
    # o servidor também recusa salvar no Estúdio um bloco gerado a partir de item protegido
    assert client.post("/api/parts", headers=h, json={"name": "x", "kind": "block", "params": {"gx": 1, "gy": 1, "ref": "3626cpr0001"}}).status_code == 403
    ok = client.post("/api/parts", headers=h, json={"name": "Bloco 2x4", "kind": "block", "params": {"gx": 2, "gy": 4, "hu": 3, "ref": "3001"}})
    assert ok.status_code == 201
    assert "ref" not in client.get(f"/api/parts/{ok.json()['id']}", headers=h).json()["params"]
    ms = client.get("/api/catalog/models", params=[("p", "3001"), ("p", "3626cpr0001")], headers=h).json()
    assert ms["3001"]["export3d"] and ms["3626cpr0001"]["protected"]
    assert client.get("/api/ldraw/3001.bin", headers=h).status_code == 404                     # rota de geometria removida
