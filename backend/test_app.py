import pytest
from fastapi.testclient import TestClient

from app import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DOSSIER_DONNEES", str(tmp_path / "donnees"))
    return TestClient(app)


def test_vide_puis_enregistre_et_relit(client):
    assert client.get("/api/progression").json() is None
    etat = {"version": 1, "maj": 10, "niveaux": {"sql-top": {"5": {"le": "2026-12-26", "sansAide": True}}}}
    assert client.put("/api/progression", json=etat).status_code == 200
    assert client.get("/api/progression").json() == etat


def test_refuse_une_version_plus_ancienne(client):
    client.put("/api/progression", json={"version": 1, "maj": 20})
    assert client.put("/api/progression", json={"version": 1, "maj": 5}).status_code == 409
    assert client.get("/api/progression").json()["maj"] == 20


def test_refuse_un_format_inconnu(client):
    assert client.put("/api/progression", json={"version": 2, "maj": 1}).status_code == 422
    assert client.put("/api/progression", json={"version": 1}).status_code == 422


def test_refuse_un_envoi_trop_gros(client):
    assert client.put("/api/progression", json={"version": 1, "maj": 1, "x": "a" * 5_000_001}).status_code == 413
