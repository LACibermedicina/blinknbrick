"""Token RTC da Agora (AccessToken2, versão "007") só com a biblioteca padrão.

Mesmo layout de bytes do construtor oficial (AgoraIO/Tools, DynamicKey/AgoraDynamicKey/python3):
inteiros little-endian, strings com prefixo uint16 de tamanho, assinatura HMAC-SHA256 encadeada.
"""
import base64, hmac, re, secrets, struct, time, zlib
from hashlib import sha256

SERVICE_RTC = 1
JOIN, PUB_AUDIO, PUB_VIDEO, PUB_DATA = 1, 2, 3, 4
HEX32 = re.compile(r"^[0-9a-fA-F]{32}$")


def _u16(v: int) -> bytes:
    return struct.pack("<H", v)


def _u32(v: int) -> bytes:
    return struct.pack("<I", v)


def _str(b: bytes) -> bytes:
    return _u16(len(b)) + b


def _map32(m: dict[int, int]) -> bytes:
    return _u16(len(m)) + b"".join(_u16(k) + _u32(v) for k, v in sorted(m.items()))


def valid_id(s: str) -> bool:
    return bool(HEX32.match(s or ""))


def rtc_token(app_id: str, cert: str, channel: str, uid: int, expire: int = 3600, *,
              publisher: bool = True, issue_ts: int | None = None, salt: int | None = None) -> str:
    """Token para entrar no canal `channel` com `uid` (0 = qualquer uid). `expire` em segundos a partir da emissão."""
    if not (valid_id(app_id) and valid_id(cert)):
        raise ValueError("AGORA_APP_ID e AGORA_APP_CERTIFICATE precisam ter 32 caracteres hexadecimais")
    issue_ts = int(time.time()) if issue_ts is None else issue_ts
    salt = secrets.randbelow(99_999_999) + 1 if salt is None else salt
    privs = {JOIN: expire}
    if publisher:
        privs.update({PUB_AUDIO: expire, PUB_VIDEO: expire, PUB_DATA: expire})
    service = _u16(SERVICE_RTC) + _map32(privs) + _str(channel.encode()) + _str(str(uid).encode() if uid else b"")
    info = _str(app_id.encode()) + _u32(issue_ts) + _u32(expire) + _u32(salt) + _u16(1) + service
    key = hmac.new(_u32(salt), hmac.new(_u32(issue_ts), cert.encode(), sha256).digest(), sha256).digest()
    sig = hmac.new(key, info, sha256).digest()
    return "007" + base64.b64encode(zlib.compress(_str(sig) + info)).decode()


def decode(token: str) -> dict:
    """Abre um token (usado nos testes e para diagnóstico); não verifica a assinatura."""
    if not token.startswith("007"):
        raise ValueError("versão de token desconhecida")
    raw, o = zlib.decompress(base64.b64decode(token[3:])), 0

    def u16():
        nonlocal o
        o += 2
        return struct.unpack_from("<H", raw, o - 2)[0]

    def u32():
        nonlocal o
        o += 4
        return struct.unpack_from("<I", raw, o - 4)[0]

    def s():
        nonlocal o
        n = u16()
        o += n
        return raw[o - n:o]

    out = {"signature": s(), "app_id": s().decode(), "issue_ts": u32(), "expire": u32(), "salt": u32(), "services": []}
    for _ in range(u16()):
        t = u16()
        privs = {u16(): u32() for _ in range(u16())}
        out["services"].append({"type": t, "privileges": privs, "channel": s().decode(), "uid": s().decode()})
    out["signing_info"] = raw[2 + len(out["signature"]):]
    return out
