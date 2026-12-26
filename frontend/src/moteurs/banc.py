"""Exécute le code de l'étudiant et compare ses résultats à ceux de la solution."""
import contextlib
import io
import json
import math
import os
import re
import sys
import traceback

import minispark
from minispark import FICHIERS, RDD, SparkContext

FICHIERS_DEPART = dict(FICHIERS)
MAX_SORTIE = 20_000
_jeu = "spark"


def chemin(nom):
    return f"data/{nom}"


def mots(ligne):
    """Mots d'une ligne, en minuscules et sans ponctuation."""
    return re.findall(r"[a-zà-ÿ0-9]+", ligne.lower())


def lire_ventes(sc):
    lignes = sc.textFile(chemin("ventes.csv"))
    entete = FICHIERS[chemin("ventes.csv")].split("\n", 1)[0]
    return (lignes.filter(lambda l: l != entete).map(lambda l: l.split(","))
            .map(lambda c: (int(c[0]), c[1], c[2], c[3], c[4], int(c[5]), float(c[6]))))


def lire_prets(sc):
    lignes = sc.textFile(chemin("prets.csv"))
    entete = FICHIERS[chemin("prets.csv")].split("\n", 1)[0]
    return (lignes.filter(lambda l: l != entete).map(lambda l: l.split(";"))
            .map(lambda c: (int(c[0]), c[1], c[2], c[3], c[4], int(c[5]), int(c[6]))))


def lire_csv(sc, nom):
    entete = FICHIERS[chemin(nom)].split("\n", 1)[0]
    return sc.textFile(chemin(nom)).filter(lambda l: l != entete).map(lambda l: l.split(","))


def _erreur(f):
    """Nom de l'erreur levée par f, ou None. Sert aux tests qui attendent une erreur."""
    try:
        f()
    except Exception as e:
        return type(e).__name__


def espace(jeu="spark"):
    """Variables disponibles dans l'éditeur."""
    global _jeu
    _jeu = jeu
    env = {"__name__": "__main__", "math": math, "os": os, "erreur": _erreur}
    if jeu in ("ml", "outils"):
        import donnees_ml
        import outils_simules as o

        if jeu == "outils":
            o.installer()
            env.update({n: getattr(o, n) for n in ("ventes", "mesures", "evenements", "graphique", "envois", "publier", "vider", "BUCKETS", "TOPICS")})
        else:
            o.retirer()
        env.update(np=donnees_ml.np, pd=donnees_ml.pd, charger=donnees_ml.charger)
    elif jeu == "mapreduce":
        import mini_mapreduce as m

        env.update(lancer=m.lancer, lire=m.lire, nom_fichier=m.nom_fichier)
    elif jeu == "kafka":
        import mini_kafka as k

        k.installer()
        env.update({n: getattr(k, n) for n in ("vider", "remplir", "contenu", "commande", "consommateur", "apres_panne", "panne_avant", "creer_topic", "TOPICS", "COMMITS")})
    elif jeu == "keras":
        import mini_keras as k

        env.update(k.installer())
    elif jeu == "flink":
        import mini_flink as f

        env.update(f.installer())
    elif jeu == "graphe":
        import donnees_graphe

        env.update(donnees_graphe.espace())
    elif jeu == "dataframe":
        import mini_dataframe as d

        env.update(d.espace())
    else:
        from donnees import boutique

        sc = SparkContext()
        env.update(sc=sc, boutique=boutique, chemin=chemin, mots=mots, lire_ventes=lire_ventes, lire_csv=lire_csv, lire_prets=lire_prets)
    return env


def _simple(x):
    """Ramène les objets de numpy, de pandas et de rdflib à des valeurs Python."""
    if hasattr(x, "toPython"):
        v = x.toPython()
        return str(v) if isinstance(v, str) else v
    if type(x).__name__ == "ResultRow":
        x = tuple(x)
    if hasattr(x, "to_dict") and hasattr(x, "columns"):
        return {str(c): _simple(x[c]) for c in x.columns}
    if hasattr(x, "tolist"):
        return _simple(x.tolist())
    if isinstance(x, dict):
        return {(k.item() if hasattr(k, "item") else k): _simple(v) for k, v in x.items()}
    if type(x) in (list, tuple):
        return type(x)(_simple(v) for v in x)
    return x


def _egal(a, b):
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if math.isnan(a) or math.isnan(b):
            return math.isnan(a) and math.isnan(b)
        # Un résultat arrondi à 2 décimales est accepté. Deux résultats précis mais différents ne le sont pas.
        arrondi = isinstance(a, float) and isinstance(b, float) and (a == round(a, 2) or b == round(b, 2))
        return math.isclose(a, b, rel_tol=1e-6, abs_tol=0.0051 if arrondi else 1e-6)
    if isinstance(a, (list, tuple)) and type(a) is type(b):
        return len(a) == len(b) and all(map(_egal, a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_egal(a[k], b[k]) for k in a)
    return a == b


def _court(x, n=400):
    t = repr(x)
    return t if len(t) <= n else t[:n] + " …"


def _expliquer(e, fichier="<ton code>"):
    """Message court, avec la ligne du code de l'étudiant."""
    ligne = None
    for f in traceback.extract_tb(e.__traceback__):
        if f.filename == fichier:
            ligne = f.lineno
    if isinstance(e, SyntaxError):
        ligne = e.lineno
        conseil = {
            "IndentationError": "L'indentation n'est pas régulière : aligne les lignes d'un même bloc.",
        }.get(type(e).__name__, "Python ne peut pas lire cette ligne : vérifie les parenthèses, les deux-points et les guillemets.")
    elif _jeu == "dataframe" and ("Column is not iterable" in str(e) or isinstance(e, TypeError) and "'int' and 'str'" in str(e)):
        conseil = "Tu utilises sum, max ou min de Python sur une colonne : écris F.sum, F.max ou F.min."
    elif isinstance(e, ImportError) and "matplotlib" in str(e) or isinstance(e, ImportError) and "seaborn" in str(e):
        conseil = "Les graphiques ne s'affichent pas dans le site. Calcule les valeurs ici, puis trace-les dans ton notebook."
    elif isinstance(e, NameError) and "'plt'" in str(e):
        conseil = "Les graphiques ne s'affichent pas dans le site. Calcule les valeurs ici, puis trace-les dans ton notebook."
    elif isinstance(e, NameError) and re.search(r"name '([A-Z]\w+|\w+_\w+)'", str(e)):
        conseil = "Ce nom n'existe pas ici. Si c'est une classe ou une fonction de scikit-learn, il manque sans doute un import."
    elif type(e).__name__ == "NotFittedError":
        conseil = "Le modèle n'est pas entraîné : appelle fit avant predict ou transform."
    elif isinstance(e, ValueError) and re.search("Expected (2D array|a 2-dimensional)", str(e)):
        conseil = "scikit-learn attend une table à deux dimensions : écris df[['colonne']] avec deux crochets, ou reshape(-1, 1)."
    elif isinstance(e, ValueError) and "contains NaN" in str(e):
        conseil = "Il reste des valeurs manquantes : impute-les avant ce modèle."
    elif isinstance(e, ValueError) and "could not convert string to float" in str(e):
        conseil = "Une colonne contient du texte. Encode-la, ou retire l'en-tête du fichier."
    elif isinstance(e, ValueError) and "inconsistent numbers of samples" in str(e):
        conseil = "X et y n'ont pas le même nombre de lignes. As-tu mélangé les jeux d'apprentissage et de test ?"
    elif isinstance(e, NameError):
        conseil = "Ce nom n'existe pas ici : faute de frappe, ou variable créée plus loin ?"
    elif isinstance(e, AttributeError) and "'list' object" in str(e):
        conseil = "Tu appelles une méthode de RDD sur une liste Python. Un collect() ou un take() est arrivé trop tôt ?"
    elif isinstance(e, AttributeError) and "'NoneType'" in str(e):
        conseil = "Une fonction a renvoyé None : il manque sans doute un return."
    elif isinstance(e, AttributeError) and "'RDD' object" in str(e):
        conseil = "Cette méthode n'existe pas sur un RDD, ou n'est pas simulée ici."
    elif isinstance(e, TypeError) and "str" in str(e):
        conseil = "Un champ est resté du texte. Un fichier lu avec textFile ne donne que des chaînes : convertis avec int() ou float()."
    elif isinstance(e, IndexError):
        conseil = "Un indice dépasse la taille de la ligne ou du tuple. Compte les champs à partir de 0."
    elif isinstance(e, ValueError) and "could not convert" in str(e) or isinstance(e, ValueError) and "invalid literal" in str(e):
        conseil = "Une valeur n'est pas un nombre. L'en-tête a-t-il bien été retiré ?"
    else:
        conseil = ""
    return {"type": type(e).__name__, "message": str(e.msg if isinstance(e, SyntaxError) else e), "ligne": ligne, "conseil": conseil}


class _Sortie(io.StringIO):
    def write(self, s):
        if self.tell() < MAX_SORTIE:
            super().write(s)
        return len(s)


def _remettre_fichiers():
    FICHIERS.clear()
    FICHIERS.update(FICHIERS_DEPART)


def _charger(code, nom, env):
    exec(compile(code, nom, "exec"), env)


def verifier(code, solution, tests, jeu="spark"):
    """Chaque test évalue la même expression avec les deux codes."""
    _remettre_fichiers()
    sortie, resultat = _Sortie(), {"tests": [], "erreur": None}
    env, ref = espace(jeu), espace(jeu)
    with contextlib.redirect_stdout(sortie):
        try:
            _charger(code, "<ton code>", env)
        except Exception as e:
            resultat["erreur"] = _expliquer(e)
    if resultat["erreur"] is None:
        with contextlib.redirect_stdout(io.StringIO()):
            _charger(solution, "<solution>", ref)
        if "sc" in ref:
            env["sc"].jobs.clear()
        for t in tests:
            with contextlib.redirect_stdout(io.StringIO()):
                attendu = eval(t["attendu"], ref) if t["attendu"] != "solution" else eval(t["appel"], ref)
                attendu = _simple(attendu)
            r = {"nom": t["nom"], "attendu": _court(attendu), "obtenu": None, "juste": False, "erreur": None}
            try:
                with contextlib.redirect_stdout(sortie):
                    obtenu = _simple(eval(t["appel"], env))
                r["obtenu"] = _court(obtenu)
                r["juste"] = _egal(obtenu, attendu)
                if not r["juste"]:
                    r["indice"] = _ecart(obtenu, attendu)
            except Exception as e:
                r["erreur"] = _expliquer(e)
            resultat["tests"].append(r)
    resultat["sortie"] = sortie.getvalue()
    resultat["jobs"] = env["sc"].jobs if "sc" in ref else []
    resultat["paires"] = env["sc"].paires_shuffle if "sc" in ref else 0
    return json.dumps(resultat)


def _ecart(obtenu, attendu):
    if obtenu is None:
        return "Ta fonction renvoie None : il manque sans doute un return."
    if isinstance(obtenu, RDD):
        return "Tu renvoies un RDD, alors qu'on attend une valeur : il manque une action."
    if type(obtenu) is not type(attendu) and not (isinstance(obtenu, (int, float)) and isinstance(attendu, (int, float))):
        return f"Type obtenu : {type(obtenu).__name__}. Type attendu : {type(attendu).__name__}."
    if isinstance(attendu, dict) and obtenu.keys() != attendu.keys():
        return f"Clés obtenues : {_court(list(obtenu), 160)}. Clés attendues : {_court(list(attendu), 160)}."
    if isinstance(attendu, (list, dict)) and len(obtenu) != len(attendu):
        return f"{len(obtenu)} éléments obtenus, {len(attendu)} attendus."
    if isinstance(attendu, list):
        try:
            if _egal(sorted(obtenu), sorted(attendu)):
                return "Les éléments sont bons, mais pas dans l'ordre demandé."
        except TypeError:
            pass
        for i, (a, b) in enumerate(zip(obtenu, attendu)):
            if not _egal(a, b):
                return f"Premier écart à la position {i} : {_court(a, 120)} au lieu de {_court(b, 120)}."
    return ""


_carnet = None


def carnet_reinitialiser():
    global _carnet
    _remettre_fichiers()
    _carnet = espace()


def carnet_executer(code):
    """Exécute une cellule. La dernière expression est affichée, comme dans Jupyter."""
    import ast

    if _carnet is None:
        carnet_reinitialiser()
    sortie, erreur = _Sortie(), None
    _carnet["sc"].jobs.clear()
    with contextlib.redirect_stdout(sortie):
        try:
            arbre = ast.parse(code, "<ton code>")
            fin = arbre.body.pop() if arbre.body and isinstance(arbre.body[-1], ast.Expr) else None
            exec(compile(arbre, "<ton code>", "exec"), _carnet)
            if fin is not None:
                v = eval(compile(ast.Expression(fin.value), "<ton code>", "eval"), _carnet)
                if v is not None:
                    print(_court(v, 4000))
        except Exception as e:
            erreur = _expliquer(e)
    return json.dumps({"sortie": sortie.getvalue(), "erreur": erreur, "jobs": _carnet["sc"].jobs})
