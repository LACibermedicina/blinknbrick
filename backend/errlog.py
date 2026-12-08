"""Registro central de erros do sistema (API, serviço de IA, navegador e tarefas internas).

O usuário nunca vê a mensagem técnica: recebe só um código (E-<id do registro>) e o administrador vê o detalhe,
com o histórico, em 🔔 Erros do sistema. Chaves, tokens e senhas são removidos antes de gravar.
"""
import hashlib, hmac, logging, os, re, secrets, time, traceback

log = logging.getLogger("blinknbrick.errors")
POOL = None  # definido no lifespan de main.py

SCHEMA = """
CREATE TABLE IF NOT EXISTS error_log(
  id SERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL, status INT, method TEXT, path TEXT, user_id INT, message TEXT NOT NULL, detail TEXT,
  ua TEXT, fingerprint TEXT NOT NULL, hits INT NOT NULL DEFAULT 1, resolved BOOLEAN NOT NULL DEFAULT false, resolved_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS error_log_open ON error_log(resolved, last_at DESC);
CREATE INDEX IF NOT EXISTS error_log_fp ON error_log(fingerprint, last_at DESC);
DELETE FROM error_log WHERE last_at < now() - interval '180 days';
"""

USER_MSG = "Não foi possível concluir agora. Tente de novo em instantes."
SOURCES = {"api", "ai", "front", "catalog", "pagamento", "chat"}

# ---------- remoção de segredos ----------
_PATTERNS = [
    (re.compile(r"\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}"), r"\1_\2_***"),
    (re.compile(r"\bwhsec_[A-Za-z0-9]{8,}"), "whsec_***"),
    (re.compile(r"\b(APP_USR|TEST)-[0-9A-Za-z-]{20,}"), r"\1-***"),            # Mercado Pago
    (re.compile(r"\bsk-ant-[A-Za-z0-9_-]{8,}"), "sk-ant-***"),                  # Anthropic
    (re.compile(r"\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}"), "<jwt>"),
    (re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}"), r"\1 ***"),
    (re.compile(r"(?i)\b(postgres(?:ql)?|redis|mysql)://[^\s@/]+@"), r"\1://***@"),
    (re.compile(r"(?i)((?:api[_-]?key|secret|token|password|senha|x-api-key)[\"']?\s*[:=]\s*[\"']?)[^\s\"'&,;]{6,}"), r"\1***"),
]


def _env_secrets() -> list[str]:
    out = []
    for k, v in os.environ.items():
        if re.search(r"KEY|SECRET|TOKEN|PASSWORD|CERT|DATABASE_URL", k) and v and len(v) >= 8:
            out.append(v)
    return sorted(out, key=len, reverse=True)


_SECRETS = _env_secrets()


def scrub(text) -> str:
    s = str(text or "")
    for v in _SECRETS:
        if v in s:
            s = s.replace(v, "***")
    for rx, rep in _PATTERNS:
        s = rx.sub(rep, s)
    return s


def code(eid) -> str:
    return f"E-{eid}"


def user_detail(c: str) -> str:
    return f"{USER_MSG} Código do erro: {c}"


# ---------- gravação ----------
_local = {}  # contador de emergência quando o banco não responde


async def record(source: str, message, detail: str = "", status: int | None = 500, method: str = "", path: str = "",
                 user_id: int | None = None, ua: str = "") -> str:
    """Grava (ou soma a um registro igual aberto nos últimos 10 min) e devolve o código para mostrar ao usuário."""
    source = source if source in SOURCES else "api"
    msg = scrub(message)[:1000] or "(sem mensagem)"
    det = scrub(detail)[:8000]
    path = scrub(path)[:300]
    fp = hashlib.sha256(f"{source}|{status}|{method}|{re.sub(r'/[0-9]+', '/#', path)}|{msg}".encode()).hexdigest()[:32]
    log.error("[%s] %s %s %s: %s", source, status or "", method, path, msg)
    if POOL is None:
        return _fallback()
    try:
        async with POOL.acquire() as c:
            eid = await c.fetchval(
                "UPDATE error_log SET hits=hits+1, last_at=now(), user_id=COALESCE($2,user_id) "
                "WHERE id=(SELECT id FROM error_log WHERE fingerprint=$1 AND NOT resolved AND last_at>now()-interval '10 minutes' "
                "ORDER BY id DESC LIMIT 1) RETURNING id", fp, user_id)
            if eid is None:
                eid = await c.fetchval(
                    "INSERT INTO error_log(source,status,method,path,user_id,message,detail,ua,fingerprint) "
                    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
                    source, status, method[:10], path, user_id, msg, det, scrub(ua)[:300], fp)
        return code(eid)
    except Exception:  # o registro de erro nunca pode derrubar a resposta
        log.exception("não consegui gravar o erro")
        return _fallback()


def _fallback() -> str:
    c = "E-T" + secrets.token_hex(3).upper()  # temporário: aparece no log do container
    log.error("código temporário %s (banco indisponível)", c)
    return c


def exc_text(e: BaseException) -> tuple[str, str]:
    return f"{type(e).__name__}: {e}", "".join(traceback.format_exception(type(e), e, e.__traceback__))


# ---------- chave interna (serviço de IA -> API) ----------
def internal_key(jwt_secret: str) -> str:
    return hmac.new(jwt_secret.encode(), b"blinknbrick-errlog", hashlib.sha256).hexdigest()


# ---------- limite para relatos do navegador (por IP) ----------
_hits: dict[str, list[float]] = {}


def allow(ip: str, per_min: int = 20) -> bool:
    now = time.time()
    q = [t for t in _hits.get(ip, []) if now - t < 60]
    if len(q) >= per_min:
        _hits[ip] = q
        return False
    q.append(now)
    _hits[ip] = q
    if len(_hits) > 5000:
        _hits.clear()
    return True
