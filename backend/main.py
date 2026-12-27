"""blinknbrick API — auth (RBAC), dados do usuário (LGPD), relay WebSocket do chat e tokens de vídeo (Agora.io)."""
import asyncio, datetime as dt, json, os, re
from typing import Annotated
from contextlib import asynccontextmanager

import asyncpg, jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Body, Depends, FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from pydantic import BaseModel, EmailStr, Field

import agora, errlog

VERSION = os.getenv("APP_VERSION", "0.12.0-alpha")
TERMS_VERSION = "2026-12-25"  # muda quando os Termos/Política mudam (igual a LEGAL.TERMS_V em frontend/assets/legal.js)
JWT_SECRET = os.environ["JWT_SECRET"]
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "").lower()
LEGAL_CONTACT = os.getenv("LEGAL_CONTACT", "").strip() or ADMIN_EMAIL
ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "")
AGORA_APP_ID = os.getenv("AGORA_APP_ID", "").strip()
AGORA_CERT = os.getenv("AGORA_APP_CERTIFICATE", "").strip()
VIDEO_TTL = 3600        # validade do token de vídeo (s); o front renova antes de expirar
ROOM_RE = re.compile(r"^[A-Za-z0-9-]{1,40}$")
RANK = {"viewer": 1, "builder": 2, "admin": 3}
MAX_FRIENDSHIPS = 100   # por usuário (pedidos + amigos), contra spam
MAX_INBOX = 30          # projetos pendentes por destinatário
KINDS = {"projects", "graph", "agenda"}
MAX_PUBLISHED = 30      # projetos publicados na comunidade por usuário
VIS = {"public", "friends"}
ph = PasswordHasher()
pool: asyncpg.Pool

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'builder', consent_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS user_data(
  user_id INT REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, body JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(user_id, kind));
CREATE TABLE IF NOT EXISTS friendships(
  requester INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending', created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY(requester, addressee), CHECK(requester <> addressee));
CREATE TABLE IF NOT EXISTS shared_projects(
  id SERIAL PRIMARY KEY, from_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  body JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS profiles(
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '', interests JSONB NOT NULL DEFAULT '[]', avatar JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS published_projects(
  id SERIAL PRIMARY KEY, owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_id TEXT NOT NULL, name TEXT NOT NULL, emo TEXT NOT NULL DEFAULT '🧱', descr TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','friends')),
  bricks INT NOT NULL, body JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(), UNIQUE(owner_id, local_id));
CREATE TABLE IF NOT EXISTS votes(
  project_id INT NOT NULL REFERENCES published_projects(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(project_id, user_id));
CREATE INDEX IF NOT EXISTS votes_project ON votes(project_id);
-- conteúdo gerado por usuários: moderação e Notice & Takedown (diretrizes de PI, item 5)
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_version TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_at TIMESTAMPTZ;
ALTER TABLE published_projects ADD COLUMN IF NOT EXISTS is_public BOOLEAN GENERATED ALWAYS AS (visibility='public') STORED;
ALTER TABLE published_projects ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE published_projects ADD COLUMN IF NOT EXISTS dmca_takedown_flag BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE published_projects ADD COLUMN IF NOT EXISTS takedown_reason TEXT;
ALTER TABLE published_projects ADD COLUMN IF NOT EXISTS takedown_at TIMESTAMPTZ;
"""


@asynccontextmanager
async def lifespan(_):
    global pool
    pool = await asyncpg.create_pool(os.environ["DATABASE_URL"], min_size=1, max_size=5)
    errlog.POOL = pool
    async with pool.acquire() as c:
        await c.execute(SCHEMA)
        await c.execute(errlog.SCHEMA)
        await c.execute(market.SCHEMA)
        await market.seed(c)
        await catalog.setup(c)
    yield
    await pool.close()


app = FastAPI(title="blinknbrick api", version=VERSION, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
api = APIRouter(prefix="/api")


# ---------- Erros: o usuário vê só um código; o detalhe vai para o registro do administrador ----------
def _uid(request: Request):
    try:
        return int(jwt.decode((request.headers.get("authorization") or "").removeprefix("Bearer "), JWT_SECRET, ["HS256"])["sub"])
    except Exception:
        return None


async def _record(request: Request, message, detail="", status=500, source="api"):
    return await errlog.record(source, message, detail, status, request.method, request.url.path, _uid(request),
                               request.headers.get("user-agent", ""))


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    if exc.status_code < 500:  # erros do pedido (validação, permissão, não encontrado): a mensagem é para o usuário
        return JSONResponse({"detail": exc.detail}, exc.status_code, headers=getattr(exc, "headers", None))
    c = await _record(request, exc.detail, status=exc.status_code)
    return JSONResponse({"detail": errlog.user_detail(c), "code": c}, exc.status_code)


@app.exception_handler(Exception)
async def crash(request: Request, exc: Exception):
    msg, tb = errlog.exc_text(exc)
    c = await _record(request, msg, tb)
    return JSONResponse({"detail": errlog.user_detail(c), "code": c}, 500)


def make_token(uid: int, role: str, email: str) -> str:
    exp = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=12)
    return jwt.encode({"sub": str(uid), "role": role, "name": email.split("@")[0], "exp": exp}, JWT_SECRET, "HS256")


def claims(authorization: str = Header("")):
    try:
        return jwt.decode(authorization.removeprefix("Bearer "), JWT_SECRET, ["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Sessão inválida ou expirada")


def need(role: str):
    def dep(c=Depends(claims)):
        if RANK.get(c["role"], 0) < RANK[role]:
            raise HTTPException(403, "Sem permissão")
        return c
    return dep


class Cred(BaseModel):
    email: EmailStr
    password: str
    consent: bool = False
    terms: bool = False


@api.get("/health")
async def health():
    await pool.fetchval("SELECT 1")
    return {"ok": True, "version": VERSION}


@api.get("/legal")  # público: versão do app, versão vigente dos Termos e contato jurídico/LGPD
async def legal():
    return {"version": VERSION, "terms_version": TERMS_VERSION, "contact": LEGAL_CONTACT}


class TermsIn(BaseModel):
    version: str


@api.post("/me/terms")  # registra o aceite da versão vigente (prova de consentimento, LGPD art. 8º §2º)
async def accept_terms(b: TermsIn, c=Depends(need("viewer"))):
    if b.version != TERMS_VERSION:
        raise HTTPException(409, "Os Termos foram atualizados: recarregue a página e leia a versão atual")
    at = await pool.fetchval("UPDATE users SET terms_version=$1, terms_at=now() WHERE id=$2 RETURNING terms_at", TERMS_VERSION, int(c["sub"]))
    return {"terms_version": TERMS_VERSION, "terms_at": at}


@api.post("/auth/register", status_code=201)
async def register(b: Cred):
    if not b.consent:
        raise HTTPException(400, "É necessário aceitar o tratamento de dados (LGPD)")
    if not b.terms:
        raise HTTPException(400, "É necessário aceitar os Termos de Uso e a Política de Privacidade")
    if len(b.password) < 10:
        raise HTTPException(400, "A senha precisa ter ao menos 10 caracteres")
    email = b.email.lower()
    role = "admin" if email == ADMIN_EMAIL else "builder"
    try:
        uid = await pool.fetchval(
            "INSERT INTO users(email,pw_hash,role,consent_at,terms_version,terms_at) VALUES($1,$2,$3,now(),$4,now()) RETURNING id",
            email, ph.hash(b.password), role, TERMS_VERSION)
    except asyncpg.UniqueViolationError:
        raise HTTPException(409, "E-mail já cadastrado")
    return {"token": make_token(uid, role, email), "role": role}


@api.post("/auth/login")
async def login(b: Cred):
    row = await pool.fetchrow("SELECT id,pw_hash,role FROM users WHERE email=$1", b.email.lower())
    try:
        if not row:
            raise VerifyMismatchError()
        ph.verify(row["pw_hash"], b.password)
    except VerifyMismatchError:
        raise HTTPException(401, "E-mail ou senha incorretos")
    return {"token": make_token(row["id"], row["role"], b.email.lower()), "role": row["role"]}


@api.get("/me")
async def me(c=Depends(need("viewer"))):
    r = await pool.fetchrow("SELECT email,role,consent_at,terms_version,terms_at FROM users WHERE id=$1", int(c["sub"]))
    if not r:
        raise HTTPException(401, "Conta não existe mais")
    return dict(r)


# ---------- Perfil e avatar Brick (personagem voxel de desenho próprio) ----------
# Valores aceitos do avatar: o mesmo conjunto de frontend/assets/avatar.js. Qualquer outra coisa volta ao padrão.
AV_SKINS = {"#f1c9a5", "#d9a066", "#a86b3c", "#6b4226", "#9ad0c2"}
AV_COLORS = {"#d01012", "#0055bf", "#f2cd37", "#237841", "#1b2a34", "#f2f3f2", "#9ba19d", "#6b3f1f", "#fe8a18"}
AV_CHOICES = {"hat": {"none", "hair", "mohawk", "cap", "crown"}, "face": {"smile", "grin", "surprised", "smirk"},
              "acc": {"none", "glasses", "cape", "backpack"}, "anim": {"idle", "wave", "walk", "dance"}}
AV_DEFAULT = {"skin": "#f1c9a5", "torso": "#0055bf", "legs": "#1b2a34", "hatc": "#fe8a18",
              "hat": "none", "face": "smile", "acc": "none", "anim": "idle"}
CTRL = re.compile(r"[\x00-\x09\x0b-\x1f\x7f<>]")  # controle e < > (a quebra de linha da bio é mantida)
URL_RE = re.compile(r"^https?://[^\s]+$")


def _pick(v, allowed, default):
    return v if isinstance(v, str) and v in allowed else default  # isinstance: valor não-hashable (lista/dict) não pode virar 500


def clean_avatar(a) -> dict:
    a = a if isinstance(a, dict) else {}
    out = {"skin": _pick(a.get("skin"), AV_SKINS, AV_DEFAULT["skin"])}
    for k in ("torso", "legs", "hatc"):
        out[k] = _pick(a.get(k), AV_COLORS, AV_DEFAULT[k])
    for k, opts in AV_CHOICES.items():
        out[k] = _pick(a.get(k), opts, AV_DEFAULT[k])
    return out


def txt(s: str, n: int) -> str:
    return CTRL.sub("", s).strip()[:n]


def profile_out(r) -> dict:
    if not r:
        return {"display_name": "", "bio": "", "city": "", "website": "", "interests": [], "avatar": dict(AV_DEFAULT)}
    return {"display_name": r["display_name"], "bio": r["bio"], "city": r["city"], "website": r["website"],
            "interests": json.loads(r["interests"]), "avatar": clean_avatar(json.loads(r["avatar"]))}


PROFILE_SQL = "SELECT display_name,bio,city,website,interests,avatar FROM profiles WHERE user_id=$1"


class ProfileIn(BaseModel):
    display_name: str = Field("", max_length=40)
    bio: str = Field("", max_length=280)
    city: str = Field("", max_length=60)
    website: str = Field("", max_length=200)
    interests: list[Annotated[str, Field(max_length=24)]] = Field(default_factory=list, max_length=8)
    avatar: dict = Field(default_factory=dict)


@api.get("/me/profile")
async def get_profile(c=Depends(need("viewer"))):
    return profile_out(await pool.fetchrow(PROFILE_SQL, int(c["sub"])))


@api.put("/me/profile")
async def put_profile(b: ProfileIn, c=Depends(need("viewer"))):
    site = txt(b.website, 200)
    if site and not URL_RE.match(site):
        raise HTTPException(400, "Site inválido: use um endereço que comece com http:// ou https://")
    out = {"display_name": txt(b.display_name, 40), "bio": txt(b.bio, 280), "city": txt(b.city, 60), "website": site,
           "interests": list(dict.fromkeys(i for i in (txt(x, 24) for x in b.interests) if i)),
           "avatar": clean_avatar(b.avatar)}
    try:
        await pool.execute(
            "INSERT INTO profiles(user_id,display_name,bio,city,website,interests,avatar) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) "
            "ON CONFLICT(user_id) DO UPDATE SET display_name=$2, bio=$3, city=$4, website=$5, interests=$6::jsonb, avatar=$7::jsonb, updated_at=now()",
            int(c["sub"]), out["display_name"], out["bio"], out["city"], out["website"],
            json.dumps(out["interests"], ensure_ascii=False), json.dumps(out["avatar"]))
    except asyncpg.ForeignKeyViolationError:  # token ainda válido, mas a conta já foi apagada
        raise HTTPException(401, "Conta não existe mais")
    return out


@api.get("/me/export")  # LGPD: portabilidade
async def export(c=Depends(need("viewer"))):
    uid = int(c["sub"])
    u = await pool.fetchrow("SELECT email,role,consent_at,terms_version,terms_at,created_at FROM users WHERE id=$1", uid)
    d = await pool.fetch("SELECT kind,body,updated_at FROM user_data WHERE user_id=$1", uid)
    fr = await pool.fetch(
        "SELECT u.email, f.status, f.created_at FROM friendships f "
        "JOIN users u ON u.id = CASE WHEN f.requester=$1 THEN f.addressee ELSE f.requester END "
        "WHERE f.requester=$1 OR f.addressee=$1", uid)
    inbox = await pool.fetch(
        "SELECT u.email AS sender, s.name, s.body, s.created_at FROM shared_projects s "
        "JOIN users u ON u.id=s.from_id WHERE s.to_id=$1", uid)
    prof = profile_out(await pool.fetchrow(PROFILE_SQL, uid))
    pubs = await pool.fetch("SELECT name, visibility, bricks, body, created_at FROM published_projects WHERE owner_id=$1", uid)
    cast = await pool.fetchval("SELECT count(*) FROM votes WHERE user_id=$1", uid)
    return {"user": dict(u), "profile": prof, "rede_3d": await market.export(uid), "montagem": await catalog.export(uid),
            "published_projects": [{**dict(x), "body": json.loads(x["body"])} for x in pubs], "votes_cast": cast, "data": [{"kind": x["kind"], "body": json.loads(x["body"]), "updated_at": x["updated_at"]} for x in d],
            "friends": [dict(x) for x in fr],
            "received_projects": [{**dict(x), "body": json.loads(x["body"])} for x in inbox]}


@api.delete("/me", status_code=204)  # LGPD: eliminação
async def erase(c=Depends(need("viewer"))):
    if await market.active_orders(int(c["sub"])):
        raise HTTPException(409, "Há pedidos de impressão em andamento: conclua ou cancele antes de excluir a conta")
    await pool.execute("DELETE FROM users WHERE id=$1", int(c["sub"]))


@api.get("/data/{kind}")
async def get_data(kind: str, c=Depends(need("builder"))):
    if kind not in KINDS:
        raise HTTPException(404)
    v = await pool.fetchval("SELECT body FROM user_data WHERE user_id=$1 AND kind=$2", int(c["sub"]), kind)
    return json.loads(v) if v else None


@api.put("/data/{kind}", status_code=204)
async def put_data(kind: str, body: dict | list = Body(...), c=Depends(need("builder"))):
    raw = json.dumps(body)
    if kind not in KINDS:
        raise HTTPException(404)
    if len(raw) > 1_000_000:
        raise HTTPException(413, "Dados grandes demais")
    await pool.execute(
        "INSERT INTO user_data(user_id,kind,body) VALUES($1,$2,$3::jsonb) "
        "ON CONFLICT(user_id,kind) DO UPDATE SET body=$3::jsonb, updated_at=now()", int(c["sub"]), kind, raw)


# ---------- Amigos e envio de projetos (.BnBrick) ----------
class FriendReq(BaseModel):
    email: EmailStr


class ShareReq(BaseModel):
    to: int
    project: dict


@api.get("/friends")
async def friends(c=Depends(need("builder"))):
    uid = int(c["sub"])
    rows = await pool.fetch(
        "SELECT u.id, u.email, f.status, (f.requester=$1) AS outgoing FROM friendships f "
        "JOIN users u ON u.id = CASE WHEN f.requester=$1 THEN f.addressee ELSE f.requester END "
        "WHERE f.requester=$1 OR f.addressee=$1 ORDER BY u.email", uid)
    return [dict(r) for r in rows]


@api.post("/friends", status_code=202)
async def add_friend(b: FriendReq, c=Depends(need("builder"))):
    # resposta sempre igual: não revela se o e-mail tem conta (evita enumeração de usuários)
    uid = int(c["sub"])
    if await pool.fetchval("SELECT count(*) FROM friendships WHERE requester=$1 OR addressee=$1", uid) >= MAX_FRIENDSHIPS:
        raise HTTPException(429, "Limite de amigos/pedidos atingido")
    oid = await pool.fetchval("SELECT id FROM users WHERE email=$1", b.email.lower())
    if oid and oid != uid:
        if await pool.fetchval(
                "SELECT 1 FROM friendships WHERE (requester=$1 AND addressee=$2) OR (requester=$2 AND addressee=$1)", uid, oid):
            # a outra pessoa já tinha me pedido: adicionar de volta equivale a aceitar
            await pool.execute(
                "UPDATE friendships SET status='accepted' WHERE requester=$2 AND addressee=$1 AND status='pending'", uid, oid)
        else:
            await pool.execute("INSERT INTO friendships(requester,addressee) VALUES($1,$2) ON CONFLICT DO NOTHING", uid, oid)
    return {"ok": True}


@api.post("/friends/{fid}/accept", status_code=204)
async def accept_friend(fid: int, c=Depends(need("builder"))):
    r = await pool.execute(
        "UPDATE friendships SET status='accepted' WHERE requester=$1 AND addressee=$2 AND status='pending'", fid, int(c["sub"]))
    if r.endswith(" 0"):
        raise HTTPException(404, "Pedido não encontrado")


@api.delete("/friends/{fid}", status_code=204)
async def remove_friend(fid: int, c=Depends(need("builder"))):
    uid = int(c["sub"])
    await pool.execute(
        "DELETE FROM friendships WHERE (requester=$1 AND addressee=$2) OR (requester=$2 AND addressee=$1)", uid, fid)


@api.post("/share", status_code=201)
async def share(b: ShareReq, c=Depends(need("builder"))):
    uid = int(c["sub"])
    if not await pool.fetchval(
            "SELECT 1 FROM friendships WHERE status='accepted' AND "
            "((requester=$1 AND addressee=$2) OR (requester=$2 AND addressee=$1))", uid, b.to):
        raise HTTPException(403, "Só é possível enviar para amigos")
    if not isinstance(b.project.get("bricks"), list) or len(b.project["bricks"]) > 1500:
        raise HTTPException(400, "Projeto inválido")
    raw = json.dumps(b.project)
    if len(raw) > 900_000:
        raise HTTPException(413, "Projeto grande demais")
    if await pool.fetchval("SELECT count(*) FROM shared_projects WHERE to_id=$1", b.to) >= MAX_INBOX:
        raise HTTPException(429, "A caixa de entrada do amigo está cheia")
    name = str(b.project.get("name", "Projeto"))[:40]
    await pool.execute("INSERT INTO shared_projects(from_id,to_id,name,body) VALUES($1,$2,$3,$4::jsonb)", uid, b.to, name, raw)
    return {"ok": True}


@api.get("/inbox")
async def inbox(c=Depends(need("builder"))):
    rows = await pool.fetch(
        "SELECT s.id, s.name, s.created_at, u.email AS \"from\" FROM shared_projects s "
        "JOIN users u ON u.id=s.from_id WHERE s.to_id=$1 ORDER BY s.id DESC", int(c["sub"]))
    return [dict(r) for r in rows]


@api.get("/inbox/{iid}")
async def inbox_item(iid: int, c=Depends(need("builder"))):
    r = await pool.fetchrow(
        "SELECT s.id, s.name, s.body, u.email AS \"from\" FROM shared_projects s "
        "JOIN users u ON u.id=s.from_id WHERE s.id=$1 AND s.to_id=$2", iid, int(c["sub"]))
    if not r:
        raise HTTPException(404)
    return {"id": r["id"], "name": r["name"], "from": r["from"], "body": json.loads(r["body"])}


@api.delete("/inbox/{iid}", status_code=204)
async def inbox_drop(iid: int, c=Depends(need("builder"))):
    await pool.execute("DELETE FROM shared_projects WHERE id=$1 AND to_id=$2", iid, int(c["sub"]))


# ---------- Comunidade: publicar, ranking e votos ----------
def _int(v, lo, hi, d):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or v in (float("inf"), float("-inf")):
        return d
    return min(hi, max(lo, round(v)))


def clean_project(p: dict) -> dict:
    """Reconstrói só os campos conhecidos (igual ao BM.clean do frontend): nunca grava o que veio do cliente como está."""
    raw = p.get("bricks")
    if not isinstance(raw, list) or not 1 <= len(raw) <= 1500:
        raise HTTPException(400, "Projeto inválido (1 a 1500 peças)")
    def one(b: dict) -> dict:
        custom = b.get("t") == "c" and _int(b.get("cp"), 0, 10**9, 0) > 0  # peça customizada do Estúdio Paramétrico
        o = {"w": _int(b.get("w"), 1, 40 if custom else 16, 1), "l": _int(b.get("l"), 1, 40 if custom else 16, 1),
             "t": "c" if custom else "p" if b.get("t") == "p" else "b",
             "x": _int(b.get("x"), 0, 999, 0), "y": _int(b.get("y"), 0, 9999, 0), "z": _int(b.get("z"), 0, 999, 0),
             "c": _int(b.get("c"), 0, 8, 0), "n": txt(str(b.get("n") or ""), 300)}
        if custom:
            o |= {"cp": _int(b.get("cp"), 1, 10**9, 1), "hp": _int(b.get("hp"), 1, 60, 3), "cn": txt(str(b.get("cn") or ""), 60) or "Peça custom"}
        return o
    bricks = [one(b) for b in raw if isinstance(b, dict)]
    if not bricks:
        raise HTTPException(400, "Projeto inválido")
    return {"name": txt(str(p.get("name") or ""), 40) or "Projeto", "desc": txt(str(p.get("desc") or ""), 300),
            "emo": "".join(list(txt(str(p.get("emo") or ""), 8))[:2]) or "🧱", "bricks": bricks}


FRIEND = ("EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND "
          "((f.requester=$1 AND f.addressee=p.owner_id) OR (f.requester=p.owner_id AND f.addressee=$1)))")
# item retirado (moderação ou notificação de terceiros) só continua visível para o próprio autor
VISIBLE = f"(p.owner_id=$1 OR ((p.visibility='public' OR {FRIEND}) AND NOT p.dmca_takedown_flag AND p.moderation_status<>'removed'))"


def pub_sql(cols: str = "") -> str:  # $1 = usuário que consulta; o autor aparece só pelo nome de exibição (nunca o e-mail)
    return ("SELECT p.id,p.name,p.emo,p.descr,p.visibility,p.bricks,p.created_at,p.updated_at,"
            "COALESCE(NULLIF(pr.display_name,''),'Construtor #'||p.owner_id) AS author,(p.owner_id=$1) AS mine,"
            "(SELECT count(*) FROM votes v WHERE v.project_id=p.id)::int AS votes,"
            f"EXISTS(SELECT 1 FROM votes v WHERE v.project_id=p.id AND v.user_id=$1) AS voted{cols} "
            "FROM published_projects p LEFT JOIN profiles pr ON pr.user_id=p.owner_id WHERE " + VISIBLE)


class PublishReq(BaseModel):
    local_id: str = Field(max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    visibility: str = "public"
    project: dict


@api.post("/community/publish", status_code=201)
async def publish(b: PublishReq, c=Depends(need("builder"))):
    uid = int(c["sub"])
    if b.visibility not in VIS:
        raise HTTPException(400, "Visibilidade inválida")
    p = clean_project(b.project)
    raw = json.dumps(p, ensure_ascii=False)
    if len(raw) > 900_000:
        raise HTTPException(413, "Projeto grande demais")
    if await pool.fetchval("SELECT count(*) FROM published_projects WHERE owner_id=$1 AND local_id<>$2", uid, b.local_id) >= MAX_PUBLISHED:
        raise HTTPException(429, f"Limite de {MAX_PUBLISHED} projetos publicados: despublique algum")
    try:
        pid = await pool.fetchval(
            "INSERT INTO published_projects(owner_id,local_id,name,emo,descr,visibility,bricks,body) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) "
            "ON CONFLICT(owner_id,local_id) DO UPDATE SET name=$3, emo=$4, descr=$5, visibility=$6, bricks=$7, body=$8::jsonb, updated_at=now() "
            "RETURNING id", uid, b.local_id, p["name"], p["emo"], p["desc"], b.visibility, len(p["bricks"]), raw)
    except asyncpg.ForeignKeyViolationError:
        raise HTTPException(401, "Conta não existe mais")
    return {"id": pid}


@api.get("/community")
async def community(sort: str = "top", scope: str = "all", c=Depends(need("builder"))):
    extra = {"all": "", "mine": " AND p.owner_id=$1", "friends": f" AND p.owner_id<>$1 AND {FRIEND}"}.get(scope)
    if extra is None or sort not in ("top", "new"):
        raise HTTPException(400, "Filtro inválido")
    order = "votes DESC, p.created_at DESC" if sort == "top" else "p.created_at DESC"
    return [dict(r) for r in await pool.fetch(pub_sql() + extra + f" ORDER BY {order} LIMIT 50", int(c["sub"]))]


@api.get("/community/{pid}")
async def community_item(pid: int, c=Depends(need("builder"))):
    uid = int(c["sub"])
    if not await pool.fetchval("SELECT 1 FROM published_projects WHERE id=$1", pid):
        raise HTTPException(404, "Projeto não encontrado (ou foi despublicado)")
    r = await pool.fetchrow(pub_sql(",p.body") + " AND p.id=$2", uid, pid)
    if not r:
        raise HTTPException(403, "Este projeto é visível só para os amigos do autor")
    return {**dict(r), "body": json.loads(r["body"])}


@api.post("/community/{pid}/vote", status_code=204)
async def vote(pid: int, c=Depends(need("builder"))):
    uid = int(c["sub"])
    r = await pool.fetchrow(f"SELECT p.owner_id, {VISIBLE} AS ok FROM published_projects p WHERE p.id=$2", uid, pid)
    if not r:
        raise HTTPException(404, "Projeto não encontrado")
    if not r["ok"]:
        raise HTTPException(403, "Este projeto é visível só para os amigos do autor")
    if r["owner_id"] == uid:
        raise HTTPException(403, "Você não pode votar no seu próprio projeto")
    await pool.execute("INSERT INTO votes(project_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING", pid, uid)


@api.delete("/community/{pid}/vote", status_code=204)
async def unvote(pid: int, c=Depends(need("builder"))):
    await pool.execute("DELETE FROM votes WHERE project_id=$1 AND user_id=$2", pid, int(c["sub"]))


@api.delete("/community/{pid}", status_code=204)
async def unpublish(pid: int, c=Depends(need("builder"))):
    await pool.execute("DELETE FROM published_projects WHERE id=$1 AND owner_id=$2", pid, int(c["sub"]))


# ---------- Vídeo em grupo (Agora.io): o servidor só emite o token; mídia vai direto entre navegador e Agora ----------
@api.get("/video/token")
async def video_token(room: str, c=Depends(need("builder"))):
    if not ROOM_RE.match(room):
        raise HTTPException(400, "Sala inválida: use letras, números e hífen (até 40)")
    if not agora.valid_id(AGORA_APP_ID):
        raise HTTPException(503, "Vídeo não configurado no servidor (AGORA_APP_ID)")
    uid, channel = int(c["sub"]), "bnb-" + room
    # sem certificado o projeto Agora está em modo de teste (só App ID): o SDK entra sem token
    token = agora.rtc_token(AGORA_APP_ID, AGORA_CERT, channel, uid, VIDEO_TTL) if AGORA_CERT else None
    return {"app_id": AGORA_APP_ID, "channel": channel, "uid": uid, "token": token, "ttl": VIDEO_TTL}


# ---------- Notice & Takedown: o admin retira (ou devolve) conteúdo público na hora ----------
class TakedownIn(BaseModel):
    kind: str = Field(pattern="^(part|project)$")
    id: int
    reason: str = Field("", max_length=500)
    restore: bool = False


@api.post("/admin/takedown")
async def takedown(b: TakedownIn, c=Depends(need("admin"))):
    table = {"part": "parts", "project": "published_projects"}[b.kind]
    r = await pool.execute(
        f"UPDATE {table} SET dmca_takedown_flag=$2, moderation_status=$3, takedown_reason=$4, takedown_at=CASE WHEN $2 THEN now() END WHERE id=$1",
        b.id, not b.restore, "ok" if b.restore else "removed", None if b.restore else (txt(b.reason, 500) or "Notificação de terceiros"))
    if r.endswith(" 0"):
        raise HTTPException(404, "Item não encontrado")
    return {"ok": True, "removed": not b.restore}


@api.get("/admin/users")
async def users(_=Depends(need("admin"))):
    return [dict(r) for r in await pool.fetch("SELECT id,email,role,created_at FROM users ORDER BY id")]


@api.patch("/admin/users/{uid}/role", status_code=204)
async def set_role(uid: int, role: str = Body(..., embed=True), _=Depends(need("admin"))):
    if role not in RANK:
        raise HTTPException(400, "Papel inválido")
    await pool.execute("UPDATE users SET role=$1 WHERE id=$2", role, uid)



# ---------- Registro de erros: relatos do navegador e do serviço de IA; painel do administrador ----------
class ErrIn(BaseModel):
    message: str = Field("", max_length=2000)
    stack: str = Field("", max_length=8000)
    where: str = Field("", max_length=300)
    source: str = "front"


@api.post("/errors")  # o navegador relata um erro inesperado e recebe o código para mostrar ao usuário
async def report_error(b: ErrIn, request: Request):
    ip = request.headers.get("x-real-ip") or (request.client.host if request.client else "?")
    if not errlog.allow(ip):
        raise HTTPException(429, "Muitos relatos de erro em pouco tempo")
    c = await errlog.record("front", b.message, b.stack, None, "", b.where, _uid(request), request.headers.get("user-agent", ""))
    return {"code": c}


class InternalErrIn(ErrIn):
    status: int | None = 500
    method: str = ""
    user_id: int | None = None


@api.post("/internal/errors", include_in_schema=False)  # só o serviço de IA (mesma JWT_SECRET) grava por aqui
async def internal_error(b: InternalErrIn, x_internal_key: Annotated[str, Header()] = ""):
    import hmac as _h
    if not _h.compare_digest(x_internal_key, errlog.internal_key(JWT_SECRET)):
        raise HTTPException(403, "Sem permissão")
    src = b.source if b.source in errlog.SOURCES else "ai"
    return {"code": await errlog.record(src, b.message, b.stack, b.status, b.method, b.where, b.user_id)}


ERR_COLS = "id, at, last_at, source, status, method, path, user_id, message, hits, resolved, resolved_at"


@api.get("/admin/errors/summary")
async def errors_summary(c=Depends(need("admin"))):
    r = await pool.fetchrow("SELECT count(*) FILTER (WHERE NOT resolved) AS open, max(last_at) FILTER (WHERE NOT resolved) AS latest, "
                            "count(*) FILTER (WHERE NOT resolved AND last_at>now()-interval '24 hours') AS last24h FROM error_log")
    return dict(r)


@api.get("/admin/errors")
async def errors_list(status: str = "open", source: str = "", q: str = "", limit: int = 100, c=Depends(need("admin"))):
    w, args = [], []
    if status in ("open", "resolved"):
        w.append("NOT resolved" if status == "open" else "resolved")
    if source:
        args.append(source); w.append(f"source=${len(args)}")
    if q:
        m = re.fullmatch(r"E-(\d{1,9})", q.strip(), re.I)
        if m:
            args.append(int(m.group(1))); w.append(f"id=${len(args)}")
        else:
            args.append("%" + q[:100] + "%"); w.append(f"(message ILIKE ${len(args)} OR path ILIKE ${len(args)})")
    args.append(max(1, min(limit, 500)))
    rows = await pool.fetch(f"SELECT {ERR_COLS} FROM error_log {'WHERE ' + ' AND '.join(w) if w else ''} "
                            f"ORDER BY last_at DESC LIMIT ${len(args)}", *args)
    return [{**dict(r), "code": errlog.code(r["id"])} for r in rows]


@api.get("/admin/errors/{eid}")
async def errors_item(eid: int, c=Depends(need("admin"))):
    r = await pool.fetchrow(f"SELECT {ERR_COLS}, detail, ua FROM error_log WHERE id=$1", eid)
    if not r:
        raise HTTPException(404, "Registro não encontrado")
    u = await pool.fetchval("SELECT email FROM users WHERE id=$1", r["user_id"]) if r["user_id"] else None
    return {**dict(r), "code": errlog.code(eid), "user_email": u}


class Resolve(BaseModel):
    resolved: bool = True


@api.post("/admin/errors/{eid}/resolve")
async def errors_resolve(eid: int, b: Resolve, c=Depends(need("admin"))):
    n = await pool.execute("UPDATE error_log SET resolved=$2, resolved_at=CASE WHEN $2 THEN now() END WHERE id=$1", eid, b.resolved)
    if n.endswith(" 0"):
        raise HTTPException(404, "Registro não encontrado")
    return {"ok": True}


@api.post("/admin/errors/resolve-all")
async def errors_resolve_all(c=Depends(need("admin"))):
    n = await pool.execute("UPDATE error_log SET resolved=true, resolved_at=now() WHERE NOT resolved")
    return {"resolved": int(n.split()[-1])}


import market  # noqa: E402  (no fim: os módulos usam pool, need e txt daqui)
import catalog  # noqa: E402

app.include_router(api)
app.include_router(market.router)
app.include_router(catalog.router)

# ---------- WebSocket: chat e presença no vídeo (nada é gravado — minimização LGPD) ----------
rooms: dict[str, set[WebSocket]] = {}


@app.websocket("/ws/{room}")
async def ws(sock: WebSocket, room: str):
    if (ALLOWED_ORIGIN and sock.headers.get("origin") != ALLOWED_ORIGIN) or not ROOM_RE.match(room):
        return await sock.close(4400)
    await sock.accept()
    try:  # o token vem na 1ª mensagem (não na URL, para não cair em logs)
        first = json.loads(await asyncio.wait_for(sock.receive_text(), 5))
        c = jwt.decode(first.get("token", ""), JWT_SECRET, ["HS256"])
    except Exception:
        return await sock.close(4401)
    name = await pool.fetchval("SELECT display_name FROM profiles WHERE user_id=$1", int(c["sub"])) or c["name"]
    peers = rooms.setdefault(room, set())
    peers.add(sock)
    try:
        while True:
            raw = await sock.receive_text()
            if len(raw) > 65536:
                continue
            try:
                m = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(m, dict):
                continue
            if m.get("t") == "chat":
                m = {"t": "chat", "m": str(m.get("m", ""))[:500]}
            elif m.get("t") == "vid":  # "estou no vídeo": liga o uid da Agora ao nome de exibição (uid é sempre o do token)
                m = {"t": "vid", "uid": int(c["sub"]), "on": bool(m.get("on"))}
            else:
                continue
            m["from"] = name
            out = json.dumps(m)
            for p in list(peers):
                if p is not sock:
                    try:
                        await p.send_text(out)
                    except Exception:
                        peers.discard(p)
    except WebSocketDisconnect:
        pass
    except Exception as e:
        msg, tb = errlog.exc_text(e)
        await errlog.record("chat", msg, tb, None, "WS", "/api/ws/" + room, int(c["sub"]))
    finally:
        peers.discard(sock)
        if not peers:
            rooms.pop(room, None)
