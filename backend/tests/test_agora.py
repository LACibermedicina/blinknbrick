import hmac, os, sys
from hashlib import sha256

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import agora  # noqa: E402

APP, CERT = "970ca35de60c44645bbae8a215061b33", "5cfd2fd1755d40ecb72977518be15d3b"


def test_layout_and_privileges():
    t = agora.rtc_token(APP, CERT, "bnb-geral", 42, 3600, issue_ts=1111111, salt=1)
    assert t.startswith("007")
    d = agora.decode(t)
    assert (d["app_id"], d["issue_ts"], d["expire"], d["salt"]) == (APP, 1111111, 3600, 1)
    [svc] = d["services"]
    assert svc == {"type": 1, "privileges": {1: 3600, 2: 3600, 3: 3600, 4: 3600}, "channel": "bnb-geral", "uid": "42"}


def test_signature_matches_chained_hmac():
    d = agora.decode(agora.rtc_token(APP, CERT, "sala", 7, 600, issue_ts=1700000000, salt=99))
    key = hmac.new((99).to_bytes(4, "little"),
                   hmac.new((1700000000).to_bytes(4, "little"), CERT.encode(), sha256).digest(), sha256).digest()
    assert d["signature"] == hmac.new(key, d["signing_info"], sha256).digest()


def test_uid_zero_is_wildcard_and_subscriber_only_joins():
    d = agora.decode(agora.rtc_token(APP, CERT, "x", 0, 60, publisher=False))
    assert d["services"][0]["uid"] == "" and d["services"][0]["privileges"] == {1: 60}


def test_deterministic_for_same_inputs():
    a = agora.rtc_token(APP, CERT, "c", 1, issue_ts=5, salt=5)
    assert a == agora.rtc_token(APP, CERT, "c", 1, issue_ts=5, salt=5)


@pytest.mark.parametrize("app,cert", [("", CERT), (APP, "curto"), ("z" * 32, CERT)])
def test_rejects_bad_credentials(app, cert):
    with pytest.raises(ValueError):
        agora.rtc_token(app, cert, "c", 1)
