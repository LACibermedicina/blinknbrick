# Limpeza do kit sugerido pela IA (Mesa de Montagem): só medidas neutras, dentro dos limites.
import importlib.util, pathlib

import pytest

pytest.importorskip("fastapi")
spec = importlib.util.spec_from_file_location("ai_main", pathlib.Path(__file__).resolve().parents[2] / "ai" / "main.py")
ai = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ai)


def test_clean_kit_limits_and_neutral():
    o = {"title": "Casinha", "tip": "Comece pela base.", "parts": [
        {"name": "Tijolo 2×4", "gx": 4, "gy": 2, "hu": 3, "iface": "studs", "color": "Vermelho", "qty": 12},
        {"name": "Rampa", "gx": 2, "gy": 1, "hu": 3, "iface": "slope45", "color": "preto", "qty": 500},
        {"name": "x", "gx": "a"},
        {"name": "Placa", "gx": 99, "gy": 0, "hu": 50, "iface": "tubos", "color": "roxo-neon", "qty": 0},
        {"name": "Tijolo 2×4 de novo", "gx": 2, "gy": 4, "hu": 3, "iface": "studs", "color": "vermelho", "qty": 3}]}
    k = ai.clean_kit(o)
    assert k["title"] == "Casinha" and len(k["parts"]) == 3
    a, b, c = k["parts"]
    assert (a["gx"], a["gy"], a["hu"], a["iface"], a["color"], a["qty"]) == (2, 4, 3, "studs", 4, 12)
    assert b["iface"] == "slope45" and b["gy"] >= 2 and b["qty"] == 40
    assert (c["gx"], c["gy"], c["hu"], c["iface"], c["color"], c["qty"]) == (1, 16, 9, "studs", 71, 1)
