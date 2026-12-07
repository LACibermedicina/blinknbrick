"""Catálogo de peças (repertório) para os painéis de Montagem e Importar por imagem.

Fontes (crédito exibido no app):
- Rebrickable (rebrickable.com): peças, categorias e cores, pelos arquivos CSV públicos (atualizados todo mês).
  Com REBRICKABLE_API_KEY, os detalhes de cada peça (imagem oficial e IDs no BrickLink, BrickOwl, LDraw e LEGO)
  são buscados sob demanda e guardados.
- LDraw (library.ldraw.org, CC BY 4.0): geometria 3D das peças. O servidor baixa o .dat e os subarquivos,
  achata em triângulos (mm, Z para cima) e guarda o resultado.
- Brickognize (brickognize.com): reconhecimento de peça por foto.
- BrickLink e BrickOwl: só links para as páginas das peças.
"""
import asyncio, csv, gzip, io, json, logging, math, os, re, struct, time

import asyncpg, httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

import main as core

router = APIRouter(prefix="/api")
log = logging.getLogger("catalog")
RB_KEY = os.getenv("REBRICKABLE_API_KEY", "").strip()
RB_CDN = "https://cdn.rebrickable.com/media/downloads/"
LDRAW = "https://library.ldraw.org/library/"
BRICKOGNIZE = os.getenv("BRICKOGNIZE_URL", "https://api.brickognize.com/predict/parts/")
UA = {"User-Agent": "blinknbrick/0.4 (+https://github.com/LACibermedicina/blinknbrick)"}
PART_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$")

SCHEMA = """
CREATE TABLE IF NOT EXISTS cat_categories(id INT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cat_parts(
  part_num TEXT PRIMARY KEY, name TEXT NOT NULL, cat_id INT, material TEXT NOT NULL DEFAULT '',
  img_url TEXT, ext JSONB, ext_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS cat_parts_cat ON cat_parts(cat_id, part_num);
CREATE TABLE IF NOT EXISTS cat_colors(id INT PRIMARY KEY, name TEXT NOT NULL, rgb TEXT NOT NULL, trans BOOL NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS ldraw_files(name TEXT PRIMARY KEY, body TEXT, fetched_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS ldraw_mesh(part TEXT PRIMARY KEY, data BYTEA NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS inventory(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, part_num TEXT NOT NULL, color_id INT NOT NULL DEFAULT 71,
  qty INT NOT NULL CHECK(qty >= 0), updated_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(user_id, part_num, color_id));
CREATE TABLE IF NOT EXISTS builds(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  data JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS builds_user ON builds(user_id, updated_at DESC);
"""

# grupos de peças: as ~70 categorias do Rebrickable reunidas em famílias (a primeira regra que casar vence)
FAMILIES = [("Placas", "🟫", r"^plates|baseplate|wedge plate"), ("Telhados e rampas", "🏠", r"slope|wedge"),
            ("Azulejos", "⬜", r"^tiles"), ("Tijolos", "🧱", r"^bricks|^brick"), ("Technic", "⚙️", r"technic|pneumatic|power functions|electronics"),
            ("Minifiguras", "🧑", r"minifig"), ("Rodas e veículos", "🛞", r"wheel|tyre|tire|vehicle|steering|train|mudguard"),
            ("Portas e janelas", "🚪", r"window|door|windscreen|glass"), ("Natureza", "🌳", r"plant|animal|rock"),
            ("Conectores e dobradiças", "🔗", r"hinge|clip|bar|joint|turntable|connector|bracket"),
            ("Redondas e cúpulas", "⚪", r"round|cone|dish|cylinder"), ("Outras", "🧩", r".")]

# repertório inicial: funciona antes (ou sem) a importação do Rebrickable; a importação sobrescreve pelo mesmo ID
SEED_CATS = [(11, "Bricks"), (14, "Plates"), (19, "Tiles"), (3, "Bricks Sloped"), (20, "Bricks Round and Cones"),
             (21, "Plates Round Curved and Dishes"), (5, "Bricks Special"), (9, "Plates Special"), (37, "Bricks Curved")]
SEED_PARTS = [("3005", "Brick 1 x 1", 11), ("3004", "Brick 1 x 2", 11), ("3622", "Brick 1 x 3", 11), ("3010", "Brick 1 x 4", 11),
              ("3009", "Brick 1 x 6", 11), ("3008", "Brick 1 x 8", 11), ("3003", "Brick 2 x 2", 11), ("3002", "Brick 2 x 3", 11),
              ("3001", "Brick 2 x 4", 11), ("2456", "Brick 2 x 6", 11), ("3007", "Brick 2 x 8", 11),
              ("3024", "Plate 1 x 1", 14), ("3023", "Plate 1 x 2", 14), ("3623", "Plate 1 x 3", 14), ("3710", "Plate 1 x 4", 14),
              ("3666", "Plate 1 x 6", 14), ("3460", "Plate 1 x 8", 14), ("3022", "Plate 2 x 2", 14), ("3021", "Plate 2 x 3", 14),
              ("3020", "Plate 2 x 4", 14), ("3795", "Plate 2 x 6", 14), ("3034", "Plate 2 x 8", 14), ("3031", "Plate 4 x 4", 14),
              ("3032", "Plate 4 x 6", 14), ("3035", "Plate 4 x 8", 14), ("3958", "Plate 6 x 6", 14),
              ("3070b", "Tile 1 x 1 with Groove", 19), ("3069b", "Tile 1 x 2 with Groove", 19), ("2431", "Tile 1 x 4", 19), ("3068b", "Tile 2 x 2 with Groove", 19),
              ("3040b", "Slope 45° 2 x 1", 3), ("3039", "Slope 45° 2 x 2", 3), ("3038", "Slope 45° 2 x 3", 3), ("3037", "Slope 45° 2 x 4", 3),
              ("3665", "Slope Inverted 45° 2 x 1", 3), ("3660", "Slope Inverted 45° 2 x 2", 3),
              ("3062b", "Brick Round 1 x 1 Open Stud", 20), ("3941", "Brick Round 2 x 2", 20), ("4073", "Plate Round 1 x 1", 21),
              ("2357", "Brick 2 x 2 Corner", 5), ("3659", "Brick Arch 1 x 4", 37), ("3794b", "Plate Special 1 x 2 with 1 Stud (Jumper)", 9)]
SEED_COLORS = [(0, "Black", "05131D", False), (1, "Blue", "0055BF", False), (2, "Green", "237841", False), (4, "Red", "C91A09", False),
               (14, "Yellow", "F2CD37", False), (15, "White", "FFFFFF", False), (19, "Tan", "E4CD9E", False), (25, "Orange", "FE8A18", False),
               (27, "Lime", "BBE90B", False), (28, "Dark Tan", "958A73", False), (70, "Reddish Brown", "582A12", False),
               (71, "Light Bluish Gray", "A0A5A9", False), (72, "Dark Bluish Gray", "6C6E68", False), (73, "Medium Blue", "5A93DB", False),
               (288, "Dark Green", "184632", False), (320, "Dark Red", "720E0F", False), (47, "Trans-Clear", "FCFCFC", True),
               (36, "Trans-Red", "C91A09", True)]

STATE = {"importing": False, "last": None, "error": None}


def pool():
    return core.pool


async def setup(conn):
    await conn.execute(SCHEMA)
    try:  # busca por trecho do nome mais rápida (precisa da extensão; sem ela, a busca funciona do mesmo jeito)
        await conn.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
        await conn.execute("CREATE INDEX IF NOT EXISTS cat_parts_name ON cat_parts USING gin (lower(name) gin_trgm_ops)")
    except asyncpg.PostgresError:
        pass
    if not await conn.fetchval("SELECT 1 FROM cat_parts LIMIT 1"):
        await conn.executemany("INSERT INTO cat_categories VALUES($1,$2) ON CONFLICT DO NOTHING", SEED_CATS)
        await conn.executemany("INSERT INTO cat_parts(part_num,name,cat_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", SEED_PARTS)
        await conn.executemany("INSERT INTO cat_colors VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING", SEED_COLORS)
        if os.getenv("CATALOG_AUTO_IMPORT", "1") == "1":
            asyncio.get_running_loop().create_task(import_catalog())


# ---------- importação do Rebrickable (CSV públicos) ----------
async def _csv(client, name: str) -> list[dict]:
    r = await client.get(RB_CDN + name, follow_redirects=True)
    r.raise_for_status()
    return list(csv.DictReader(io.StringIO(gzip.decompress(r.content).decode("utf-8"))))


async def import_catalog(fetch=None) -> dict:
    """Baixa part_categories, parts e colors do Rebrickable e atualiza o catálogo (sem apagar nada)."""
    if STATE["importing"]:
        return {"started": False}
    STATE.update(importing=True, error=None)
    try:
        async with httpx.AsyncClient(timeout=120, headers=UA) as cl:
            get = fetch or (lambda n: _csv(cl, n))
            cats, parts, colors = await get("part_categories.csv.gz"), await get("parts.csv.gz"), await get("colors.csv.gz")
        cats = [(int(r["id"]), r["name"][:120]) for r in cats if r.get("id", "").isdigit()]
        parts = [(r["part_num"][:40], r["name"][:250], int(r["part_cat_id"]) if r.get("part_cat_id", "").isdigit() else None,
                  (r.get("part_material") or "")[:40]) for r in parts if r.get("part_num")]
        colors = [(int(r["id"]), r["name"][:80], (r.get("rgb") or "999999")[:6], str(r.get("is_trans", "")).lower() in ("t", "true", "1"))
                  for r in colors if r.get("id", "").lstrip("-").isdigit() and int(r["id"]) >= 0]
        async with pool().acquire() as c, c.transaction():
            await c.executemany("INSERT INTO cat_categories VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET name=$2", cats)
            for i in range(0, len(parts), 5000):
                await c.executemany("INSERT INTO cat_parts(part_num,name,cat_id,material) VALUES($1,$2,$3,$4) "
                                    "ON CONFLICT(part_num) DO UPDATE SET name=$2,cat_id=$3,material=$4", parts[i:i + 5000])
            await c.executemany("INSERT INTO cat_colors VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET name=$2,rgb=$3,trans=$4", colors)
        STATE["last"] = {"at": time.time(), "parts": len(parts), "categories": len(cats), "colors": len(colors)}
        return {"started": True, **STATE["last"]}
    except Exception as e:  # sem internet ou formato novo: o repertório inicial continua valendo
        STATE["error"] = str(e)[:300]
        log.warning("importação do catálogo falhou: %s", e)
        return {"started": True, "error": STATE["error"]}
    finally:
        STATE["importing"] = False


@router.get("/catalog/status")
async def status(c=Depends(core.need("builder"))):
    n = await pool().fetchval("SELECT count(*) FROM cat_parts")
    return {"parts": n, "importing": STATE["importing"], "last": STATE["last"], "error": STATE["error"],
            "rebrickable_api": bool(RB_KEY)}


@router.post("/admin/catalog/import", status_code=202)
async def admin_import(c=Depends(core.need("admin"))):
    if STATE["importing"]:
        raise HTTPException(409, "Importação já em andamento")
    asyncio.get_running_loop().create_task(import_catalog())
    return {"started": True}


# ---------- grupos, peças e cores ----------
def family_of(cat_name: str) -> int:
    n = (cat_name or "").lower()
    return next(i for i, (_, _, rx) in enumerate(FAMILIES) if re.search(rx, n))


@router.get("/catalog/groups")
async def groups(c=Depends(core.need("builder"))):
    rows = await pool().fetch("SELECT k.id,k.name,count(p.part_num)::int AS n FROM cat_categories k "
                              "JOIN cat_parts p ON p.cat_id=k.id GROUP BY k.id,k.name ORDER BY k.name")
    fams = [{"id": i, "name": n, "icon": ic, "count": 0, "categories": []} for i, (n, ic, _) in enumerate(FAMILIES)]
    for r in rows:
        f = fams[family_of(r["name"])]
        f["categories"].append({"id": r["id"], "name": r["name"], "count": r["n"]})
        f["count"] += r["n"]
    return [f for f in fams if f["count"]]


def img_of(part_num: str, img_url: str | None) -> str:
    # sem a API, a renderização LDraw do Rebrickable (cinza-claro) serve de miniatura
    return img_url or f"https://cdn.rebrickable.com/media/parts/ldraw/71/{part_num}.png"


@router.get("/catalog/parts")
async def parts(q: str = "", cat: int | None = None, family: int | None = None, mine: bool = False,
                limit: int = 60, offset: int = 0, c=Depends(core.need("builder"))):
    uid, limit, offset = int(c["sub"]), max(1, min(limit, 120)), max(0, min(offset, 100_000))
    cats = None
    if family is not None:
        if not 0 <= family < len(FAMILIES):
            raise HTTPException(400, "Grupo inválido")
        cats = [r["id"] for r in await pool().fetch("SELECT id,name FROM cat_categories") if family_of(r["name"]) == family]
    q = q.strip()[:60]
    rows = await pool().fetch(
        "SELECT p.part_num,p.name,p.cat_id,p.img_url,k.name AS cat,"
        "(SELECT COALESCE(sum(qty),0) FROM inventory i WHERE i.user_id=$1 AND i.part_num=p.part_num)::int AS have "
        "FROM cat_parts p LEFT JOIN cat_categories k ON k.id=p.cat_id "
        "WHERE ($2='' OR lower(p.name) LIKE '%'||lower($2)||'%' OR lower(p.part_num)=lower($2)) "
        "AND ($3::int IS NULL OR p.cat_id=$3) AND ($4::int[] IS NULL OR p.cat_id=ANY($4)) "
        "AND (NOT $5 OR EXISTS(SELECT 1 FROM inventory i WHERE i.user_id=$1 AND i.part_num=p.part_num)) "
        "ORDER BY (lower(p.part_num)=lower($2)) DESC, length(p.name), p.part_num LIMIT $6 OFFSET $7",
        uid, q, cat, cats, mine, limit, offset)
    return [{"part_num": r["part_num"], "name": r["name"], "cat_id": r["cat_id"], "cat": r["cat"],
             "img": img_of(r["part_num"], r["img_url"]), "have": r["have"]} for r in rows]


async def rb_details(part_num: str) -> dict | None:
    """Detalhes do Rebrickable (imagem e IDs externos), guardados por 30 dias."""
    r = await pool().fetchrow("SELECT ext,ext_at,img_url FROM cat_parts WHERE part_num=$1", part_num)
    if r and r["ext"] and r["ext_at"] and time.time() - r["ext_at"].timestamp() < 30 * 86400:
        return json.loads(r["ext"])
    if not RB_KEY:
        return None
    try:
        async with httpx.AsyncClient(timeout=10, headers={**UA, "Authorization": "key " + RB_KEY}) as cl:
            x = await cl.get(f"https://rebrickable.com/api/v3/lego/parts/{part_num}/")
        if x.status_code != 200:
            return None
        d = x.json()
    except Exception:
        return None
    ext = {k: [str(v) for v in (d.get("external_ids") or {}).get(k, [])][:5] for k in ("BrickLink", "BrickOwl", "LDraw", "LEGO")}
    await pool().execute("UPDATE cat_parts SET ext=$2::jsonb,ext_at=now(),img_url=COALESCE($3,img_url) WHERE part_num=$1",
                         part_num, json.dumps(ext), d.get("part_img_url"))
    return ext


def refs(part_num: str, ext: dict | None) -> dict:
    ext = ext or {}
    bl = (ext.get("BrickLink") or [part_num])[0]
    bo = (ext.get("BrickOwl") or [None])[0]
    ld = (ext.get("LDraw") or [part_num])[0]
    return {"rebrickable": f"https://rebrickable.com/parts/{part_num}/",
            "bricklink": f"https://www.bricklink.com/v2/catalog/catalogitem.page?P={bl}",
            "brickowl": f"https://www.brickowl.com/search/catalog?query={bo or part_num}",
            "ldraw": f"{LDRAW}official/parts/{ld}.dat", "ids": {"BrickLink": bl, "BrickOwl": bo, "LDraw": ld, "LEGO": (ext.get("LEGO") or [None])[0]}}


@router.get("/catalog/parts/{part_num}")
async def part(part_num: str, c=Depends(core.need("builder"))):
    if not PART_RE.match(part_num):
        raise HTTPException(400, "Código de peça inválido")
    r = await pool().fetchrow("SELECT p.*,k.name AS cat FROM cat_parts p LEFT JOIN cat_categories k ON k.id=p.cat_id WHERE p.part_num=$1", part_num)
    if not r:
        raise HTTPException(404, "Peça fora do catálogo")
    ext = await rb_details(part_num)
    img = await pool().fetchval("SELECT img_url FROM cat_parts WHERE part_num=$1", part_num)
    return {"part_num": part_num, "name": r["name"], "cat_id": r["cat_id"], "cat": r["cat"], "material": r["material"],
            "img": img_of(part_num, img), "refs": refs(part_num, ext)}


@router.get("/catalog/colors")
async def colors(c=Depends(core.need("builder"))):
    return [dict(r) for r in await pool().fetch("SELECT id,name,rgb,trans FROM cat_colors ORDER BY trans, id")]


# ---------- geometria LDraw ----------
LDU = 0.4  # 1 LDU = 0,4 mm


def _norm(name: str) -> str:
    return name.strip().replace("\\", "/").lower()


async def ldraw_text(cl, name: str) -> str | None:
    """Arquivo da biblioteca LDraw (oficial, depois não oficial), guardado no banco."""
    name = _norm(name)
    if not re.match(r"^[a-z0-9_./-]{1,80}$", name) or ".." in name:
        return None
    hit = await pool().fetchrow("SELECT body FROM ldraw_files WHERE name=$1", name)
    if hit:
        return hit["body"]
    sub = name.split("/")[0] if "/" in name else ""
    paths = ([f"parts/{name}"] if sub == "s" else [f"p/{name}"] if sub in ("48", "8") else [f"parts/{name}", f"p/{name}"])
    body = None
    for lib in ("official", "unofficial"):
        for p in paths:
            try:
                r = await cl.get(LDRAW + f"{lib}/{p}")
            except Exception:
                continue
            if r.status_code == 200 and r.text.lstrip().startswith("0"):
                body = r.text
                break
        if body:
            break
    await pool().execute("INSERT INTO ldraw_files(name,body) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET body=$2,fetched_at=now()", name, body)
    return body


def _mul(A, B):
    """Matrizes afins 3×4 (linhas [a b c x])."""
    return [[sum(A[i][k] * B[k][j] for k in range(3)) + (A[i][3] if j == 3 else 0) for j in range(4)] for i in range(3)]


def _apply(M, p):
    return [M[i][0] * p[0] + M[i][1] * p[1] + M[i][2] * p[2] + M[i][3] for i in range(3)]


async def ldraw_mesh(part: str, fetcher=None, max_tris=250_000) -> tuple[list, list]:
    """Achata o .dat e seus subarquivos: triângulos (em LDU, eixos LDraw) e a cor LDraw de cada um (16 = cor da peça)."""
    files: dict[str, list[str] | None] = {}
    async with httpx.AsyncClient(timeout=15, headers=UA) as cl:
        get = fetcher or (lambda n: ldraw_text(cl, n))
        todo = [_norm(part if part.endswith(".dat") else part + ".dat")]
        while todo and len(files) < 600:
            batch = [n for n in dict.fromkeys(todo) if n not in files][:16]
            todo = [n for n in todo if n not in files and n not in batch]
            for n, t in zip(batch, await asyncio.gather(*(get(n) for n in batch))):
                files[n] = t.splitlines() if t else None
                for ln in files[n] or []:
                    f = ln.split()
                    if len(f) >= 15 and f[0] == "1":
                        sn = _norm(" ".join(f[14:]))
                        if sn not in files:
                            todo.append(sn)
    root = _norm(part if part.endswith(".dat") else part + ".dat")
    if not files.get(root):
        raise HTTPException(404, "Peça não encontrada na biblioteca LDraw")
    tris, cols = [], []
    I = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]]

    def walk(name, M, color, depth):
        if depth > 14 or len(tris) > max_tris:
            return
        for ln in files.get(name) or []:
            f = ln.split()
            if not f or f[0] not in ("1", "3", "4"):
                continue
            try:
                cc = int(f[1])
            except ValueError:
                continue
            col = color if cc == 16 else cc
            if f[0] == "1" and len(f) >= 15:
                x, y, z, a, b, c, d, e, g, h, i, j = (float(v) for v in f[2:14])
                walk(_norm(" ".join(f[14:])), _mul(M, [[a, b, c, x], [d, e, g, y], [h, i, j, z]]), col, depth + 1)
            elif f[0] in ("3", "4"):
                k = 3 if f[0] == "3" else 4
                if len(f) < 2 + 3 * k:
                    continue
                v = [_apply(M, [float(f[2 + 3 * n]), float(f[3 + 3 * n]), float(f[4 + 3 * n])]) for n in range(k)]
                tris.append((v[0], v[1], v[2]))
                cols.append(col)
                if k == 4:
                    tris.append((v[0], v[2], v[3]))
                    cols.append(col)

    walk(root, I, 16, 0)
    return tris, cols


def pack_mesh(tris, cols) -> bytes:
    """Binário compacto: uint32 n, float32 n×9 (mm, Z para cima), uint16 n cores. Origem LDraw da peça preservada."""
    out = bytearray(struct.pack("<I", len(tris)))
    for t in tris:
        for x, y, z in t:  # LDraw: Y para baixo → (x, z, -y)·0,4 mm
            out += struct.pack("<3f", x * LDU, z * LDU, -y * LDU)
    out += struct.pack(f"<{len(cols)}H", *[min(65535, max(0, c)) for c in cols])
    return bytes(out)


_mesh_locks: dict[str, asyncio.Lock] = {}


@router.get("/ldraw/{part}.bin")
async def ldraw(part: str, c=Depends(core.need("builder"))):
    if not PART_RE.match(part):
        raise HTTPException(400, "Código de peça inválido")
    key = part.lower()
    lock = _mesh_locks.setdefault(key, asyncio.Lock())
    async with lock:
        data = await pool().fetchval("SELECT data FROM ldraw_mesh WHERE part=$1", key)
        if data is None:
            ext = await rb_details(part) if await pool().fetchval("SELECT 1 FROM cat_parts WHERE part_num=$1", part) else None
            ld = ((ext or {}).get("LDraw") or [key])[0].lower()
            tris, cols = await ldraw_mesh(ld)
            if not tris:
                raise HTTPException(404, "Peça sem geometria na biblioteca LDraw")
            data = pack_mesh(tris, cols)
            await pool().execute("INSERT INTO ldraw_mesh(part,data) VALUES($1,$2) ON CONFLICT(part) DO UPDATE SET data=$2", key, data)
    _mesh_locks.pop(key, None)
    return Response(bytes(data), media_type="application/octet-stream", headers={"Cache-Control": "private, max-age=86400"})


# ---------- reconhecimento por foto (Brickognize) ----------
class RecIn(BaseModel):
    image: str = Field(max_length=8_000_000)


DATA_IMG = re.compile(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$")


@router.post("/catalog/recognize")
async def recognize(b: RecIn, c=Depends(core.need("builder"))):
    m = DATA_IMG.match(b.image)
    if not m:
        raise HTTPException(400, "Envie uma foto PNG, JPEG ou WEBP")
    import base64
    raw = base64.b64decode(m.group(2))
    try:
        async with httpx.AsyncClient(timeout=30, headers=UA) as cl:
            r = await cl.post(BRICKOGNIZE, files={"query_image": (f"foto.{m.group(1)}", raw, f"image/{m.group(1)}")})
        r.raise_for_status()
        res = r.json()
    except Exception:
        raise HTTPException(502, "O serviço de reconhecimento não respondeu. Tente de novo ou gere a peça a partir da foto.")
    items = [i for i in (res.get("items") or []) if i.get("type", "part") == "part"][:5]
    out = []
    for it in items:
        pid = str(it.get("id", ""))[:40]
        row = await pool().fetchrow("SELECT p.part_num,p.name,p.img_url,k.name AS cat FROM cat_parts p LEFT JOIN cat_categories k ON k.id=p.cat_id "
                                    "WHERE p.part_num=$1 OR p.ext->'BrickLink' ? $1 LIMIT 1", pid)
        bl = next((s.get("url") for s in it.get("external_sites") or [] if s.get("name", "").lower() == "bricklink"), None)
        out.append({"part_num": row["part_num"] if row else pid, "name": row["name"] if row else str(it.get("name", ""))[:200],
                    "score": round(float(it.get("score") or 0), 3), "img": it.get("img_url") or (img_of(row["part_num"], row["img_url"]) if row else None),
                    "category": (row["cat"] if row else None) or it.get("category"), "in_catalog": bool(row),
                    "refs": refs(row["part_num"] if row else pid, None) | ({"bricklink": bl} if bl else {})})
    return {"items": out, "box": res.get("bounding_box")}


# ---------- repertório do usuário ----------
class InvIn(BaseModel):
    part_num: str = Field(max_length=40)
    color_id: int = Field(71, ge=0, le=100_000)
    qty: int = Field(1, ge=-10_000, le=10_000)


@router.get("/inventory")
async def inv(c=Depends(core.need("builder"))):
    rows = await pool().fetch("SELECT i.part_num,i.color_id,i.qty,p.name,p.img_url,k.name AS color,k.rgb FROM inventory i "
                              "LEFT JOIN cat_parts p ON p.part_num=i.part_num LEFT JOIN cat_colors k ON k.id=i.color_id "
                              "WHERE i.user_id=$1 ORDER BY i.updated_at DESC", int(c["sub"]))
    return [{**{k: r[k] for k in ("part_num", "color_id", "qty", "name", "color", "rgb")}, "img": img_of(r["part_num"], r["img_url"])} for r in rows]


@router.post("/inventory")
async def inv_add(b: InvIn, c=Depends(core.need("builder"))):
    uid = int(c["sub"])
    if not await pool().fetchval("SELECT 1 FROM cat_parts WHERE part_num=$1", b.part_num):
        raise HTTPException(404, "Peça fora do catálogo")
    if await pool().fetchval("SELECT count(*) FROM inventory WHERE user_id=$1", uid) >= 5000:
        raise HTTPException(429, "Repertório cheio (5000 itens)")
    if b.qty > 0:
        q = await pool().fetchval(
            "INSERT INTO inventory(user_id,part_num,color_id,qty) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,part_num,color_id) "
            "DO UPDATE SET qty=LEAST(inventory.qty+$4,100000),updated_at=now() RETURNING qty", uid, b.part_num, b.color_id, b.qty)
    else:  # tirar peças: nunca cria linha nem fica negativo
        q = await pool().fetchval("UPDATE inventory SET qty=GREATEST(qty+$4,0),updated_at=now() WHERE user_id=$1 AND part_num=$2 AND color_id=$3 "
                                  "RETURNING qty", uid, b.part_num, b.color_id, b.qty) or 0
    if q <= 0:
        await pool().execute("DELETE FROM inventory WHERE user_id=$1 AND part_num=$2 AND color_id=$3", uid, b.part_num, b.color_id)
        q = 0
    return {"qty": q}


# ---------- montagens salvas ----------
class BuildIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    data: dict


def _check_build(d: dict) -> str:
    items = d.get("items")
    if not isinstance(items, list) or len(items) > 3000:
        raise HTTPException(400, "Montagem inválida (até 3000 peças)")
    s = json.dumps(d)
    if len(s) > 900_000:
        raise HTTPException(413, "Montagem grande demais")
    return s


@router.get("/builds")
async def builds(c=Depends(core.need("builder"))):
    rows = await pool().fetch("SELECT id,name,jsonb_array_length(data->'items') AS n,updated_at FROM builds WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 200", int(c["sub"]))
    return [dict(r) for r in rows]


@router.get("/builds/{bid}")
async def build_get(bid: int, c=Depends(core.need("builder"))):
    r = await pool().fetchrow("SELECT id,name,data FROM builds WHERE id=$1 AND user_id=$2", bid, int(c["sub"]))
    if not r:
        raise HTTPException(404, "Montagem não encontrada")
    return {"id": r["id"], "name": r["name"], "data": json.loads(r["data"])}


@router.post("/builds", status_code=201)
async def build_add(b: BuildIn, c=Depends(core.need("builder"))):
    uid = int(c["sub"])
    if await pool().fetchval("SELECT count(*) FROM builds WHERE user_id=$1", uid) >= 200:
        raise HTTPException(429, "Limite de 200 montagens")
    return {"id": await pool().fetchval("INSERT INTO builds(user_id,name,data) VALUES($1,$2,$3::jsonb) RETURNING id",
                                        uid, core.txt(b.name, 80) or "Montagem", _check_build(b.data))}


@router.put("/builds/{bid}", status_code=204)
async def build_put(bid: int, b: BuildIn, c=Depends(core.need("builder"))):
    r = await pool().execute("UPDATE builds SET name=$3,data=$4::jsonb,updated_at=now() WHERE id=$1 AND user_id=$2",
                             bid, int(c["sub"]), core.txt(b.name, 80) or "Montagem", _check_build(b.data))
    if r.endswith(" 0"):
        raise HTTPException(404, "Montagem não encontrada")


@router.delete("/builds/{bid}", status_code=204)
async def build_del(bid: int, c=Depends(core.need("builder"))):
    await pool().execute("DELETE FROM builds WHERE id=$1 AND user_id=$2", bid, int(c["sub"]))


async def export(uid: int) -> dict:
    inv_rows = await pool().fetch("SELECT part_num,color_id,qty FROM inventory WHERE user_id=$1", uid)
    b = await pool().fetch("SELECT name,data,updated_at FROM builds WHERE user_id=$1", uid)
    return {"inventory": [dict(r) for r in inv_rows], "builds": [{"name": r["name"], "data": json.loads(r["data"]), "updated_at": r["updated_at"]} for r in b]}
