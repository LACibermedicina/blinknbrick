"""Rede 3D: makers e impressores, base de peças customizadas, pedidos de impressão com reserva de créditos,
entrega confirmada por QR e carteira com compra de créditos pelo Stripe.

Privacidade (LGPD): o endereço exato e a coordenada exata do impressor ficam só no cadastro dele.
Os outros usuários veem a cidade e uma posição aproximada (grade de ~1 km com deslocamento fixo por usuário),
e a distância é calculada a partir dessa posição aproximada. O endereço de entrega é combinado no chat do pedido.

Créditos: livro-caixa em credit_tx (saldo = soma). Ao aceitar o orçamento, o solicitante tem o valor reservado
(lançamento 'hold'); ao ler o QR da entrega, o impressor recebe ('earn'); cancelamentos devolvem ('refund').
"""
import asyncio, base64, binascii, hashlib, hmac, json, math, os, re, secrets, time

import asyncpg, httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

import main as core  # importado no fim de main.py: pool, need, txt e JWT_SECRET já existem
import catalog
import errlog

router = APIRouter(prefix="/api")

# Pagamentos: mesma configuração do APPET (appet.m3d.pro) — mesma conta Stripe, mesmas variáveis.
PROVIDER = (os.getenv("PAYMENT_PROVIDER", "stripe").strip().lower() or "stripe")
STRIPE_KEY = os.getenv("STRIPE_SECRET_KEY", "").strip()
STRIPE_PK = os.getenv("STRIPE_PUBLISHABLE_KEY", "").strip()
STRIPE_WHSECS = [s for s in (os.getenv("STRIPE_WEBHOOK_SECRET", "").strip(), os.getenv("STRIPE_CONNECT_WEBHOOK_SECRET", "").strip()) if s]
STRIPE_VERSION = "2026-03-25.dahlia"
_TEST_KEY = bool(re.match(r"^(sk|rk)_test_", STRIPE_KEY))
# configuração de métodos de pagamento (cartão, Pix, Link…) criada no painel: opcional e por modo, escolhida pelo tipo
# da chave (igual ao APPET). Sem ela, o Stripe usa os métodos ativos na conta; se o ID não existir na conta, o pagamento
# abre mesmo assim, com os métodos padrão, e o aviso vai para o registro de erros.
PMC = (os.getenv("STRIPE_PMC_TEST") if _TEST_KEY else (os.getenv("STRIPE_PMC_LIVE") or os.getenv("STRIPE_PAYMENT_METHOD_CONFIGURATION"))) or ""
PMC = PMC.strip()
MP_TOKEN = os.getenv("MERCADOPAGO_ACCESS_TOKEN", "").strip()
APP_TAG = "blinknbrick"  # a conta Stripe é dividida com o APPET: só pagamentos marcados com este app são creditados aqui
CURRENCY = os.getenv("STRIPE_CURRENCY", "brl").strip().lower() or "brl"
PUBLIC_URL = (os.getenv("PUBLIC_URL") or os.getenv("ALLOWED_ORIGIN") or "").rstrip("/")
GEO_UA = f"blinknbrick/{os.getenv('APP_VERSION', '0.7')} (+https://blinknbrick.m3d.pro; {os.getenv('ADMIN_EMAIL', 'admin')})"


def _packs(raw: str) -> dict[str, dict]:
    """CREDIT_PACKS="20:2000,50:4800" = créditos:preço em centavos."""
    out = {}
    for item in raw.split(","):
        try:
            cr, cents = (int(x) for x in item.strip().split(":"))
        except ValueError:
            continue
        if 0 < cr <= 100_000 and 50 <= cents <= 10_000_000:
            out[str(cr)] = {"id": str(cr), "credits": cr, "cents": cents}
    return out


PACKS = _packs(os.getenv("CREDIT_PACKS", "20:2000,50:4800,100:9000"))
PART_KINDS = {"plate", "cylinder", "tube", "brick", "relief", "litho", "cartoon", "silhouette", "stl", "slope_window", "hinge_plate", "block", "figure", "articulated", "shape"}
FIG_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
FIG_STYLES = {"curto", "comprido", "coque", "cacheado", "careca"}


def clean_figure(p: dict) -> dict:
    """Personagem: só cores (#rrggbb), estilo e opções. Nada da foto nem do rosto da pessoa chega ao servidor."""
    out = {}
    try:
        out["h"] = max(30.0, min(120.0, float(p.get("h", 44))))
    except (TypeError, ValueError):
        out["h"] = 44.0
    for k in ("skin", "hair", "top", "bottom", "shoes", "accent"):
        v = str(p.get(k, ""))
        if FIG_HEX.match(v):
            out[k] = v.lower()
    out["style"] = p.get("style") if p.get("style") in FIG_STYLES else "curto"
    for k in ("glasses", "beard", "cap"):
        out[k] = bool(p.get(k))
    out["base"] = p.get("base") is not False
    return out
# peça articulada (frontend/assets/joint.js): juntas de cada modelo com [mínimo, máximo] em graus
ART_JOINTS = {
    "boneco": {"cabeca": (-90, 90), "bracoE": (-180, 180), "bracoD": (-180, 180), "pernaE": (-80, 80), "pernaD": (-80, 80)},
    "robo": {"giro": (-180, 180), "ombro": (-90, 90), "cotovelo": (-35, 135), "pulso": (-90, 90), "garraA": (-8, 45), "garraB": (-8, 45)},
}
ART_H = {"boneco": (60.0, 160.0, 90.0), "robo": (60.0, 200.0, 110.0)}


def _num(v, lo, hi, d):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return d
    return d if x != x else max(lo, min(hi, x))


def _angles(J: dict, a) -> dict:
    out = {}
    if isinstance(a, dict):
        for k, v in list(a.items())[:20]:
            if k in J:
                try:
                    x = float(v)
                except (TypeError, ValueError):
                    continue
                if x == x:
                    out[k] = round(max(J[k][0], min(J[k][1], x)), 1)
    return out


def clean_articulated(p: dict) -> dict:
    """Peça articulada: modelo, tamanho, folga, cores, pose e rotinas (quadros com ângulos por junta). Nenhuma imagem."""
    model = p.get("model") if p.get("model") in ART_JOINTS else "boneco"
    J, (h0, h1, hd) = ART_JOINTS[model], ART_H[model]
    out = {"model": model, "h": _num(p.get("h"), h0, h1, hd), "clr": _num(p.get("clr"), .15, .6, .35)}
    for k in ("skin", "hair", "top", "bottom", "shoes", "accent"):
        v = str(p.get(k, ""))
        if FIG_HEX.match(v):
            out[k] = v.lower()
    if model == "boneco":
        out["style"] = p.get("style") if p.get("style") in FIG_STYLES else "curto"
        for k in ("glasses", "beard", "cap"):
            out[k] = bool(p.get(k))
    out["pose"] = _angles(J, p.get("pose"))
    motions = []
    for m in (p.get("motions") if isinstance(p.get("motions"), list) else [])[:12]:
        if not isinstance(m, dict) or not isinstance(m.get("keys"), list):
            continue
        keys = []
        for k in m["keys"][:400]:
            if isinstance(k, dict):
                a = _angles(J, k.get("a"))
                if a:
                    keys.append({"t": round(_num(k.get("t"), 0, 120, 0), 3), "a": a})
        if not keys:
            continue
        keys.sort(key=lambda k: k["t"])
        tg = [x for x in dict.fromkeys(m.get("target") or []) if x in J] if isinstance(m.get("target"), list) else []
        name = re.sub(r"[\x00-\x1f<>]", "", str(m.get("name") or "Rotina")).strip()[:40] or "Rotina"
        motions.append({"name": name, "target": tg or "all", "loop": bool(m.get("loop")), "on": m.get("on") is not False, "keys": keys})
    out["motions"] = motions
    return out


def clean_shape(p: dict) -> dict:
    """Peça desenhada na grade de pivôs: até 16×16 casas ('0'/'1'), altura em placas, topo, folga e chanfro."""
    rows = [re.sub(r"[^01]", "0", str(r))[:16] for r in (p.get("cells") if isinstance(p.get("cells"), list) else [])[:16]]
    if not any("1" in r for r in rows):
        raise HTTPException(400, "Desenhe pelo menos uma casa da peça")
    w = max(len(r) for r in rows)
    try:
        hu = int(round(_num(p.get("hu"), 1, 12, 3)))
    except (TypeError, ValueError):
        hu = 3
    return {"cells": [r.ljust(w, "0") for r in rows], "hu": hu, "iface": "smooth" if p.get("iface") == "smooth" else "studs",
            "clr": _num(p.get("clr"), .05, .3, .12), "foot": _num(p.get("foot"), 0, .8, .4)}


IMG_KINDS = {"relief", "litho", "cartoon", "silhouette"}
TECHS = {"FDM", "SLA", "SLS", "outra"}
DELIVERY = {"retirada", "entrega", "correio"}
ACTIVE = ("accepted", "printing", "ready")        # pedidos com créditos reservados
OPEN = ("requested", "quoted") + ACTIVE
MAX_PARTS, MAX_PRINTERS, MAX_OPEN_REQ = 200, 10, 30
CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
DATAURL = re.compile(r"^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$")

SCHEMA = """
CREATE TABLE IF NOT EXISTS makers(
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  is_maker BOOL NOT NULL DEFAULT false, is_printer BOOL NOT NULL DEFAULT false, accepting BOOL NOT NULL DEFAULT true,
  address TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION, lon DOUBLE PRECISION, pub_lat DOUBLE PRECISION, pub_lon DOUBLE PRECISION,
  delivery JSONB NOT NULL DEFAULT '[]', about TEXT NOT NULL DEFAULT '', price_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS printers(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  model TEXT NOT NULL, tech TEXT NOT NULL DEFAULT 'FDM', materials JSONB NOT NULL DEFAULT '[]',
  vol_x INT NOT NULL DEFAULT 0, vol_y INT NOT NULL DEFAULT 0, vol_z INT NOT NULL DEFAULT 0, nozzle REAL NOT NULL DEFAULT 0.4,
  multicolor BOOL NOT NULL DEFAULT false, active BOOL NOT NULL DEFAULT true, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS parts(
  id SERIAL PRIMARY KEY, owner_id INT REFERENCES users(id) ON DELETE CASCADE, sys_key TEXT UNIQUE,
  name TEXT NOT NULL, descr TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, params JSONB NOT NULL DEFAULT '{}',
  img TEXT, stl BYTEA, preview TEXT, size_mm JSONB, grams REAL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','public')),
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS parts_pub ON parts(visibility, created_at DESC);
-- conteúdo gerado por usuários: moderação e Notice & Takedown
ALTER TABLE parts ADD COLUMN IF NOT EXISTS is_public BOOLEAN GENERATED ALWAYS AS (visibility='public') STORED;
ALTER TABLE parts ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE parts ADD COLUMN IF NOT EXISTS dmca_takedown_flag BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE parts ADD COLUMN IF NOT EXISTS takedown_reason TEXT;
ALTER TABLE parts ADD COLUMN IF NOT EXISTS takedown_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS print_orders(
  id SERIAL PRIMARY KEY,
  requester_id INT REFERENCES users(id) ON DELETE SET NULL, printer_uid INT REFERENCES users(id) ON DELETE SET NULL,
  printer_id INT REFERENCES printers(id) ON DELETE SET NULL, part_id INT REFERENCES parts(id) ON DELETE SET NULL,
  part_name TEXT NOT NULL, qty INT NOT NULL DEFAULT 1, material TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', delivery TEXT NOT NULL DEFAULT 'retirada',
  status TEXT NOT NULL DEFAULT 'requested', price INT, eta_days INT, quote_note TEXT NOT NULL DEFAULT '',
  code TEXT, code_tries INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(), delivered_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS orders_req ON print_orders(requester_id, id DESC);
CREATE INDEX IF NOT EXISTS orders_prn ON print_orders(printer_uid, id DESC);
CREATE TABLE IF NOT EXISTS order_msgs(
  id SERIAL PRIMARY KEY, order_id INT NOT NULL REFERENCES print_orders(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL, body TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS credit_tx(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount INT NOT NULL,
  kind TEXT NOT NULL, order_id INT REFERENCES print_orders(id) ON DELETE SET NULL, ref TEXT UNIQUE,
  note TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS credit_user ON credit_tx(user_id, id DESC);
"""

NAME_SQL = "COALESCE(NULLIF((SELECT display_name FROM profiles WHERE user_id={0}),''),'Construtor #'||{0})"


def uid_of(c) -> int:
    return int(c["sub"])


def pool():
    return core.pool


# ---------- localização aproximada ----------
def public_coords(uid: int, lat: float, lon: float) -> tuple[float, float]:
    """Centro de uma grade de 0,01° (~1,1 km) + deslocamento fixo por usuário (até ~0,4 km): não revela a casa."""
    h = hashlib.sha256(f"{uid}:{core.JWT_SECRET}".encode()).digest()
    jx, jy = (h[0] / 255 - .5) * .008, (h[1] / 255 - .5) * .008
    return round(round(lat / .01) * .01 + jy, 5), round(round(lon / .01) * .01 + jx, 5)


def km(a_lat, a_lon, b_lat, b_lon) -> float:
    p = math.pi / 180
    h = (math.sin((b_lat - a_lat) * p / 2) ** 2
         + math.cos(a_lat * p) * math.cos(b_lat * p) * math.sin((b_lon - a_lon) * p / 2) ** 2)
    return 12742 * math.asin(math.sqrt(min(1, h)))


_geo_cache: dict[str, dict | None] = {}
NOMINATIM = "https://nominatim.openstreetmap.org"
PHOTON = "https://photon.komoot.io"   # alternativa quando o Nominatim limita ou não responde


class GeoDown(Exception):
    """Os serviços de mapa não responderam (diferente de "lugar não encontrado")."""


def _nom(hit: dict) -> dict:
    a = hit.get("address", {})
    return {"lat": float(hit["lat"]), "lon": float(hit["lon"]),
            "city": a.get("city") or a.get("town") or a.get("village") or a.get("municipality") or a.get("county") or "",
            "region": a.get("state") or "", "label": hit.get("display_name", "")[:200]}


def _pho(f: dict) -> dict:
    p, (lon, lat) = f.get("properties", {}), f["geometry"]["coordinates"][:2]
    city = p.get("city") or p.get("town") or p.get("village") or p.get("county") or (p.get("name") if p.get("type") in ("city", "town", "village") else "") or ""
    return {"lat": float(lat), "lon": float(lon), "city": city, "region": p.get("state") or "",
            "label": ", ".join(x for x in (p.get("name"), p.get("street"), city, p.get("state"), p.get("country")) if x)[:200]}


_geo_lock, _geo_last = asyncio.Lock(), [0.0]


async def _ask(c: httpx.AsyncClient, url: str, params: dict):
    async with _geo_lock:  # política de uso do Nominatim: no máximo 1 pedido por segundo
        wait = 1.05 - (time.monotonic() - _geo_last[0])
        if wait > 0:
            await asyncio.sleep(wait)
        _geo_last[0] = time.monotonic()
    r = await c.get(url, params=params)
    if r.status_code != 200:
        raise GeoDown(f"{url} HTTP {r.status_code}")
    return r.json()


async def _lookup(q: str) -> dict | None:
    """Nominatim e, se ele falhar, Photon. None = não achou; GeoDown = os dois serviços falharam."""
    falhas = []
    async with httpx.AsyncClient(timeout=10, headers={"User-Agent": GEO_UA, "Accept-Language": "pt-BR"}) as c:
        try:
            js = await _ask(c, NOMINATIM + "/search", {"q": q, "format": "jsonv2", "limit": 1, "addressdetails": 1, "accept-language": "pt-BR"})
            return _nom(js[0]) if js else None
        except Exception as e:
            falhas.append(f"nominatim: {e!r}")
        try:
            js = await _ask(c, PHOTON + "/api/", {"q": q, "limit": 1})
            fs = js.get("features") or []
            return _pho(fs[0]) if fs else None
        except Exception as e:
            falhas.append(f"photon: {e!r}")
    raise GeoDown("; ".join(falhas))


async def geocode(q: str) -> dict | None:
    """Endereço completo; sem resultado, tenta só cidade/estado (as partes finais do texto)."""
    q = q.strip()[:200]
    if not q:
        return None
    if q in _geo_cache:
        return _geo_cache[q]
    parts = [x.strip() for x in q.split(",") if x.strip()]
    out = None
    for i in range(len(parts)):
        out = await _lookup(", ".join(parts[i:]))
        if out:
            break
    if len(_geo_cache) > 5000:
        _geo_cache.clear()
    _geo_cache[q] = out
    return out


async def reverse(lat: float, lon: float) -> dict | None:
    falhas = []
    async with httpx.AsyncClient(timeout=10, headers={"User-Agent": GEO_UA, "Accept-Language": "pt-BR"}) as c:
        try:
            js = await _ask(c, NOMINATIM + "/reverse", {"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 14, "addressdetails": 1, "accept-language": "pt-BR"})
            return _nom(js) if js and "lat" in js else None
        except Exception as e:
            falhas.append(f"nominatim: {e!r}")
        try:
            js = await _ask(c, PHOTON + "/reverse", {"lat": lat, "lon": lon})
            fs = js.get("features") or []
            return _pho(fs[0]) if fs else None
        except Exception as e:
            falhas.append(f"photon: {e!r}")
    raise GeoDown("; ".join(falhas))


@router.get("/geo")
async def geo(q: str, c=Depends(core.need("builder"))):
    try:
        g = await geocode(q)
    except GeoDown as e:
        raise HTTPException(502, f"Busca de endereço indisponível: {e}")
    if not g:
        raise HTTPException(404, "Não encontrei esse lugar. Confira a cidade e o estado, ou marque o ponto no mapa.")
    return {"lat": round(g["lat"], 3), "lon": round(g["lon"], 3), "city": g["city"], "region": g["region"], "label": g["label"]}


@router.get("/geo/reverse")  # cidade e estado de um ponto (para "usar minha localização")
async def geo_reverse(lat: float, lon: float, c=Depends(core.need("builder"))):
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise HTTPException(400, "Coordenadas inválidas")
    try:
        g = await reverse(round(lat, 4), round(lon, 4))
    except GeoDown as e:
        raise HTTPException(502, f"Busca de endereço indisponível: {e}")
    return {"city": (g or {}).get("city", ""), "region": (g or {}).get("region", ""), "label": (g or {}).get("label", "")}


# ---------- cadastro de maker / impressor ----------
class MakerIn(BaseModel):
    is_maker: bool = False
    is_printer: bool = False
    accepting: bool = True
    address: str = Field("", max_length=300)
    city: str = Field("", max_length=80)
    region: str = Field("", max_length=80)
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    delivery: list[str] = Field(default_factory=list, max_length=3)
    about: str = Field("", max_length=500)
    price_note: str = Field("", max_length=200)


class PrinterIn(BaseModel):
    model: str = Field(min_length=2, max_length=80)
    tech: str = "FDM"
    materials: list[str] = Field(default_factory=list, max_length=12)
    vol_x: int = Field(0, ge=0, le=2000)
    vol_y: int = Field(0, ge=0, le=2000)
    vol_z: int = Field(0, ge=0, le=2000)
    nozzle: float = Field(.4, ge=0, le=5)
    multicolor: bool = False
    active: bool = True


def printer_out(r) -> dict:
    return {"id": r["id"], "model": r["model"], "tech": r["tech"], "materials": json.loads(r["materials"]),
            "volume": [r["vol_x"], r["vol_y"], r["vol_z"]], "nozzle": r["nozzle"], "multicolor": r["multicolor"], "active": r["active"]}


async def my_printers(uid: int) -> list[dict]:
    return [printer_out(r) for r in await pool().fetch("SELECT * FROM printers WHERE user_id=$1 ORDER BY id", uid)]


@router.get("/maker/me")
async def maker_me(c=Depends(core.need("builder"))):
    uid = uid_of(c)
    r = await pool().fetchrow("SELECT * FROM makers WHERE user_id=$1", uid)
    base = {"is_maker": False, "is_printer": False, "accepting": True, "address": "", "city": "", "region": "",
            "lat": None, "lon": None, "pub_lat": None, "pub_lon": None, "delivery": [], "about": "", "price_note": ""}
    if r:
        base = {k: r[k] for k in base if k != "delivery"} | {"delivery": json.loads(r["delivery"])}
    return base | {"printers": await my_printers(uid)}


@router.put("/maker/me")
async def maker_put(b: MakerIn, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    address, city, region = core.txt(b.address, 300), core.txt(b.city, 80), core.txt(b.region, 80)
    lat, lon = b.lat, b.lon
    if b.is_printer:
        try:
            if (lat is None or lon is None) and (address or city):
                g = await geocode(", ".join(x for x in (address, city, region) if x))
                if g:
                    lat, lon = g["lat"], g["lon"]
                    city, region = city or g["city"], region or g["region"]
            elif lat is not None and lon is not None and not city:  # ponto marcado no mapa: descobre a cidade
                g = await reverse(round(lat, 4), round(lon, 4))
                if g:
                    city, region = g["city"], region or g["region"]
        except GeoDown:
            pass  # serviço de mapa fora: o ponto marcado no mapa basta, se houver
        if lat is None or lon is None:
            raise HTTPException(400, "Marque a localização da impressora no mapa (ou use 📍 Usar minha localização)")
        if not city:
            raise HTTPException(400, "Informe a cidade da impressora")
    pub = public_coords(uid, lat, lon) if lat is not None and lon is not None else (None, None)
    delivery = [d for d in dict.fromkeys(b.delivery) if d in DELIVERY] or ["retirada"]
    try:
        await pool().execute(
            "INSERT INTO makers(user_id,is_maker,is_printer,accepting,address,city,region,lat,lon,pub_lat,pub_lon,delivery,about,price_note) "
            "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14) ON CONFLICT(user_id) DO UPDATE SET "
            "is_maker=$2,is_printer=$3,accepting=$4,address=$5,city=$6,region=$7,lat=$8,lon=$9,pub_lat=$10,pub_lon=$11,"
            "delivery=$12::jsonb,about=$13,price_note=$14,updated_at=now()",
            uid, b.is_maker, b.is_printer, b.accepting, address, city, region, lat, lon, pub[0], pub[1],
            json.dumps(delivery), core.txt(b.about, 500), core.txt(b.price_note, 200))
    except asyncpg.ForeignKeyViolationError:
        raise HTTPException(401, "Conta não existe mais")
    return await maker_me(c)


def _printer_vals(b: PrinterIn):
    if b.tech not in TECHS:
        raise HTTPException(400, "Tecnologia inválida")
    mats = list(dict.fromkeys(m for m in (core.txt(x, 30) for x in b.materials) if m))
    return core.txt(b.model, 80), b.tech, json.dumps(mats, ensure_ascii=False), b.vol_x, b.vol_y, b.vol_z, b.nozzle, b.multicolor, b.active


@router.post("/maker/printers", status_code=201)
async def printer_add(b: PrinterIn, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    if await pool().fetchval("SELECT count(*) FROM printers WHERE user_id=$1", uid) >= MAX_PRINTERS:
        raise HTTPException(429, f"Limite de {MAX_PRINTERS} impressoras")
    pid = await pool().fetchval(
        "INSERT INTO printers(user_id,model,tech,materials,vol_x,vol_y,vol_z,nozzle,multicolor,active) "
        "VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10) RETURNING id", uid, *_printer_vals(b))
    return {"id": pid}


@router.put("/maker/printers/{pid}", status_code=204)
async def printer_put(pid: int, b: PrinterIn, c=Depends(core.need("builder"))):
    r = await pool().execute(
        "UPDATE printers SET model=$3,tech=$4,materials=$5::jsonb,vol_x=$6,vol_y=$7,vol_z=$8,nozzle=$9,multicolor=$10,active=$11 "
        "WHERE id=$1 AND user_id=$2", pid, uid_of(c), *_printer_vals(b))
    if r.endswith(" 0"):
        raise HTTPException(404, "Impressora não encontrada")


@router.delete("/maker/printers/{pid}", status_code=204)
async def printer_del(pid: int, c=Depends(core.need("builder"))):
    await pool().execute("DELETE FROM printers WHERE id=$1 AND user_id=$2", pid, uid_of(c))


@router.get("/printers/near")
async def printers_near(lat: float | None = None, lon: float | None = None, limit: int = 60, c=Depends(core.need("builder"))):
    me = uid_of(c)
    rows = await pool().fetch(
        "SELECT m.user_id,m.city,m.region,m.pub_lat,m.pub_lon,m.delivery,m.about,m.price_note,"
        f"{NAME_SQL.format('m.user_id')} AS name,"
        "(SELECT count(*) FROM print_orders o WHERE o.printer_uid=m.user_id AND o.status='delivered')::int AS done "
        "FROM makers m WHERE m.is_printer AND m.accepting AND m.pub_lat IS NOT NULL "
        "AND EXISTS(SELECT 1 FROM printers p WHERE p.user_id=m.user_id AND p.active) LIMIT 2000")
    prn: dict[int, list] = {}
    for p in await pool().fetch("SELECT * FROM printers WHERE active AND user_id = ANY($1::int[]) ORDER BY id", [r["user_id"] for r in rows]):
        prn.setdefault(p["user_id"], []).append(printer_out(p))
    out = []
    for r in rows:
        d = km(lat, lon, r["pub_lat"], r["pub_lon"]) if lat is not None and lon is not None else None
        out.append({"user_id": r["user_id"], "name": r["name"], "mine": r["user_id"] == me, "city": r["city"], "region": r["region"],
                    "lat": r["pub_lat"], "lon": r["pub_lon"], "km": None if d is None else max(1, round(d)),
                    "delivery": json.loads(r["delivery"]), "about": r["about"], "price_note": r["price_note"],
                    "done": r["done"], "printers": prn.get(r["user_id"], [])})
    out.sort(key=lambda x: (x["km"] is None, x["km"] or 0, x["name"]))
    return out[:max(1, min(limit, 200))]


# ---------- base de peças customizadas ----------
class PartIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    descr: str = Field("", max_length=600)
    kind: str
    params: dict = Field(default_factory=dict)
    img: str | None = Field(None, max_length=900_000)
    stl_b64: str | None = Field(None, max_length=11_500_000)
    preview: str | None = Field(None, max_length=200_000)
    size_mm: list[float] | None = Field(None, max_length=3)
    grams: float | None = Field(None, ge=0, le=100_000)
    visibility: str = "private"


class PartPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=60)
    descr: str | None = Field(None, max_length=600)
    visibility: str | None = None
    # só para peças articuladas: pose, rotinas e cores (e a miniatura/medidas da nova pose)
    params: dict | None = None
    preview: str | None = Field(None, max_length=200_000)
    size_mm: list[float] | None = Field(None, max_length=3)
    grams: float | None = Field(None, ge=0, le=100_000)


def _stl_ok(b: bytes) -> bool:
    if len(b) >= 84:
        n = int.from_bytes(b[80:84], "little")
        if len(b) == 84 + 50 * n and n > 0:
            return True
    head = b[:512].lstrip().lower()
    return head.startswith(b"solid") and b"facet" in b[:4096].lower()


async def _is_maker(uid: int) -> bool:
    return bool(await pool().fetchval("SELECT is_maker FROM makers WHERE user_id=$1", uid))


@router.post("/parts", status_code=201)
async def part_add(b: PartIn, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    if b.kind not in PART_KINDS:
        raise HTTPException(400, "Tipo de peça inválido")
    if b.visibility not in ("private", "public"):
        raise HTTPException(400, "Visibilidade inválida")
    # trava de categorias protegidas: um bloco gerado a partir de referência do catálogo não pode vir de item protegido
    ref = str(b.params.get("ref", ""))[:40]
    if ref and await catalog.is_protected(ref):
        raise HTTPException(403, "Item protegido: só referência visual de planejamento (exportação 3D indisponível)")
    b.params.pop("ref", None)  # o motor 3D não fica vinculado ao código da peça
    if b.kind == "figure":
        b.params = clean_figure(b.params)
    if b.kind == "articulated":
        b.params = clean_articulated(b.params)
    if b.kind == "shape":
        b.params = clean_shape(b.params)
    params = json.dumps(b.params, ensure_ascii=False)
    if len(params) > (200_000 if b.kind == "articulated" else 20_000):
        raise HTTPException(413, "Parâmetros grandes demais")
    for v, n in ((b.img, "Imagem"), (b.preview, "Prévia")):
        if v is not None and not DATAURL.match(v):
            raise HTTPException(400, f"{n} inválida (use PNG ou JPEG)")
    if (b.kind in IMG_KINDS) != (b.img is not None):
        raise HTTPException(400, "Peças de foto precisam da imagem processada (e só elas)")
    stl = None
    if b.kind == "stl":
        try:
            stl = base64.b64decode(b.stl_b64 or "", validate=True)
        except (binascii.Error, ValueError):
            raise HTTPException(400, "Arquivo STL inválido")
        if len(stl) > 8_000_000:
            raise HTTPException(413, "STL grande demais (máx. 8 MB)")
        if not _stl_ok(stl):
            raise HTTPException(400, "Arquivo não parece ser um STL")
    elif b.stl_b64:
        raise HTTPException(400, "Só peças do tipo STL levam arquivo")
    if await pool().fetchval("SELECT count(*) FROM parts WHERE owner_id=$1", uid) >= MAX_PARTS:
        raise HTTPException(429, f"Limite de {MAX_PARTS} peças")
    size = [round(float(x), 2) for x in b.size_mm][:3] if b.size_mm else None
    try:
        pid = await pool().fetchval(
            "INSERT INTO parts(owner_id,name,descr,kind,params,img,stl,preview,size_mm,grams,visibility) "
            "VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,$10,$11) RETURNING id",
            uid, core.txt(b.name, 60) or "Peça", core.txt(b.descr, 600), b.kind, params, b.img, stl, b.preview,
            json.dumps(size) if size else None, b.grams, b.visibility)
    except asyncpg.ForeignKeyViolationError:
        raise HTTPException(401, "Conta não existe mais")
    return {"id": pid}


PART_COLS = (f"p.id,p.name,p.descr,p.kind,p.visibility,p.size_mm,p.grams,p.preview,p.created_at,p.owner_id,(p.sys_key IS NOT NULL) AS official,"
             f"p.dmca_takedown_flag AS removed,p.takedown_reason,"
             f"CASE WHEN p.owner_id IS NULL THEN 'Acervo blinknbrick' ELSE {NAME_SQL.format('p.owner_id')} END AS author,(p.stl IS NOT NULL) AS has_stl")
# quem pode ver: dono, qualquer um se pública, ou o impressor de um pedido com esta peça
CAN_SEE = ("(p.owner_id=$1 OR ((p.visibility='public' OR EXISTS(SELECT 1 FROM print_orders o "
           "WHERE o.part_id=p.id AND (o.printer_uid=$1 OR o.requester_id=$1))) AND NOT p.dmca_takedown_flag AND p.moderation_status<>'removed'))")
LIVE = "NOT p.dmca_takedown_flag AND p.moderation_status<>'removed'"


def part_row(r, uid: int, full=False) -> dict:
    d = {k: r[k] for k in ("id", "name", "descr", "kind", "visibility", "grams", "preview", "created_at", "author", "has_stl", "official", "removed", "takedown_reason")}
    d |= {"mine": r["owner_id"] == uid, "size_mm": json.loads(r["size_mm"]) if r["size_mm"] else None}
    if full:
        d |= {"params": json.loads(r["params"]), "img": r["img"]}
    return d


@router.get("/parts")
async def parts_list(scope: str = "all", q: str = "", kind: str = "", limit: int = 80, offset: int = 0, c=Depends(core.need("builder"))):
    """all: tudo o que posso usar (acervo, compartilhadas por todos e as minhas, inclusive privadas);
    public: só as compartilhadas (catálogo público); community: compartilhadas por usuários (sem o acervo); mine: só as minhas."""
    uid = uid_of(c)
    where = {"all": f"(p.owner_id=$1 OR (p.visibility='public' AND {LIVE}))",
             "public": f"p.visibility='public' AND {LIVE} AND $1::int IS NOT NULL",
             "community": f"p.visibility='public' AND p.owner_id IS NOT NULL AND {LIVE} AND $1::int IS NOT NULL",
             "mine": "p.owner_id=$1"}.get(scope)
    if where is None or (kind and kind not in PART_KINDS):
        raise HTTPException(400, "Filtro inválido")
    args = [uid, f"%{q.strip()[:60]}%", kind, max(1, min(limit, 200)), max(0, offset)]
    rows = await pool().fetch(
        f"SELECT {PART_COLS} FROM parts p WHERE {where} AND (p.name ILIKE $2 OR p.descr ILIKE $2) "
        "AND ($3='' OR p.kind=$3) ORDER BY (p.sys_key IS NULL), p.created_at DESC LIMIT $4 OFFSET $5", *args)
    return [part_row(r, uid) for r in rows]


@router.get("/parts/summary")  # números das minhas peças (para revisar o que está compartilhado)
async def parts_summary(c=Depends(core.need("builder"))):
    r = await pool().fetchrow(
        "SELECT count(*) AS total, count(*) FILTER (WHERE visibility='public' AND NOT dmca_takedown_flag AND moderation_status<>'removed') AS shared, "
        "count(*) FILTER (WHERE visibility='private') AS private, count(*) FILTER (WHERE dmca_takedown_flag OR moderation_status='removed') AS removed "
        "FROM parts WHERE owner_id=$1", uid_of(c))
    community = await pool().fetchval(f"SELECT count(*) FROM parts p WHERE p.visibility='public' AND p.owner_id IS NOT NULL AND {LIVE}")
    return {**dict(r), "community": community}


async def _part(pid: int, uid: int, cols: str):
    r = await pool().fetchrow(f"SELECT {cols} FROM parts p WHERE p.id=$2 AND {CAN_SEE}", uid, pid)
    if not r:
        raise HTTPException(404, "Peça não encontrada")
    return r


@router.get("/parts/{pid}")
async def part_get(pid: int, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    return part_row(await _part(pid, uid, PART_COLS + ",p.params,p.img"), uid, True)


@router.get("/parts/{pid}/stl")
async def part_stl(pid: int, c=Depends(core.need("builder"))):
    r = await _part(pid, uid_of(c), "p.stl,p.name")
    if r["stl"] is None:
        raise HTTPException(404, "Esta peça é gerada no navegador a partir dos parâmetros")
    fn = re.sub(r"[^A-Za-z0-9_-]+", "-", r["name"]).strip("-") or "peca"
    return Response(bytes(r["stl"]), media_type="model/stl", headers={"Content-Disposition": f'attachment; filename="{fn}.stl"'})


@router.patch("/parts/{pid}", status_code=204)
async def part_patch(pid: int, b: PartPatch, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    if b.visibility not in (None, "private", "public"):
        raise HTTPException(400, "Visibilidade inválida")
    if b.params is not None:
        kind = await pool().fetchval("SELECT kind FROM parts WHERE id=$1 AND owner_id=$2", pid, uid)
        if kind is None:
            raise HTTPException(404, "Peça não encontrada")
        if kind != "articulated":
            raise HTTPException(400, "Só peças articuladas podem ser ajustadas por aqui")
        if b.preview is not None and not DATAURL.match(b.preview):
            raise HTTPException(400, "Prévia inválida (use PNG ou JPEG)")
        params = json.dumps(clean_articulated(b.params), ensure_ascii=False)
        if len(params) > 200_000:
            raise HTTPException(413, "Rotinas grandes demais")
        await pool().execute(
            "UPDATE parts SET params=$3::jsonb,preview=COALESCE($4,preview),size_mm=COALESCE($5::jsonb,size_mm),grams=COALESCE($6,grams),updated_at=now() "
            "WHERE id=$1 AND owner_id=$2", pid, uid, params, b.preview,
            json.dumps([round(float(x), 2) for x in b.size_mm]) if b.size_mm else None, b.grams)
    r = await pool().execute(
        "UPDATE parts SET name=COALESCE($3,name),descr=COALESCE($4,descr),visibility=COALESCE($5,visibility),updated_at=now() "
        "WHERE id=$1 AND owner_id=$2", pid, uid, core.txt(b.name, 60) if b.name else None,
        core.txt(b.descr, 600) if b.descr is not None else None, b.visibility)
    if r.endswith(" 0"):
        raise HTTPException(404, "Peça não encontrada")


@router.delete("/parts/{pid}", status_code=204)
async def part_del(pid: int, c=Depends(core.need("builder"))):
    if await pool().fetchval("SELECT 1 FROM print_orders WHERE part_id=$1 AND status = ANY($2::text[])", pid, list(OPEN)):
        raise HTTPException(409, "Esta peça está em pedidos em andamento")
    await pool().execute("DELETE FROM parts WHERE id=$1 AND owner_id=$2", pid, uid_of(c))


# peças de fábrica (acervo blinknbrick): geradas no navegador a partir dos parâmetros (frontend/assets/mesh.js)
SYSTEM_PARTS = [
    {"key": "slope_window_2x2", "name": "Rampa 2×2 com janela (Encaixe Padrão 8mm)", "kind": "slope_window", "size": [15.8, 15.8, 9.6], "grams": 0.6,
     "descr": "Rampa 2×2 oca, com janela emoldurada e estrela de retenção própria por baixo; chanfro de base para impressão. "
              "Imprima com a base na mesa; a folga do contorno é ajustável."},
    {"key": "hinge_plate_1x2_2x2", "name": "Placa articulada 1×2 + 2×2 (Encaixe Padrão 8mm)", "kind": "hinge_plate", "size": [31.6, 15.8, 5.6], "grams": 1.0,
     "descr": "Articulação impressa já montada (print-in-place): placas 1×2 e 2×2 de desenho próprio unidas por pino com folga. "
              "Imprima deitada, sem suporte; se travar, aumente a folga do pino."},
    {"key": "articulated_robo", "name": "Braço robótico articulado (exemplo)", "kind": "articulated", "size": [103.3, 30.8, 83.4], "grams": 22.0,
     "params": {"model": "robo"},
     "descr": "Exemplo de peça articulada: base giratória, ombro, cotovelo, pulso e garra de dois dedos, ligados por pinos impressos à parte. "
              "Abra em 🎛️ Mover e rotinas para arrastar cada articulação, gravar movimentos e vincular rotinas ao grupo inteiro ou a peças individuais."},
    {"key": "articulated_boneco", "name": "Boneco articulado (exemplo)", "kind": "articulated", "size": [38.1, 28.9, 80.7], "grams": 12.0,
     "params": {"model": "boneco"},
     "descr": "Exemplo de personagem articulado com as proporções do blinknbrick: cabeça que gira, braços e pernas com pino. "
              "Traz as rotinas Acenar, Andar e Não com a cabeça; mude as cores (inclusive a partir de uma foto) com 🎛️ Mover e rotinas."},
]


async def seed(conn):
    for p in SYSTEM_PARTS:
        await conn.execute(
            "INSERT INTO parts(owner_id,sys_key,name,descr,kind,params,size_mm,grams,visibility) VALUES(NULL,$1,$2,$3,$4,$7::jsonb,$5::jsonb,$6,'public') "
            "ON CONFLICT(sys_key) DO UPDATE SET name=$2,descr=$3,kind=$4,params=$7::jsonb,size_mm=$5::jsonb,grams=$6,updated_at=now()",
            p["key"], p["name"], p["descr"], p["kind"], json.dumps(p["size"]), p["grams"], json.dumps(p.get("params") or {}))


# ---------- créditos ----------
async def balance(conn, uid: int) -> int:
    return int(await conn.fetchval("SELECT COALESCE(sum(amount),0) FROM credit_tx WHERE user_id=$1", uid))


async def add_tx(conn, uid: int, amount: int, kind: str, order_id=None, ref=None, note="") -> bool:
    r = await conn.execute("INSERT INTO credit_tx(user_id,amount,kind,order_id,ref,note) VALUES($1,$2,$3,$4,$5,$6) "
                           "ON CONFLICT(ref) DO NOTHING", uid, amount, kind, order_id, ref, note[:200])
    return r.endswith(" 1")


@router.get("/wallet")
async def wallet(c=Depends(core.need("builder"))):
    uid = uid_of(c)
    tx = await pool().fetch("SELECT id,amount,kind,order_id,note,created_at FROM credit_tx WHERE user_id=$1 ORDER BY id DESC LIMIT 60", uid)
    held = await pool().fetchval("SELECT COALESCE(sum(price),0) FROM print_orders WHERE requester_id=$1 AND status = ANY($2::text[])", uid, list(ACTIVE))
    incoming = await pool().fetchval("SELECT COALESCE(sum(price),0) FROM print_orders WHERE printer_uid=$1 AND status = ANY($2::text[])", uid, list(ACTIVE))
    return {"balance": await balance(pool(), uid), "held": int(held), "incoming": int(incoming), "tx": [dict(r) for r in tx],
            "packs": list(PACKS.values()), "currency": CURRENCY, "provider": PROVIDER if pay_ready() else None,
            "stripe": PROVIDER == "stripe" and pay_ready()}


def pay_ready() -> bool:
    return bool(STRIPE_KEY and STRIPE_PK) if PROVIDER == "stripe" else bool(MP_TOKEN) if PROVIDER == "mercadopago" else False


class CheckoutIn(BaseModel):
    pack: str


class StripeError(HTTPException):
    def __init__(self, err: dict, status: int):
        super().__init__(502, "Falha no Stripe: " + str(err.get("message", status))[:200])
        self.err = err


async def stripe(method: str, path: str, data: dict | None = None) -> dict:
    if not STRIPE_KEY:
        raise HTTPException(503, "Compra de créditos não configurada (STRIPE_SECRET_KEY)")
    async with httpx.AsyncClient(timeout=20) as cl:
        r = await cl.request(method, "https://api.stripe.com/v1" + path, data=data, auth=(STRIPE_KEY, ""),
                             headers={"Stripe-Version": STRIPE_VERSION})
    if r.status_code >= 400:
        try:
            err = r.json().get("error", {}) or {}
        except ValueError:
            err = {}
        raise StripeError(err, r.status_code)
    return r.json()


def missing_pmc(e: StripeError) -> bool:
    return e.err.get("param") == "payment_method_configuration" or "No such payment_method_configuration" in str(e.err.get("message", ""))


async def session_with_pmc(params: dict) -> dict:
    """Cria a sessão com a configuração de métodos; se ela não existir nesta conta, repete sem ela (como o APPET)."""
    global PMC
    if not PMC:
        return await stripe("POST", "/checkout/sessions", params)
    try:
        return await stripe("POST", "/checkout/sessions", {**params, "payment_method_configuration": PMC})
    except StripeError as e:
        if not missing_pmc(e):
            raise
        modo = "TEST" if _TEST_KEY else "LIVE"
        await errlog.record("pagamento", f"payment_method_configuration {PMC} não existe nesta conta Stripe; usando os métodos padrão. "
                                         f"Corrija STRIPE_PMC_{modo} no .env (mesmo valor do APPET).", status=None, path="/api/wallet/checkout")
        PMC = ""  # não tenta de novo até reiniciar
        return await stripe("POST", "/checkout/sessions", params)


@router.post("/wallet/checkout")
async def checkout(b: CheckoutIn, request: Request, c=Depends(core.need("builder"))):
    """Mesmos parâmetros do APPET (Checkout Studio): formulário embutido do Stripe ou link do Mercado Pago."""
    p = PACKS.get(b.pack)
    if not p:
        raise HTTPException(400, "Pacote inválido")
    if not pay_ready():
        raise HTTPException(503, "Compra de créditos não configurada neste servidor")
    base = PUBLIC_URL or str(request.base_url).rstrip("/")
    uid, name = uid_of(c), f"{p['credits']} créditos blinknbrick"
    if PROVIDER == "mercadopago":
        ref = f"bnb:{uid}:{p['credits']}:{secrets.token_hex(4)}"
        async with httpx.AsyncClient(timeout=20) as cl:
            r = await cl.post("https://api.mercadopago.com/checkout/preferences", headers={"Authorization": f"Bearer {MP_TOKEN}"}, json={
                "items": [{"title": name, "quantity": 1, "unit_price": p["cents"] / 100, "currency_id": CURRENCY.upper()}],
                "external_reference": ref, "metadata": {"app": APP_TAG, "user_id": uid, "credits": p["credits"]},
                "back_urls": {k: base + "/?mp=" + k for k in ("success", "failure", "pending")}, "auto_return": "approved",
                "notification_url": base + "/api/wallet/webhook/mercadopago"})
        if r.status_code >= 400:
            raise HTTPException(502, f"Falha no Mercado Pago: HTTP {r.status_code} {r.text[:300]}")
        return {"provider": "mercadopago", "url": r.json()["init_point"]}
    s = await session_with_pmc({
        "ui_mode": "form", "mode": "payment",
        "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": CURRENCY,
        "line_items[0][price_data][unit_amount]": str(p["cents"]), "line_items[0][price_data][product_data][name]": name,
        "billing_address_collection": "auto", "phone_number_collection[enabled]": "false",
        "automatic_tax[enabled]": "false", "submit_type": "auto", "integration_identifier": "custom_embedded_web_0001",
        "return_url": base + "/#wallet=ok", "client_reference_id": f"{APP_TAG}-{uid}",
        "metadata[app]": APP_TAG, "metadata[user_id]": str(uid), "metadata[credits]": str(p["credits"]),
        "expires_at": str(int(time.time()) + 23 * 3600)})
    return {"provider": "stripe", "id": s["id"], "client_secret": s["client_secret"], "publishable_key": STRIPE_PK}


async def credit_session(s: dict) -> int | None:
    """Credita uma sessão de checkout paga (idempotente: ref única por sessão)."""
    md = s.get("metadata") or {}
    if md.get("app") != APP_TAG:  # pagamento do APPET (mesma conta Stripe): não é daqui
        return None
    if s.get("payment_status") not in ("paid", "no_payment_required") or not str(md.get("user_id", "")).isdigit() or not str(md.get("credits", "")).isdigit():
        return None
    uid, cr = int(md["user_id"]), int(md["credits"])
    if not await pool().fetchval("SELECT 1 FROM users WHERE id=$1", uid):
        return None
    await add_tx(pool(), uid, cr, "purchase", ref="stripe:" + s["id"], note=f"Compra de {cr} créditos")
    return uid


class ConfirmIn(BaseModel):
    session_id: str = Field(max_length=200, pattern=r"^cs_[A-Za-z0-9_]+$")


@router.post("/wallet/confirm")
async def confirm(b: ConfirmIn, c=Depends(core.need("builder"))):
    """Volta do checkout: confere a sessão direto no Stripe (não depende do webhook ter chegado)."""
    s = await stripe("GET", "/checkout/sessions/" + b.session_id)
    md = s.get("metadata") or {}
    if md.get("app") != APP_TAG or str(md.get("user_id")) != str(uid_of(c)):
        raise HTTPException(403, "Esta compra é de outra conta")
    ok = await credit_session(s)
    return {"paid": bool(ok), "status": s.get("status"), "balance": await balance(pool(), uid_of(c))}


def stripe_sig_ok(payload: bytes, header: str, secret: str, now: float | None = None, tolerance=300) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
    sigs = [p.split("=", 1)[1] for p in header.split(",") if p.startswith("v1=")]
    try:
        t = int(parts.get("t", ""))
    except ValueError:
        return False
    if abs((now or time.time()) - t) > tolerance:
        return False
    want = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(want, s) for s in sigs)


@router.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    if not STRIPE_WHSECS:
        raise HTTPException(503, "Webhook não configurado")
    payload = await request.body()
    sig = request.headers.get("stripe-signature", "")
    if not any(stripe_sig_ok(payload, sig, sec) for sec in STRIPE_WHSECS):
        raise HTTPException(400, "Assinatura inválida")
    ev = json.loads(payload)
    if ev.get("type") in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        await credit_session(ev["data"]["object"])
    return {"ok": True}


# ---------- Mercado Pago (alternativa, PAYMENT_PROVIDER=mercadopago) ----------
async def mp_payment(pid: str) -> dict:
    async with httpx.AsyncClient(timeout=20) as cl:
        r = await cl.get(f"https://api.mercadopago.com/v1/payments/{pid}", headers={"Authorization": f"Bearer {MP_TOKEN}"})
    return r.json() if r.status_code == 200 else {}


async def credit_mp(pay: dict) -> int | None:
    """Pagamento aprovado e com a referência deste app; o valor tem de bater com o pacote (nunca confia no navegador)."""
    m = re.match(r"^bnb:(\d+):(\d+):[0-9a-f]+$", str(pay.get("external_reference", "")))
    if pay.get("status") != "approved" or not m:
        return None
    uid, cr = int(m[1]), int(m[2])
    pk = PACKS.get(str(cr))
    if not pk or round(float(pay.get("transaction_amount") or 0) * 100) != pk["cents"]:
        return None
    if not await pool().fetchval("SELECT 1 FROM users WHERE id=$1", uid):
        return None
    await add_tx(pool(), uid, cr, "purchase", ref=f"mp:{pay.get('id')}", note=f"Compra de {cr} créditos")
    return uid


@router.post("/wallet/webhook/mercadopago")
async def mp_webhook(request: Request):
    if not MP_TOKEN:
        raise HTTPException(503, "Mercado Pago não configurado")
    q = request.query_params
    try:
        body = await request.json()
    except Exception:
        body = {}
    pid = q.get("data.id") or q.get("id") or str((body.get("data") or {}).get("id") or "")
    if (q.get("type") or q.get("topic") or body.get("type")) == "payment" and pid.isdigit():
        await credit_mp(await mp_payment(pid))  # consulta o pagamento direto no Mercado Pago
    return {"ok": True}


class MpConfirmIn(BaseModel):
    payment_id: str = Field(max_length=30, pattern=r"^\d+$")


@router.post("/wallet/confirm-mp")
async def mp_confirm(b: MpConfirmIn, c=Depends(core.need("builder"))):
    if not MP_TOKEN:
        raise HTTPException(503, "Mercado Pago não configurado")
    pay = await mp_payment(b.payment_id)
    m = re.match(r"^bnb:(\d+):", str(pay.get("external_reference", "")))
    if not m or int(m[1]) != uid_of(c):
        raise HTTPException(403, "Esta compra é de outra conta")
    ok = await credit_mp(pay)
    return {"paid": bool(ok), "balance": await balance(pool(), uid_of(c))}


class GrantIn(BaseModel):
    email: str = Field(max_length=200)
    amount: int = Field(ge=-1_000_000, le=1_000_000)
    note: str = Field("", max_length=200)


@router.post("/admin/credits", status_code=201)
async def admin_credits(b: GrantIn, c=Depends(core.need("admin"))):
    uid = await pool().fetchval("SELECT id FROM users WHERE email=$1", b.email.lower().strip())
    if not uid:
        raise HTTPException(404, "Usuário não encontrado")
    if b.amount == 0:
        raise HTTPException(400, "Informe um valor")
    await add_tx(pool(), uid, b.amount, "admin", note=core.txt(b.note, 200) or "Ajuste do administrador")
    return {"balance": await balance(pool(), uid)}


# ---------- pedidos de impressão ----------
class OrderIn(BaseModel):
    printer_uid: int
    printer_id: int | None = None
    part_id: int
    qty: int = Field(1, ge=1, le=100)
    material: str = Field("", max_length=30)
    color: str = Field("", max_length=30)
    notes: str = Field("", max_length=800)
    delivery: str = "retirada"


class QuoteIn(BaseModel):
    price: int = Field(ge=1, le=1_000_000)
    eta_days: int = Field(1, ge=0, le=120)
    note: str = Field("", max_length=400)


class StatusIn(BaseModel):
    status: str


class CodeIn(BaseModel):
    code: str = Field(max_length=40)


class MsgIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


ORDER_SQL = ("SELECT o.*, " + NAME_SQL.format("o.requester_id") + " AS requester_name, " + NAME_SQL.format("o.printer_uid") +
             " AS printer_name, (SELECT model FROM printers WHERE id=o.printer_id) AS printer_model, "
             "(SELECT preview FROM parts WHERE id=o.part_id) AS preview, (SELECT city FROM makers WHERE user_id=o.printer_uid) AS printer_city "
             "FROM print_orders o ")


def order_out(r, uid: int) -> dict:
    role = "printer" if r["printer_uid"] == uid else "requester"
    d = {k: r[k] for k in ("id", "status", "part_id", "part_name", "qty", "material", "color", "notes", "delivery", "price",
                           "eta_days", "quote_note", "created_at", "updated_at", "delivered_at", "requester_name",
                           "printer_name", "printer_model", "printer_city", "preview", "printer_uid")}
    d["role"] = role
    # o código da entrega só aparece para quem vai receber a peça, enquanto ela não foi entregue
    d["code"] = r["code"] if role == "requester" and r["status"] in ACTIVE else None
    return d


@router.post("/orders", status_code=201)
async def order_add(b: OrderIn, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    if b.printer_uid == uid:
        raise HTTPException(400, "Você não pode pedir impressão para você mesmo")
    if b.delivery not in DELIVERY:
        raise HTTPException(400, "Forma de entrega inválida")
    m = await pool().fetchrow("SELECT is_printer,accepting FROM makers WHERE user_id=$1", b.printer_uid)
    if not m or not m["is_printer"] or not m["accepting"]:
        raise HTTPException(404, "Este impressor não está recebendo pedidos")
    if b.printer_id is not None and not await pool().fetchval(
            "SELECT 1 FROM printers WHERE id=$1 AND user_id=$2 AND active", b.printer_id, b.printer_uid):
        raise HTTPException(404, "Impressora não encontrada")
    part = await pool().fetchrow(f"SELECT p.id,p.name FROM parts p WHERE p.id=$2 AND (p.owner_id=$1 OR p.visibility='public') AND {LIVE}", uid, b.part_id)
    if not part:
        raise HTTPException(404, "Peça não encontrada")
    if await pool().fetchval("SELECT count(*) FROM print_orders WHERE requester_id=$1 AND status IN ('requested','quoted')", uid) >= MAX_OPEN_REQ:
        raise HTTPException(429, "Muitos pedidos aguardando resposta")
    oid = await pool().fetchval(
        "INSERT INTO print_orders(requester_id,printer_uid,printer_id,part_id,part_name,qty,material,color,notes,delivery) "
        "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id", uid, b.printer_uid, b.printer_id, part["id"], part["name"], b.qty,
        core.txt(b.material, 30), core.txt(b.color, 30), core.txt(b.notes, 800), b.delivery)
    return {"id": oid}


@router.get("/orders")
async def orders(role: str = "requester", c=Depends(core.need("builder"))):
    uid = uid_of(c)
    col = {"requester": "requester_id", "printer": "printer_uid"}.get(role)
    if not col:
        raise HTTPException(400, "Filtro inválido")
    return [order_out(r, uid) for r in await pool().fetch(ORDER_SQL + f"WHERE o.{col}=$1 ORDER BY o.id DESC LIMIT 200", uid)]


async def _order(conn, oid: int, uid: int, lock=False):
    r = await conn.fetchrow("SELECT * FROM print_orders WHERE id=$1 AND (requester_id=$2 OR printer_uid=$2)" + (" FOR UPDATE" if lock else ""), oid, uid)
    if not r:
        raise HTTPException(404, "Pedido não encontrado")
    return r


@router.get("/orders/{oid}")
async def order_get(oid: int, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    r = await pool().fetchrow(ORDER_SQL + "WHERE o.id=$1 AND (o.requester_id=$2 OR o.printer_uid=$2)", oid, uid)
    if not r:
        raise HTTPException(404, "Pedido não encontrado")
    return order_out(r, uid)


def _need_status(r, *ok):
    if r["status"] not in ok:
        raise HTTPException(409, "Não é possível nesta etapa do pedido")


@router.post("/orders/{oid}/quote", status_code=204)
async def order_quote(oid: int, b: QuoteIn, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    async with pool().acquire() as conn, conn.transaction():
        r = await _order(conn, oid, uid, True)
        if r["printer_uid"] != uid:
            raise HTTPException(403, "Só o impressor faz o orçamento")
        _need_status(r, "requested", "quoted")
        await conn.execute("UPDATE print_orders SET status='quoted',price=$2,eta_days=$3,quote_note=$4,updated_at=now() WHERE id=$1",
                           oid, b.price, b.eta_days, core.txt(b.note, 400))


@router.post("/orders/{oid}/decline", status_code=204)
async def order_decline(oid: int, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    async with pool().acquire() as conn, conn.transaction():
        r = await _order(conn, oid, uid, True)
        if r["printer_uid"] != uid:
            raise HTTPException(403, "Só o impressor pode recusar")
        _need_status(r, "requested", "quoted")
        await conn.execute("UPDATE print_orders SET status='declined',updated_at=now() WHERE id=$1", oid)


@router.post("/orders/{oid}/accept")
async def order_accept(oid: int, c=Depends(core.need("builder"))):
    """Solicitante aceita o orçamento: o valor sai do saldo e fica reservado até a entrega."""
    uid = uid_of(c)
    async with pool().acquire() as conn, conn.transaction():
        await conn.execute("SELECT 1 FROM users WHERE id=$1 FOR UPDATE", uid)  # serializa operações de saldo deste usuário
        r = await _order(conn, oid, uid, True)
        if r["requester_id"] != uid:
            raise HTTPException(403, "Só quem pediu pode aceitar o orçamento")
        _need_status(r, "quoted")
        if await balance(conn, uid) < r["price"]:
            raise HTTPException(402, "Saldo insuficiente: compre créditos na Carteira")
        code = "".join(secrets.choice(CODE_ABC) for _ in range(8))
        await add_tx(conn, uid, -r["price"], "hold", oid, note=f"Reserva do pedido #{oid}")
        await conn.execute("UPDATE print_orders SET status='accepted',code=$2,updated_at=now() WHERE id=$1", oid, code)
    return {"code": code}


@router.post("/orders/{oid}/cancel", status_code=204)
async def order_cancel(oid: int, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    async with pool().acquire() as conn, conn.transaction():
        r = await _order(conn, oid, uid, True)
        if r["requester_id"] == uid:
            _need_status(r, "requested", "quoted", "accepted")  # depois de começar a imprimir, só o impressor cancela
        else:
            _need_status(r, "accepted", "printing", "ready")
        if r["status"] in ACTIVE and r["requester_id"]:
            await add_tx(conn, r["requester_id"], r["price"], "refund", oid, note=f"Devolução do pedido #{oid}")
        await conn.execute("UPDATE print_orders SET status='cancelled',code=NULL,updated_at=now() WHERE id=$1", oid)


@router.post("/orders/{oid}/status", status_code=204)
async def order_status(oid: int, b: StatusIn, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    prev = {"printing": ("accepted",), "ready": ("accepted", "printing")}.get(b.status)
    if not prev:
        raise HTTPException(400, "Status inválido")
    async with pool().acquire() as conn, conn.transaction():
        r = await _order(conn, oid, uid, True)
        if r["printer_uid"] != uid:
            raise HTTPException(403, "Só o impressor atualiza a produção")
        _need_status(r, *prev)
        await conn.execute("UPDATE print_orders SET status=$2,updated_at=now() WHERE id=$1", oid, b.status)


@router.post("/orders/{oid}/deliver")
async def order_deliver(oid: int, b: CodeIn, c=Depends(core.need("builder"))):
    """O impressor lê o QR (ou digita o código) de quem recebeu: o pedido é entregue e os créditos são liberados."""
    uid = uid_of(c)
    code = re.sub(r"[^A-Z0-9]", "", b.code.upper())
    async with pool().acquire() as conn, conn.transaction():
        r = await _order(conn, oid, uid, True)
        if r["printer_uid"] != uid:
            raise HTTPException(403, "Só o impressor deste pedido confirma a entrega")
        if r["status"] == "delivered":
            return {"ok": True, "credited": 0, "already": True}
        _need_status(r, *ACTIVE)
        if r["code_tries"] >= 10:
            raise HTTPException(429, "Muitas tentativas erradas: o código deste pedido foi bloqueado. Fale com o suporte.")
        if not r["code"] or not hmac.compare_digest(code, r["code"]):
            await conn.execute("UPDATE print_orders SET code_tries=code_tries+1 WHERE id=$1", oid)
            ok = False
        else:
            await conn.execute("UPDATE print_orders SET status='delivered',delivered_at=now(),updated_at=now() WHERE id=$1", oid)
            await add_tx(conn, uid, r["price"], "earn", oid, note=f"Impressão entregue (pedido #{oid})")
            ok = True
    if not ok:  # fora da transação, para a tentativa errada ficar gravada
        raise HTTPException(400, "Código não confere com este pedido")
    return {"ok": True, "credited": r["price"]}


@router.get("/orders/{oid}/messages")
async def order_msgs(oid: int, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    await _order(pool(), oid, uid)
    rows = await pool().fetch(f"SELECT m.id,m.body,m.created_at,(m.user_id=$2) AS mine,{NAME_SQL.format('m.user_id')} AS author "
                              "FROM order_msgs m WHERE m.order_id=$1 ORDER BY m.id LIMIT 500", oid, uid)
    return [dict(r) for r in rows]


@router.post("/orders/{oid}/messages", status_code=201)
async def order_msg_add(oid: int, b: MsgIn, c=Depends(core.need("builder"))):
    uid = uid_of(c)
    await _order(pool(), oid, uid)
    if await pool().fetchval("SELECT count(*) FROM order_msgs WHERE order_id=$1", oid) >= 500:
        raise HTTPException(429, "Limite de mensagens deste pedido")
    body = core.txt(b.body, 1000)
    if not body:
        raise HTTPException(400, "Mensagem vazia")
    await pool().execute("INSERT INTO order_msgs(order_id,user_id,body) VALUES($1,$2,$3)", oid, uid, body)
    return {"ok": True}


# ---------- LGPD ----------
async def active_orders(uid: int) -> int:
    return int(await pool().fetchval(
        "SELECT count(*) FROM print_orders WHERE (requester_id=$1 OR printer_uid=$1) AND status = ANY($2::text[])", uid, list(ACTIVE)))


async def export(uid: int) -> dict:
    m = await pool().fetchrow("SELECT * FROM makers WHERE user_id=$1", uid)
    parts = await pool().fetch("SELECT id,name,descr,kind,params,visibility,size_mm,grams,created_at,(stl IS NOT NULL) AS has_stl FROM parts WHERE owner_id=$1", uid)
    ords = await pool().fetch("SELECT * FROM print_orders WHERE requester_id=$1 OR printer_uid=$1 ORDER BY id", uid)
    msgs = await pool().fetch("SELECT order_id,body,created_at FROM order_msgs WHERE user_id=$1 ORDER BY id", uid)
    tx = await pool().fetch("SELECT amount,kind,order_id,note,created_at FROM credit_tx WHERE user_id=$1 ORDER BY id", uid)
    return {"maker": ({**dict(m), "delivery": json.loads(m["delivery"])} if m else None), "printers": await my_printers(uid),
            "parts": [{**dict(p), "params": json.loads(p["params"]), "size_mm": json.loads(p["size_mm"]) if p["size_mm"] else None} for p in parts],
            "print_orders": [{k: v for k, v in dict(o).items() if k not in ("code", "code_tries")} for o in ords],
            "order_messages": [dict(x) for x in msgs], "credit_transactions": [dict(x) for x in tx]}
