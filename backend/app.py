"""API du site de révision : sauvegarde la progression dans un fichier.

Le site fonctionne sans cette API (il garde tout dans le navigateur). Avec elle, la
progression survit à un changement de navigateur ou à un nettoyage du cache.
"""
import json
import os
from pathlib import Path
from threading import Lock
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, ConfigDict

TAILLE_MAX = 5_000_000
verrou = Lock()
app = FastAPI(title="Révision M2 MIAGE", docs_url="/api/docs", openapi_url="/api/openapi.json")


def fichier() -> Path:
    return Path(os.environ.get("DOSSIER_DONNEES", "donnees")) / "progression.json"


class Progression(BaseModel):
    """Le détail est contrôlé par le site ; l'API vérifie la version et la date."""

    model_config = ConfigDict(extra="allow")
    version: Literal[1]
    maj: int


@app.middleware("http")
async def limiter_taille(requete: Request, suite):
    if int(requete.headers.get("content-length") or 0) > TAILLE_MAX:
        from fastapi.responses import JSONResponse

        return JSONResponse({"detail": "Progression trop volumineuse."}, status_code=413)
    return await suite(requete)


def lire() -> dict[str, Any] | None:
    f = fichier()
    return json.loads(f.read_text("utf-8")) if f.exists() else None


@app.get("/api/sante")
def sante() -> dict[str, str]:
    return {"etat": "ok"}


@app.get("/api/progression")
def obtenir() -> dict[str, Any] | None:
    with verrou:
        return lire()


@app.put("/api/progression")
def enregistrer(p: Progression) -> dict[str, int]:
    """Refuse d'écraser une version plus récente, par exemple depuis un vieil onglet."""
    with verrou:
        actuelle = lire()
        if actuelle and actuelle["maj"] > p.maj:
            raise HTTPException(409, "Une progression plus récente existe déjà.")
        f = fichier()
        f.parent.mkdir(parents=True, exist_ok=True)
        # Écriture en deux temps : une coupure ne laisse jamais un fichier à moitié écrit.
        provisoire = f.with_suffix(".tmp")
        provisoire.write_text(json.dumps(p.model_dump(), ensure_ascii=False), "utf-8")
        provisoire.replace(f)
        return {"maj": p.maj}
