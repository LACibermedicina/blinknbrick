"""Catálogo: repertório inicial, grupos, importação do Rebrickable (simulada), LDraw achatado, repertório e montagens."""
import asyncio, gzip, os, struct, sys, uuid

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("asyncpg")
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import catalog  # noqa: E402

# ---- testes sem banco: LDraw ----
FILES = {
    "9999.dat": "0 Peça de teste\n0 BFC CERTIFY CCW\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 s\\9999s01.dat\n1 4 0 -4 0 2 0 0 0 1 0 0 0 2 box.dat\n",
    "s/9999s01.dat": "0 sub\n4 16 -10 0 -10 10 0 -10 10 0 10 -10 0 10\n3 15 0 0 0 1 0 0 0 0 1\n",
    "box.dat": "0 caixa\n4 16 -1 0 -1 1 0 -1 1 0 1 -1 0 1\n",
}


async def fake(name):
    return FILES.get(name)


def run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


def test_ldraw_flattens_subfiles_transforms_and_colors():
    tris, cols = run(catalog.ldraw_mesh("9999", fetcher=fake))
    assert len(tris) == 2 + 1 + 2 and cols == [16, 16, 15, 4, 4]
    # box.dat escalado ×2 em X e Z e deslocado 4 LDU para cima (Y negativo)
    xs = sorted({round(v[0], 3) for t in tris[3:] for v in t})
    assert xs == [-2.0, 2.0] and {v[1] for t in tris[3:] for v in t} == {-4.0}


def test_ldraw_missing_part_is_404():
    with pytest.raises(Exception) as e:
        run(catalog.ldraw_mesh("nada", fetcher=fake))
    assert "404" in str(getattr(e.value, "status_code", "")) or "LDraw" in str(e.value.detail)


def test_pack_mesh_converts_to_mm_z_up():
    b = catalog.pack_mesh([((10, -24, 5), (0, 0, 0), (1, 1, 1))], [16])
    n = struct.unpack_from("<I", b)[0]
    x, y, z = struct.unpack_from("<3f", b, 4)
    assert n == 1 and (round(x, 3), round(y, 3), round(z, 3)) == (4.0, 2.0, 9.6)
    assert struct.unpack_from("<H", b, 4 + 36)[0] == 16


def test_families():
    names = {n: catalog.FAMILIES[catalog.family_of(n)][0] for n in ("Bricks", "Bricks Sloped", "Plates Special", "Tiles Round and Curved", "Technic Beams", "Minifig Heads", "Wheels and Tyres", "Windows and Doors", "Baseplates", "Stickers")}
    assert names == {"Bricks": "Tijolos", "Bricks Sloped": "Telhados e rampas", "Plates Special": "Placas", "Tiles Round and Curved": "Azulejos",
                     "Technic Beams": "Technic", "Minifig Heads": "Minifiguras", "Wheels and Tyres": "Rodas e veículos",
                     "Windows and Doors": "Portas e janelas", "Baseplates": "Placas", "Stickers": "Outras"}


def test_refs_links():
    r = catalog.refs("3001", {"BrickLink": ["3001"], "BrickOwl": ["771344"], "LDraw": ["3001"]})
    assert r["bricklink"].endswith("P=3001") and "771344" in r["brickowl"] and r["ldraw"].endswith("/official/parts/3001.dat")


# ---- integração (Postgres) ----
needs_db = pytest.mark.skipif(not os.getenv("DATABASE_URL"), reason="precisa de Postgres")


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient
    import main
    with TestClient(main.app) as c:
        yield c


def user(client):
    r = client.post("/api/auth/register", json={"email": f"t{uuid.uuid4().hex[:12]}@exemplo.com", "password": "senha-bem-longa", "consent": True})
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
def test_ldraw_endpoint_caches_mesh(client, monkeypatch):
    h = user(client)
    calls = []

    async def fetcher_mesh(part, fetcher=None, max_tris=0):
        calls.append(part)
        return [((0, 0, 0), (10, 0, 0), (0, 0, 10))], [16]
    monkeypatch.setattr(catalog, "ldraw_mesh", fetcher_mesh)
    for _ in range(2):
        r = client.get("/api/ldraw/3005.bin", headers=h)
        assert r.status_code == 200 and struct.unpack_from("<I", r.content)[0] == 1
    assert calls == ["3005"]
    assert client.get("/api/ldraw/..%2Fetc.bin", headers=h).status_code in (400, 404)
