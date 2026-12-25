"""Petit moteur MapReduce pour les ateliers. Même contrat que le TP : entre le map et le reduce, tout est du texte."""
import itertools
import zlib

from minispark import FICHIERS

_fichier = [""]


def _sans_colonnes(nom, garder):
    lignes = [l.split(",") for l in FICHIERS[f"data/{nom}"].split("\n")]
    return [",".join(l[i] for i in garder) for l in lignes]


def lire(nom):
    """Lignes d'un fichier du TP. Petites données créées, avec les colonnes du sujet."""
    if nom == "clients.csv":
        return _sans_colonnes(nom, (0, 1, 2))
    if nom == "commandes.csv":
        # Le client 99 est absent de clients.csv dans les données du site. Le TP n'a pas ce cas.
        return [l for l in _sans_colonnes(nom, (0, 1, 3)) if l.split(",")[1] != "99"]
    if f"data/{nom}" not in FICHIERS:
        raise FileNotFoundError(f"{nom} : fichier inconnu. Fichiers : textes.txt, ventes.csv, clients.csv, commandes.csv.")
    return FICHIERS[f"data/{nom}"].split("\n")


def nom_fichier():
    return _fichier[0]


def _paires(produit, fonction):
    if produit is None:
        raise TypeError(f"{fonction} ne renvoie rien : utilise yield pour émettre un couple.")
    sortie = []
    for p in produit:
        if not isinstance(p, (tuple, list)) or len(p) != 2:
            raise TypeError(f"{fonction} doit émettre des couples : yield cle, valeur. Reçu : {p!r}.")
        sortie.append((str(p[0]), "" if p[1] is None else str(p[1])))
    return sortie


def _par_cle(fonction, paires, nom):
    sortie = []
    for cle, groupe in itertools.groupby(sorted(paires, key=lambda kv: kv[0]), key=lambda kv: kv[0]):
        sortie += _paires(fonction(cle, (v for _, v in groupe)), nom)
    return sortie


class Job:
    """Résultat d'un job : lignes « clé<TAB>valeur », parties (une par reducer) et compteurs."""

    def __init__(self, parties, compteurs):
        self.parties = [["\t".join(p) if p[1] != "" else p[0] for p in partie] for partie in parties]
        self.lignes = [l for partie in self.parties for l in partie]
        self.compteurs = compteurs

    def __repr__(self):
        return f"Job({len(self.lignes)} lignes, {self.compteurs})"


def lancer(mapper, reducer=None, *fichiers, combiner=None, reducers=1, splits=3):
    """Splits, mappers, combiner, partition par crc32, tri, reducers. Un fichier est un nom, ou une liste de lignes."""
    c = {"mappers": 0, "map_input": 0, "map_output": 0, "combine_output": None, "reducers": []}
    sorties = []
    for f in fichiers:
        lignes = lire(f) if isinstance(f, str) else list(f)
        _fichier[0] = f if isinstance(f, str) else ""
        taille = max(1, -(-len(lignes) // splits))
        for i in range(0, len(lignes), taille):
            split = lignes[i:i + taille]
            paires = [p for l in split for p in _paires(mapper(l), "mapper")]
            c["mappers"] += 1
            c["map_input"] += len(split)
            c["map_output"] += len(paires)
            if combiner and reducer:
                paires = _par_cle(combiner, paires, "combiner")
                c["combine_output"] = (c["combine_output"] or 0) + len(paires)
            sorties.append(paires)
    if reducer is None:
        parties = sorties
    else:
        bacs = [[] for _ in range(reducers)]
        for paires in sorties:
            for p in paires:
                bacs[zlib.crc32(p[0].encode()) % reducers].append(p)
        c["reducers"] = [len(b) for b in bacs]
        parties = [_par_cle(reducer, b, "reducer") for b in bacs]
    job = Job(parties, c)
    print(f"mappers {c['mappers']}, lignes lues {c['map_input']}, paires émises {c['map_output']}" + (f", après combiner {c['combine_output']}" if c["combine_output"] is not None else "") + (f", reçues par reducer {c['reducers']}" if reducer else ""))
    print("\n".join(job.lignes[:8]) + ("\n…" if len(job.lignes) > 8 else ""))
    return job
