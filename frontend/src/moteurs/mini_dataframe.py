"""Imite l'API DataFrame de PySpark en mémoire. Les plans d'exécution sont simplifiés. Ce n'est pas Spark."""
import contextlib
import datetime
import difflib
import io
import itertools
import json
import operator
import random
import re
import sqlite3
import sys
import types
from decimal import ROUND_HALF_UP, Decimal


class AnalysisException(Exception):
    pass


class Row(tuple):
    """Une ligne : valeurs par nom, par attribut ou par position."""

    def __new__(cls, *valeurs, **champs):
        r = super().__new__(cls, champs.values() if champs else valeurs)
        r.__dict__["__fields__"] = list(champs)
        return r

    def __getitem__(self, i):
        if isinstance(i, str):
            if i not in self.__fields__:
                raise ValueError(f"La ligne n'a pas de champ « {i} ». Champs : {', '.join(self.__fields__)}.")
            return tuple.__getitem__(self, self.__fields__.index(i))
        return tuple.__getitem__(self, i)

    def __getattr__(self, n):
        if n.startswith("__") or n not in self.__dict__.get("__fields__", ()):
            raise AttributeError(f"La ligne n'a pas de champ « {n} ».")
        return self[n]

    def asDict(self):
        return dict(zip(self.__fields__, self))

    def __repr__(self):
        return "Row(" + ", ".join(f"{n}={v!r}" for n, v in zip(self.__fields__, self)) + ")"


def _ligne(noms, valeurs):
    r = tuple.__new__(Row, valeurs)
    r.__dict__["__fields__"] = noms
    return r


# ----- Types et valeurs -----
ALIAS = {"integer": "int", "long": "bigint", "float": "double", "real": "double", "str": "string", "varchar": "string", "bool": "boolean"}
CONNUS = {"int", "bigint", "double", "string", "date", "boolean"}


def _type(t):
    t = str(t).strip().lower()
    t = ALIAS.get(t, t)
    if t.startswith("decimal"):
        raise AnalysisException("DECIMAL existe dans Spark, mais n'est pas simulé ici : utilise DOUBLE.")
    if t not in CONNUS:
        raise AnalysisException(f"[PARSE_SYNTAX_ERROR] Type inconnu : « {t} ». Exemples : INT, DOUBLE, STRING, DATE.")
    return t


def _ddl(s):
    if isinstance(s, StructType):
        return [(f.nom, f.type) for f in s.champs]
    champs = []
    for morceau in str(s).split(","):
        m = re.match(r"\s*`?(\w+)`?\s*:?\s+(.+?)\s*$", morceau)
        if not m:
            raise AnalysisException(f"[PARSE_SYNTAX_ERROR] Schéma illisible près de « {morceau.strip()} ». Forme attendue : nom TYPE, nom TYPE.")
        champs.append((m[1], _type(m[2])))
    return champs


class StructField:
    def __init__(self, nom, type_, nullable=True):
        self.nom, self.type = nom, type_.nom if hasattr(type_, "nom") else _type(type_)


class StructType:
    def __init__(self, champs=()):
        self.champs = list(champs)


def _classe_type(nom):
    return lambda: types.SimpleNamespace(nom=nom)


def _type_de(v):
    if isinstance(v, bool):
        return "boolean"
    if isinstance(v, int):
        return "bigint"
    if isinstance(v, float):
        return "double"
    if isinstance(v, datetime.date):
        return "date"
    if isinstance(v, Row):
        return "struct<" + ",".join(f"{n}:{_type_de(x)}" for n, x in zip(v.__fields__, v)) + ">"
    if isinstance(v, list):
        return f"array<{_type_de(v[0]) if v else 'string'}>"
    return "string"


def _type_colonne(valeurs):
    for v in valeurs:
        if v is not None and v != []:
            return _type_de(v)
    return "string"


def _convertir(v, t, strict=True):
    """Conversion à la Spark 4 (mode ANSI) : une valeur invalide est une erreur, sauf à la lecture d'un fichier."""
    if v is None:
        return None
    try:
        if t in ("int", "bigint"):
            return int(v)
        if t == "double":
            return float(v)
        if t == "date":
            return v if isinstance(v, datetime.date) else datetime.date.fromisoformat(v)
        if t == "boolean":
            return {"true": True, "false": False}[str(v).lower()]
        return ("true" if v else "false") if isinstance(v, bool) else str(v)
    except (ValueError, KeyError, TypeError):
        if strict:
            raise AnalysisException(f"[CAST_INVALID_INPUT] La valeur {v!r} ne peut pas devenir {t.upper()}.") from None
        return None


def _accorder(a, b):
    """Met deux valeurs dans le même type avant de les comparer."""
    if type(a) is type(b) or isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a, b
    if isinstance(a, str):
        b, a = _accorder(b, a)
        return a, b
    if isinstance(b, str):
        return a, _convertir(b, "date" if isinstance(a, datetime.date) else "double")
    return a, b


def _arrondir(v, n):
    if v is None:
        return None
    r = Decimal(repr(v)).quantize(Decimal(1).scaleb(-n), ROUND_HALF_UP)
    return float(r) if isinstance(v, float) else int(r)


# ----- Colonnes : des expressions, calculées seulement à l'action -----
class _Ctx:
    def __init__(self, cols, cles=None):
        self.cols, self.cles, self.fenetres, self.udf = cols, cles, [], []

    def ligne(self):
        c = _Ctx(self.cols)
        c.udf = self.udf
        return c


def _chercher(cols, nom):
    """Position d'une colonne, puis chemin dans une structure."""
    trouve = [i for i, c in enumerate(cols) if c[0].lower() == nom.lower()]
    if len(trouve) > 1:
        raise AnalysisException(f"[AMBIGUOUS_REFERENCE] La colonne « {nom} » existe {len(trouve)} fois. Joins par nom, ou supprime une des deux.")
    if trouve:
        return trouve[0], []
    if "." in nom:
        base, reste = nom.split(".", 1)
        i, chemin_ = _chercher(cols, base)
        if not cols[i][1].startswith("struct<"):
            raise AnalysisException(f"[INVALID_EXTRACT_BASE_FIELD_TYPE] « {base} » n'est pas une structure : pas de champ « {reste} ».")
        return i, [*chemin_, reste]
    proches = difflib.get_close_matches(nom, [c[0] for c in cols], 3, 0.4)
    raise AnalysisException(f"[UNRESOLVED_COLUMN] La colonne « {nom} » n'existe pas." + (f" Voulais-tu dire : {', '.join(proches)} ?" if proches else f" Colonnes : {', '.join(c[0] for c in cols)}."))


def _type_champ(t, champ):
    m = re.search(rf"[<,]{champ}:([^,>]+)", t)
    if not m:
        raise AnalysisException(f"[FIELD_NOT_FOUND] Le champ « {champ} » n'existe pas dans {t}.")
    return m[1]


class Column:
    def __init__(self, lier, nom, **infos):
        self._lier, self._nom, self._infos = lier, nom, infos

    def __bool__(self):
        raise ValueError("[CANNOT_CONVERT_COLUMN_INTO_BOOL] Une colonne n'est pas un booléen. Utilise & | ~ à la place de and or not, avec des parenthèses.")

    def __iter__(self):
        raise TypeError("Column is not iterable")

    def __round__(self, n=0):
        raise TypeError("round de Python ne sait pas traiter une colonne : utilise F.round.")

    def __repr__(self):
        return f"Column<'{self._nom}'>"

    __hash__ = object.__hash__

    def alias(self, nom):
        return Column(self._lier, nom, **self._infos)

    def _trier(self, desc):
        return Column(self._lier, self._nom, **{**self._infos, "desc": desc})

    desc = lambda self: self._trier(True)
    asc = lambda self: self._trier(False)

    def cast(self, t):
        t = _type(t)
        return _fonction([self], lambda v: _convertir(v, t), t, self._nom)

    astype = cast
    isNull = lambda self: _fonction([self], lambda v: v is None, "boolean", f"({self._nom} IS NULL)", nuls=True)
    isNotNull = lambda self: _fonction([self], lambda v: v is not None, "boolean", f"({self._nom} IS NOT NULL)", nuls=True)

    def isin(self, *valeurs):
        if len(valeurs) == 1 and isinstance(valeurs[0], (list, tuple, set)):
            valeurs = tuple(valeurs[0])
        return _fonction([self], lambda v: any(operator.eq(*_accorder(v, x)) for x in valeurs), "boolean", f"({self._nom} IN {valeurs})")

    def between(self, a, b):
        return (self >= a) & (self <= b)

    def like(self, motif):
        r = re.compile("".join({"%": ".*", "_": "."}.get(c, re.escape(c)) for c in motif), re.S)
        return _fonction([self], lambda v: bool(r.fullmatch(v)), "boolean", f"{self._nom} LIKE {motif}")

    startswith = lambda self, x: _fonction([self], lambda v: v.startswith(x), "boolean", f"startswith({self._nom}, {x})")
    endswith = lambda self, x: _fonction([self], lambda v: v.endswith(x), "boolean", f"endswith({self._nom}, {x})")
    contains = lambda self, x: _fonction([self], lambda v: x in v, "boolean", f"contains({self._nom}, {x})")

    def __getitem__(self, cle):
        def lier(ctx):
            f, t = self._lier(ctx)
            if t.startswith("struct<"):
                return (lambda r: None if f(r) is None else f(r)[cle]), _type_champ(t, cle)
            return (lambda r: f(r)[cle] if f(r) and cle < len(f(r)) else None), t[6:-1]

        return Column(lier, f"{self._nom}[{cle}]")

    getItem = getField = __getitem__

    def when(self, cond, valeur):
        cas = self._infos.get("cas")
        if cas is None:
            raise TypeError("when() ne s'écrit qu'après F.when(…).")
        return _quand([*cas, (cond, valeur)], None)

    def otherwise(self, valeur):
        cas = self._infos.get("cas")
        if cas is None:
            raise TypeError("otherwise() ne s'écrit qu'après F.when(…).")
        return _quand(cas, valeur)

    def over(self, w):
        return _sur_fenetre(self, w)

    def __invert__(self):
        return _fonction([self], operator.not_, "boolean", f"(NOT {self._nom})")

    def __neg__(self):
        return 0 - self

    def _logique(self, autre, et):
        autre = _lit(autre)

        def lier(ctx):
            (f, tf), (g, tg) = self._lier(ctx), autre._lier(ctx)
            if tf != "boolean" or tg != "boolean":
                raise AnalysisException("[DATATYPE_MISMATCH] & et | attendent deux conditions. Mets chaque comparaison entre parenthèses : (a > 1) & (b < 5).")

            def h(r):
                a, b = f(r), g(r)
                if et:
                    return False if a is False or b is False else None if a is None or b is None else True
                return True if a is True or b is True else None if a is None or b is None else False

            return h, "boolean"

        return Column(lier, f"({self._nom} {'AND' if et else 'OR'} {autre._nom})", filtres=self._infos.get("filtres", []) + autre._infos.get("filtres", []) if et else [])

    __and__ = __rand__ = lambda self, x: self._logique(x, True)
    __or__ = __ror__ = lambda self, x: self._logique(x, False)


def _fonction(args, f, type_, nom, nuls=False, udf=None):
    """Fonction ligne par ligne. Une entrée nulle donne null, sauf si « nuls »."""
    args = [_lit(a) for a in args]

    def lier(ctx):
        paires = [a._lier(ctx) for a in args]
        fs = [p[0] for p in paires]
        if udf:
            ctx.udf.append(udf)
        t = type_([p[1] for p in paires]) if callable(type_) else type_
        if len(fs) == 1:
            g = fs[0]
            return ((lambda r: f(g(r))) if nuls else lambda r: None if (v := g(r)) is None else f(v)), t

        def h(r):
            vs = [g(r) for g in fs]
            return None if not nuls and None in vs else f(*vs)

        return h, t

    return Column(lier, nom)


def _operateur(symbole, op):
    comparaison = symbole in ("=", "!=", "<", ">", "<=", ">=")

    def faire(a, b):
        a, b = _lit(a), _lit(b)

        def lier(ctx):
            (f, tf), (g, tg) = a._lier(ctx), b._lier(ctx)
            if comparaison:
                t, meme = "boolean", tf == tg or {tf, tg} <= {"int", "bigint", "double"}
            else:
                for t in (tf, tg):
                    if t not in ("int", "bigint", "double", "string"):
                        raise AnalysisException(f"[DATATYPE_MISMATCH] « {symbole} » attend des nombres, pas {t}.")
                t, meme = ("double" if symbole == "/" or not {tf, tg} <= {"int", "bigint"} else "int" if tf == tg == "int" else "bigint"), "string" not in (tf, tg)

            def h(r):
                x, y = f(r), g(r)
                if x is None or y is None:
                    return None
                if not meme:
                    x, y = _accorder(x, y) if comparaison else (_convertir(x, "double"), _convertir(y, "double"))
                try:
                    return op(x, y)
                except ZeroDivisionError:
                    raise AnalysisException("[DIVIDE_BY_ZERO] Division par zéro : Spark 4 s'arrête. Teste le diviseur avec F.when.") from None

            return h, t

        infos = {}
        if symbole == "=":
            infos["egalite"] = (a, b)
        noms = {"=": "EqualTo", "<": "LessThan", ">": "GreaterThan", "<=": "LessThanOrEqual", ">=": "GreaterThanOrEqual"}
        if symbole in noms and "colonne" in a._infos and "valeur" in b._infos:
            infos["filtres"] = [(a._infos["colonne"], noms[symbole], b._infos["valeur"])]
        return Column(lier, f"({a._nom} {symbole} {b._nom})", **infos)

    return faire


for _m, _s, _o in (("add", "+", operator.add), ("sub", "-", operator.sub), ("mul", "*", operator.mul), ("truediv", "/", operator.truediv), ("mod", "%", operator.mod)):
    _f = _operateur(_s, _o)
    setattr(Column, f"__{_m}__", lambda a, b, f=_f: f(a, b))
    setattr(Column, f"__r{_m}__", lambda a, b, f=_f: f(b, a))
for _m, _s, _o in (("eq", "=", operator.eq), ("ne", "!=", operator.ne), ("lt", "<", operator.lt), ("gt", ">", operator.gt), ("le", "<=", operator.le), ("ge", ">=", operator.ge)):
    setattr(Column, f"__{_m}__", lambda a, b, f=_operateur(_s, _o): f(a, b))


def _lit(v):
    if isinstance(v, Column):
        return v
    t = "int" if type(v) is int else _type_de(v)
    return Column(lambda ctx: ((lambda r: v), t), str(v), valeur=v)


def col(nom):
    if not isinstance(nom, str):
        raise TypeError("F.col attend le nom de la colonne, entre guillemets.")

    def lier(ctx):
        i, champs = _chercher(ctx.cols, nom)
        return _lire(ctx, i, champs)

    return Column(lier, nom.split(".")[-1], colonne=nom)


def _lire(ctx, i, champs=()):
    t = ctx.cols[i][1]
    for c in champs:
        t = _type_champ(t, c)
    if ctx.cles is not None and i not in ctx.cles:
        raise AnalysisException(f"[MISSING_AGGREGATION] « {ctx.cols[i][0]} » n'est ni dans groupBy, ni dans une agrégation comme F.sum ou F.max.")

    def f(r):
        v = r[i]
        for c in champs:
            v = None if v is None else v[c]
        return v

    if not champs:
        f = operator.itemgetter(i)
    return ((lambda g: f(g[0])) if ctx.cles is not None else f), t


def _col_de(uid, nom):
    def lier(ctx):
        for i, c in enumerate(ctx.cols):
            if c[2] == uid:
                return _lire(ctx, i)
        raise AnalysisException(f"[MISSING_ATTRIBUTES] La colonne « {nom} » vient d'un autre DataFrame, ou a été recalculée. Utilise F.col(\"{nom}\").")

    return Column(lier, nom, colonne=nom)


def _c(x):
    return x if isinstance(x, Column) else col(x)


# ----- Agrégations et fenêtres -----
def _agregat(nom, x, f, type_=None, nuls=False):
    """f reçoit la liste des valeurs non nulles d'un groupe."""
    x = None if x is None else _c(x)

    def interieur(ctx):
        if x is None:
            return (lambda r: 1), "int"
        return x._lier(ctx.ligne())

    def lier(ctx):
        if ctx.cles is None:
            raise AnalysisException(f"[MISSING_GROUP_BY] {nom} est une agrégation : écris-la dans agg(…), ou ajoute .over(fenêtre).")
        g, t = interieur(ctx)

        def h(groupe):
            vs = [g(r) for r in groupe]
            return f(vs if nuls else [v for v in vs if v is not None])

        return h, type_ or t

    return Column(lier, f"{nom}({'1' if x is None else x._nom})", agregat=(interieur, f, type_, nuls))


def _nombre(vs):
    return [v if isinstance(v, (int, float)) else _convertir(v, "double") for v in vs]


def _somme(x):
    c = _agregat("sum", x, lambda v: sum(_nombre(v)) if v else None)
    lier0 = c._lier

    def lier(ctx):
        f, t = lier0(ctx)
        return f, "bigint" if t in ("int", "bigint") else "double"

    c._lier = lier
    return c


def _compter(x):
    return _agregat("count", None if isinstance(x, str) and x == "*" else x if isinstance(x, (str, Column)) else None, len, "bigint")


class WindowSpec:
    def __init__(self, partition=(), ordre=(), cadre=None):
        self.partition, self.ordre, self.cadre = partition, ordre, cadre

    def partitionBy(self, *c):
        return WindowSpec(_plat(c), self.ordre, self.cadre)

    def orderBy(self, *c):
        return WindowSpec(self.partition, _plat(c), self.cadre)

    def rowsBetween(self, a, b):
        if a > b:
            raise AnalysisException("La borne basse de la fenêtre doit être avant la borne haute.")
        return WindowSpec(self.partition, self.ordre, (a, b))


class Window:
    unboundedPreceding, unboundedFollowing, currentRow = -(1 << 63), (1 << 63) - 1, 0
    partitionBy = staticmethod(lambda *c: WindowSpec().partitionBy(*c))
    orderBy = staticmethod(lambda *c: WindowSpec().orderBy(*c))
    rowsBetween = staticmethod(lambda a, b: WindowSpec().rowsBetween(a, b))


def _plat(c):
    return list(c[0]) if len(c) == 1 and isinstance(c[0], (list, tuple)) else list(c)


def _trier(indices, cles, lignes):
    """Tri stable. Les nuls viennent d'abord en ordre croissant, à la fin en décroissant."""
    for f, desc in reversed(cles):
        indices.sort(key=lambda i: ((v := f(lignes[i])) is not None, v), reverse=desc)
    return indices


def _cles_tri(cs, ctx):
    return [(_c(c)._lier(ctx)[0], bool(_c(c)._infos.get("desc"))) for c in cs]


def _sur_fenetre(c, w):
    if not isinstance(w, WindowSpec):
        raise TypeError("over attend une fenêtre : Window.partitionBy(…).orderBy(…).")
    rang, agr = c._infos.get("rang"), c._infos.get("agregat")
    if not rang and not agr:
        raise AnalysisException("[UNSUPPORTED_EXPR_FOR_WINDOW] over s'écrit juste après la fonction : F.round(F.sum(\"ca\").over(w), 2).")
    if rang and not w.ordre:
        raise AnalysisException(f"[WINDOW_FUNCTION_NOT_ORDERED] {c._nom} a besoin d'un ordre : ajoute orderBy à la fenêtre.")

    def lier(ctx):
        if ctx.cles is not None:
            raise AnalysisException("Ici, calcule d'abord le groupBy, puis la fenêtre dans un withColumn.")
        parts = [_c(p)._lier(ctx)[0] for p in w.partition]
        tri = _cles_tri(w.ordre, ctx)
        g, t = agr[0](ctx) if agr else (rang[1]._lier(ctx) if rang[1] is not None else (None, "int"))
        if agr:
            t = agr[2] or ("double" if t == "double" else "bigint" if c._nom.startswith("sum") else t)

        def calculer(lignes):
            groupes, sortie = {}, [None] * len(lignes)
            for i, r in enumerate(lignes):
                groupes.setdefault(tuple(f(r) for f in parts), []).append(i)
            for idx in groupes.values():
                _trier(idx, tri, lignes)
                cles = [tuple(f(lignes[i]) for f, _ in tri) for i in idx]
                if rang:
                    vals = rang[0](cles, [g(lignes[i]) for i in idx] if g else None)
                else:
                    vs, n, vals = [g(lignes[i]) for i in idx], len(idx), []
                    for k in range(n):
                        if w.cadre:
                            a, b = max(0, k + w.cadre[0]), min(n, k + w.cadre[1] + 1)
                        elif tri:
                            if k and cles[k] == cles[k - 1]:
                                vals.append(vals[-1])
                                continue
                            a, b = 0, next((j for j in range(k, n) if cles[j] != cles[k]), n)
                        else:
                            if k:
                                vals.append(vals[0])
                                continue
                            a, b = 0, n
                        vals.append(agr[1]([v for v in vs[a:b] if v is not None or agr[3]] if a < b else []))
                for i, v in zip(idx, vals):
                    sortie[i] = v
            return sortie

        k = len(ctx.cols) + len(ctx.fenetres)
        ctx.fenetres.append(calculer)
        return (lambda r: r[k]), t

    return Column(lier, f"{c._nom} OVER (…)", fenetre=True)


def _rang(nom, f, x=None):
    def lier(ctx):
        raise AnalysisException(f"{nom} est une fonction de fenêtre : ajoute .over(Window.partitionBy(…).orderBy(…)).")

    return Column(lier, nom + "()", rang=(f, x))


def _rangs(dense):
    def f(cles, _):
        sortie = []
        for i, c in enumerate(cles):
            sortie.append(sortie[-1] if i and c == cles[i - 1] else (sortie[-1] + 1 if sortie else 1) if dense else i + 1)
        return sortie

    return f


def _decaler(nom, x, n, defaut):
    return _rang(nom, lambda c, v: [v[i - n] if 0 <= i - n < len(v) else defaut for i in range(len(v))], _c(x))


def _quand(cas, sinon):
    if any(not isinstance(c, Column) for c, _ in cas):
        raise TypeError("F.when attend une condition sur une colonne, comme F.col(\"prix\") < 5.")
    paires, dernier = [(c, _lit(v)) for c, v in cas], _lit(sinon)

    def lier(ctx):
        ps = [(c._lier(ctx)[0], v._lier(ctx)) for c, v in paires]
        d, td = dernier._lier(ctx)

        def h(r):
            for c, (v, _) in ps:
                if c(r):
                    return v(r)
            return d(r)

        return h, ps[0][1][1] if ps else td

    return Column(lier, "CASE WHEN …", cas=cas if sinon is None else None)


def _formater(d, motif):
    def bloc(m):
        x = m[0]
        if x[0] == "Y":
            raise AnalysisException("[INCONSISTENT_BEHAVIOR_CROSS_VERSION] Y est l'année de la semaine : Spark 4 refuse « YYYY ». Écris « yyyy ».")
        if x[0] == "D":
            raise AnalysisException("« D » est le jour de l'année. Pour le jour du mois, écris « dd ».")
        valeurs = {"y": d.year, "M": d.month, "d": d.day, "m": 0, "H": 0, "s": 0}
        if x[0] not in valeurs or len(x) > 4 or x[0] == "M" and len(x) > 2:
            raise AnalysisException(f"Le motif « {x} » n'est pas simulé ici.")
        return str(valeurs[x[0]])[-2:] if x == "yy" else str(valeurs[x[0]]).zfill(len(x))

    return re.sub(r"([A-Za-z])\1*", bloc, motif)


def _udf(f=None, returnType="string"):
    if not callable(f):
        t = f or returnType
        return lambda g: _udf(g, t)
    t = _type(returnType.nom if hasattr(returnType, "nom") else returnType)
    nom = getattr(f, "__name__", "udf")
    return lambda *args: _fonction([_c(a) for a in args], f, t, f"{nom}(…)", nuls=True, udf=nom)


def _eclater(x, garder):
    c = _c(x)
    return Column(lambda ctx: _refus_eclater(), "col", eclater=(c, garder))


def _refus_eclater():
    raise AnalysisException("[UNSUPPORTED_GENERATOR] explode s'écrit seul dans select ou withColumn.")


def _taille(x):
    return _fonction([_c(x)], lambda v: -1 if v is None else len(v), "int", "size", nuls=True)


def _date(x):
    return _fonction([_c(x)], lambda v: _convertir(v, "date"), "date", _c(x)._nom)


def _minmax(nom, f):
    return lambda x: _agregat(nom, x, lambda v: f(v) if v else None)


def _moyenne(x):
    return _agregat("avg", x, lambda v: sum(_nombre(v)) / len(v) if v else None, "double")


def _distincts(*xs):
    if len(xs) == 1:
        return _agregat("count(DISTINCT)", xs[0], lambda v: len(set(v)), "bigint")
    return _agregat("count(DISTINCT)", _fonction([_c(x) for x in xs], lambda *v: v, "string", "…"), lambda v: len(set(v)), "bigint")


F = types.ModuleType("pyspark.sql.functions")
F.__dict__.update(
    col=col, column=col, lit=_lit, udf=_udf,
    sum=_somme, count=_compter, avg=_moyenne, mean=_moyenne, min=_minmax("min", min), max=_minmax("max", max),
    countDistinct=_distincts, count_distinct=_distincts,
    collect_list=lambda x: _agregat("collect_list", x, list), collect_set=lambda x: _agregat("collect_set", x, lambda v: list(dict.fromkeys(v))),
    round=lambda c, scale=0: _fonction([_c(c)], lambda v: _arrondir(v, scale), lambda t: t[0], f"round({_c(c)._nom}, {scale})"),
    abs=lambda c: _fonction([_c(c)], abs, lambda t: t[0], f"abs({_c(c)._nom})"),
    when=lambda cond, v: _quand([(cond, v)], None),
    coalesce=lambda *c: _fonction([_c(x) for x in c], lambda *v: next((x for x in v if x is not None), None), lambda t: t[0], "coalesce(…)", nuls=True),
    concat=lambda *c: _fonction([_c(x) for x in c], lambda *v: "".join(_convertir(x, "string") for x in v), "string", "concat(…)"),
    upper=lambda c: _fonction([_c(c)], str.upper, "string", f"upper({_c(c)._nom})"),
    lower=lambda c: _fonction([_c(c)], str.lower, "string", f"lower({_c(c)._nom})"),
    trim=lambda c: _fonction([_c(c)], str.strip, "string", f"trim({_c(c)._nom})"),
    length=lambda c: _fonction([_c(c)], len, "int", f"length({_c(c)._nom})"),
    size=_taille, explode=lambda c: _eclater(c, False), explode_outer=lambda c: _eclater(c, True),
    array_contains=lambda c, x: _fonction([_c(c)], lambda v: x in v, "boolean", "array_contains(…)"),
    to_date=_date, year=lambda c: _fonction([_date(c)], lambda d: d.year, "int", "year"), month=lambda c: _fonction([_date(c)], lambda d: d.month, "int", "month"),
    dayofmonth=lambda c: _fonction([_date(c)], lambda d: d.day, "int", "dayofmonth"),
    date_format=lambda c, motif: _fonction([_date(c)], lambda d: _formater(d, motif), "string", f"date_format({_c(c)._nom}, {motif})"),
    row_number=lambda: _rang("row_number", lambda c, _: list(range(1, len(c) + 1))), rank=lambda: _rang("rank", _rangs(False)), dense_rank=lambda: _rang("dense_rank", _rangs(True)),
    lag=lambda c, offset=1, default=None: _decaler("lag", c, offset, default), lead=lambda c, offset=1, default=None: _decaler("lead", c, -offset, default),
    desc=lambda c: _c(c).desc(), asc=lambda c: _c(c).asc(), broadcast=lambda df: df._copie(diffuse=True),
)

# ----- Plans, simplifiés -----
_uid = itertools.count(1)


def _noeud(texte, *enfants, **infos):
    return {"texte": texte, "enfants": enfants, **infos}


def _echange(detail, enfant):
    return _noeud(f"Exchange {detail}", enfant, echange=True)


def _a_un_echange(n):
    return n.get("echange") or any(_a_un_echange(e) for e in n["enfants"])


def _ecrire_plan(n, niveau=0):
    t = n["texte"]
    if "scan" in n:
        t += f" PartitionFilters: [{', '.join(n['pf'])}], PushedFilters: [{', '.join(n['push'])}]"
    lignes = [("   " * (niveau - 1) + "+- " if niveau else "") + t]
    for e in n["enfants"]:
        lignes += _ecrire_plan(e, niveau + 1)
    return lignes


# ----- DataFrame -----
JOINTURES = {"inner": "inner", "left": "left", "leftouter": "left", "right": "right", "rightouter": "right", "outer": "full", "full": "full", "fullouter": "full", "leftsemi": "semi", "semi": "semi", "leftanti": "anti", "anti": "anti", "cross": "cross"}


class DataFrame:
    def __init__(self, session, cols, produire, plan, diffuse=False):
        self.__dict__.update(_s=session, _cols=cols, _produire=produire, _plan=plan, _diffuse=diffuse, _memo=None)

    # Un DataFrame ne calcule rien avant une action.
    def _lignes(self):
        if self._memo is None:
            self.__dict__["_memo"] = self._produire()
        return self._memo

    def _copie(self, **k):
        d = DataFrame(self._s, self._cols, self._lignes, self._plan, self._diffuse)
        d.__dict__.update({"_" + n: v for n, v in k.items()})
        return d

    def _suite(self, cols, produire, plan):
        return DataFrame(self._s, cols, produire, plan)

    def __setattr__(self, n, v):
        raise AttributeError("Un DataFrame est immuable : écris df = df.withColumn(…).")

    def __getattr__(self, n):
        if n.startswith("_"):
            raise AttributeError(n)
        for c in self._cols:
            if c[0] == n:
                return _col_de(c[2], n)
        raise AttributeError(f"Un DataFrame n'a ni méthode ni colonne « {n} » (ou elle n'est pas simulée ici).")

    def __getitem__(self, n):
        if isinstance(n, (list, tuple)):
            return self.select(*n)
        if isinstance(n, Column):
            return self.filter(n)
        i, champs = _chercher(self._cols, n)
        return col(n) if champs else _col_de(self._cols[i][2], n)

    def __repr__(self):
        return "DataFrame[" + ", ".join(f"{n}: {t}" for n, t, _ in self._cols) + "]"

    columns = property(lambda self: [c[0] for c in self._cols])
    dtypes = property(lambda self: [(c[0], c[1]) for c in self._cols])

    # Transformations
    def select(self, *cs):
        ctx, choix, eclats = _Ctx(self._cols), [], []
        for c in _plat(cs):
            if isinstance(c, str) and c == "*":
                choix += [(operator.itemgetter(i), x) for i, x in enumerate(self._cols)]
                continue
            c = _c(c)
            e = c._infos.get("eclater")
            if e:
                f, t = e[0]._lier(ctx)
                if not t.startswith("array<"):
                    raise AnalysisException(f"[DATATYPE_MISMATCH] explode attend un tableau, pas {t}.")
                eclats.append((len(choix), e[1]))
                choix.append((f, (c._nom, t[6:-1], next(_uid))))
                continue
            f, t = c._lier(ctx)
            simple = c._infos.get("colonne")
            uid = next((x[2] for x in self._cols if x[0] == simple == c._nom), None) or next(_uid)
            choix.append((f, (c._nom, t, uid)))
        if len(eclats) > 1:
            raise AnalysisException("[UNSUPPORTED_GENERATOR] Un seul explode par select.")
        fs = [f for f, _ in choix]

        def produire():
            lignes = _etendre(self._lignes(), ctx)
            sortie = [tuple(f(r) for f in fs) for r in lignes]
            for k, garder in eclats:
                sortie = [r[:k] + (v,) + r[k + 1:] for r in sortie for v in (r[k] or ([None] if garder else []))]
            return sortie

        plan = self._plan
        if ctx.fenetres:
            plan = _noeud("Window", _noeud("Sort", _echange("hashpartitioning / SinglePartition", plan)))
        if eclats:
            plan = _noeud("Generate explode", plan)
        if ctx.udf:
            plan = _noeud(f"BatchEvalPython [{', '.join(ctx.udf)}]", plan)
        return self._suite([c for _, c in choix], produire, _noeud(f"Project [{', '.join(c[0] for _, c in choix)}]", plan))

    def withColumn(self, nom, c):
        if not isinstance(c, Column):
            raise TypeError("withColumn attend une colonne : pour une constante, écris F.lit(…).")
        existe = [x for x in self._cols if x[0] == nom]
        autres = [c.alias(nom) if x[0] == nom else _col_de(x[2], x[0]) for x in self._cols]
        return self.select(*autres, *([] if existe else [c.alias(nom)]))

    def withColumnRenamed(self, avant, apres):
        return self._suite([(apres if n == avant else n, t, u) for n, t, u in self._cols], self._lignes, self._plan)

    def drop(self, *noms):
        partis = {n._nom if isinstance(n, Column) else n for n in noms}
        return self.select(*[_col_de(u, n) for n, _, u in self._cols if n not in partis])

    def filter(self, cond):
        if isinstance(cond, str):
            texte = cond

            def produire():
                garde = {r[0] for r in self._s._sql(f"SELECT _n FROM _filtre WHERE {texte}", {"_filtre": self}, numero=True)[1]}
                return [r for i, r in enumerate(self._lignes()) if i in garde]

            return self._suite(self._cols, produire, _noeud(f"Filter ({texte})", self._plan))
        if not isinstance(cond, Column):
            raise TypeError("filter attend une condition sur une colonne, comme F.col(\"magasin\") == \"Paris\".")
        ctx = _Ctx(self._cols)
        f, t = cond._lier(ctx)
        if t != "boolean":
            raise AnalysisException(f"[DATATYPE_MISMATCH] filter attend une condition vraie ou fausse, pas une colonne {t}.")
        if ctx.fenetres:
            raise AnalysisException("[UNSUPPORTED_WINDOW] Une fenêtre ne va pas dans filter : ajoute d'abord la colonne avec withColumn.")
        plan, reste = self._plan, True
        base = plan["enfants"][0] if plan["texte"].startswith("Filter") else plan
        if "scan" in base and cond._infos.get("filtres"):
            pf, push = [], []
            for c, op, v in cond._infos["filtres"]:
                (pf if c in base["part"] else push).append(f"{op}({c},{v})")
            scan = {**base, "pf": base["pf"] + pf, "push": base["push"] + push}
            plan = {**plan, "enfants": (scan,)} if base is not plan else scan
            reste = bool(push)
        if ctx.udf:
            plan = _noeud(f"BatchEvalPython [{', '.join(ctx.udf)}]", plan)
        return self._suite(self._cols, lambda: [r for r in self._lignes() if f(r)], _noeud(f"Filter {cond._nom}", plan) if reste else plan)

    where = filter

    def groupBy(self, *cs):
        return Groupe(self, [_c(c) for c in _plat(cs)])

    groupby = groupBy

    def agg(self, *cs):
        return Groupe(self, []).agg(*cs)

    def orderBy(self, *cs, ascending=True):
        cs = _plat(cs)
        ctx = _Ctx(self._cols)
        cles = _cles_tri(cs, ctx)
        if ascending is not True:
            sens = ascending if isinstance(ascending, list) else [ascending] * len(cles)
            cles = [(f, not s) for (f, _), s in zip(cles, sens)]

        def produire():
            r = self._lignes()
            return [r[i] for i in _trier(list(range(len(r))), cles, r)]

        return self._suite(self._cols, produire, _noeud("Sort", _echange("rangepartitioning", self._plan)))

    sort = orderBy

    def limit(self, n):
        return self._suite(self._cols, lambda: self._lignes()[:n], _noeud(f"GlobalLimit {n}", self._plan))

    def dropDuplicates(self, noms=None):
        idx = [_chercher(self._cols, n)[0] for n in noms] if noms else list(range(len(self._cols)))

        def produire():
            vus = {}
            for r in self._lignes():
                vus.setdefault(tuple(repr(r[i]) for i in idx), r)
            return list(vus.values())

        return self._suite(self._cols, produire, _noeud("HashAggregate", _echange("hashpartitioning", self._plan)))

    drop_duplicates = dropDuplicates

    def distinct(self):
        return self.dropDuplicates()

    def union(self, autre):
        if len(autre._cols) != len(self._cols):
            raise AnalysisException("[NUM_COLUMNS_MISMATCH] union demande le même nombre de colonnes.")
        return self._suite(self._cols, lambda: self._lignes() + autre._lignes(), _noeud("Union", self._plan, autre._plan))

    def crossJoin(self, autre):
        return self.join(autre, how="cross")

    def join(self, autre, on=None, how="inner"):
        if not isinstance(autre, DataFrame):
            raise TypeError("join attend un DataFrame en premier.")
        genre = JOINTURES.get(str(how).lower().replace("_", ""))
        if genre is None:
            raise AnalysisException(f"[UNSUPPORTED_JOIN_TYPE] Type de jointure inconnu : « {how} ». Choix : inner, left, right, full, left_semi, left_anti, cross.")
        g, d = self._cols, [(n, t, next(_uid)) if u in {x[2] for x in self._cols} else (n, t, u) for n, t, u in autre._cols]
        noms, cond, cle_g, cle_d = None, None, None, None
        if on is not None and not isinstance(on, Column) and not (isinstance(on, list) and on and isinstance(on[0], Column)):
            noms = [on] if isinstance(on, str) else list(on)
            ig, id_ = [_chercher(g, n)[0] for n in noms], [_chercher(d, n)[0] for n in noms]
            cle_g, cle_d = (lambda r: tuple(r[i] for i in ig)), (lambda r: tuple(r[i] for i in id_))
        elif on is not None:
            if isinstance(on, list):
                on = on[0] if len(on) == 1 else __import__("functools").reduce(operator.and_, on)
            cond = on._lier(_Ctx(g + d))[0]
            for a, b in ([on._infos["egalite"], on._infos["egalite"][::-1]] if "egalite" in on._infos else []):
                with contextlib.suppress(AnalysisException):
                    fa, fb = a._lier(_Ctx(g))[0], b._lier(_Ctx(d))[0]
                    cle_g, cle_d = (lambda r: (fa(r),)), (lambda r: (fb(r),))
                    break

        def produire():
            gauche, droite = _materiel(self), _materiel(autre)
            if cle_g:
                table = {}
                for j, r in enumerate(droite):
                    k = cle_d(r)
                    if None not in k:
                        table.setdefault(k, []).append(j)
                trouver = lambda r: table.get(cle_g(r), [])
            else:
                trouver = lambda r: [j for j, x in enumerate(droite) if cond is None or cond(r + x)]
            if genre in ("semi", "anti"):
                return [r for r in gauche if bool(trouver(r)) == (genre == "semi")]
            sortie, pris, vide = [], set(), (None,) * len(d)
            for r in gauche:
                js = trouver(r)
                pris.update(js)
                sortie += [r + droite[j] for j in js] or ([r + vide] if genre in ("left", "full") else [])
            if genre in ("right", "full"):
                sortie += [(None,) * len(g) + r for j, r in enumerate(droite) if j not in pris]
            if noms:
                # Joindre par nom : une seule colonne clé, placée en premier.
                rg, rd = [i for i in range(len(g)) if i not in ig], [i for i in range(len(d)) if i not in id_]
                sortie = [tuple(r[a] if r[a] is not None else r[len(g) + b] for a, b in zip(ig, id_)) + tuple(r[i] for i in rg) + tuple(r[len(g) + i] for i in rd) for r in sortie]
            return sortie

        if genre in ("semi", "anti"):
            cols = g
        elif noms:
            cols = [g[i] for i in ig] + [c for i, c in enumerate(g) if i not in ig] + [c for i, c in enumerate(d) if i not in id_]
        else:
            cols = g + d
        nom_genre = {"inner": "Inner", "left": "LeftOuter", "right": "RightOuter", "full": "FullOuter", "semi": "LeftSemi", "anti": "LeftAnti", "cross": "Cross"}[genre]
        if cle_g is None:
            plan = _noeud(f"BroadcastNestedLoopJoin {nom_genre}", self._plan, _noeud("BroadcastExchange", autre._plan))
        elif (autre._diffuse or self._diffuse or self._s.conf.get("spark.sql.autoBroadcastJoinThreshold") != "-1") and genre != "full":
            plan = _noeud(f"BroadcastHashJoin {nom_genre}", self._plan, _noeud("BroadcastExchange", autre._plan, echange=True))
        else:
            plan = _noeud(f"SortMergeJoin {nom_genre}", *(_noeud("Sort", _echange("hashpartitioning", x._plan)) for x in (self, autre)))
        return self._suite(cols, produire, plan)

    # Actions
    def collect(self):
        noms = self.columns
        return [_ligne(noms, r) for r in self._lignes()]

    def count(self):
        return len(self._lignes())

    def take(self, n):
        return self.collect()[:n]

    def head(self, n=None):
        return self.first() if n is None else self.take(n)

    def first(self):
        return (self.take(1) or [None])[0]

    def isEmpty(self):
        return not self._lignes()

    def show(self, n=20, truncate=True):
        larg = 20 if truncate is True else truncate or 10_000
        texte = lambda v: "NULL" if v is None else "{" + ", ".join(map(texte, v)) + "}" if isinstance(v, Row) else "[" + ", ".join(map(texte, v)) + "]" if isinstance(v, list) else _convertir(v, "string")
        coupe = lambda s: s if len(s) <= larg else s[: larg - 3] + "..."
        table = [self.columns] + [[coupe(texte(v)) for v in r] for r in self._lignes()[:n]]
        tailles = [max(3, *(len(l[i]) for l in table)) for i in range(len(self._cols))]
        barre = "+" + "+".join("-" * t for t in tailles) + "+"
        print(barre, *("|" + "|".join(v.rjust(t) for v, t in zip(l, tailles)) + "|" for l in table[:1]), barre, sep="\n")
        for l in table[1:]:
            print("|" + "|".join(v.rjust(t) for v, t in zip(l, tailles)) + "|")
        print(barre)
        if self.count() > n:
            print(f"seulement les {n} premières lignes")

    def printSchema(self):
        longs = {"int": "integer", "bigint": "long"}
        print("root")
        for n, t, _ in self._cols:
            if t.startswith("struct<"):
                print(f" |-- {n}: struct (nullable = true)")
                for x in t[7:-1].split(","):
                    a, b = x.split(":")
                    print(f" |    |-- {a}: {longs.get(b, b)} (nullable = true)")
            elif t.startswith("array<"):
                print(f" |-- {n}: array (nullable = true)\n |    |-- element: {t[6:-1]} (containsNull = true)")
            else:
                print(f" |-- {n}: {longs.get(t, t)} (nullable = true)")

    def explain(self, *_, **__):
        print("== Physical Plan == (simplifié par le site)")
        lignes = _ecrire_plan(self._plan, 1 if _a_un_echange(self._plan) else 0)
        print("\n".join((["AdaptiveSparkPlan isFinalPlan=false"] if _a_un_echange(self._plan) else []) + lignes))

    def cache(self):
        return self

    persist = unpersist = lambda self, *_: self

    def createOrReplaceTempView(self, nom):
        self._s._vues[nom.lower()] = self

    @property
    def write(self):
        return Ecrivain(self)


def _materiel(df):
    return df._lignes()


def _etendre(lignes, ctx):
    """Ajoute à la fin de chaque ligne les valeurs des fenêtres."""
    for calculer in ctx.fenetres:
        lignes = [r + (v,) for r, v in zip(lignes, calculer(lignes))]
    return lignes


class Groupe:
    def __init__(self, df, cles, pivot=None):
        self.df, self.cles, self._pivot = df, cles, pivot

    def pivot(self, nom, valeurs=None):
        i, champs = _chercher(self.df._cols, nom)
        f, _ = _lire(_Ctx(self.df._cols), i, champs)
        if valeurs is None:
            valeurs = sorted({f(r) for r in self.df._lignes()} - {None})
        return Groupe(self.df, self.cles, (f, valeurs))

    def agg(self, *cs):
        if len(cs) == 1 and isinstance(cs[0], dict):
            cs = [getattr(F, f)(c) for c, f in cs[0].items()]
        cs = _plat(cs)
        if not cs or not all(isinstance(c, Column) for c in cs):
            raise TypeError("agg attend des agrégations, comme F.sum(\"quantite\").alias(\"total\").")
        df, ctx = self.df, _Ctx(self.df._cols)
        liees = [c._lier(ctx) for c in self.cles]
        fk = [f for f, _ in liees]
        simples = {_chercher(df._cols, c._infos["colonne"])[0] for c in self.cles if "colonne" in c._infos and "." not in c._infos["colonne"]}
        ctx_agg = _Ctx(df._cols, simples)
        aggs = [c._lier(ctx_agg) for c in cs]
        cols = [(c._nom, t, next((x[2] for x in df._cols if x[0] == c._infos.get("colonne") == c._nom), None) or next(_uid)) for c, (_, t) in zip(self.cles, liees)]
        fa = [f for f, _ in aggs]
        if self._pivot:
            fp, valeurs = self._pivot
            for v in valeurs:
                cols += [(str(v) if len(cs) == 1 else f"{v}_{c._nom}", t, next(_uid)) for c, (_, t) in zip(cs, aggs)]
        else:
            cols += [(c._nom, t, next(_uid)) for c, (_, t) in zip(cs, aggs)]

        def produire():
            lignes, groupes = df._lignes(), {}
            if len(fk) == 1:
                f = fk[0]
                for r in lignes:
                    groupes.setdefault((f(r),), []).append(r)
            else:
                for r in lignes:
                    groupes.setdefault(tuple(f(r) for f in fk), []).append(r)
            if not fk and not groupes:
                groupes[()] = []
            if not self._pivot:
                return [k + tuple(f(g) for f in fa) for k, g in groupes.items()]
            sortie = []
            for k, g in groupes.items():
                par = {}
                for r in g:
                    par.setdefault(fp(r), []).append(r)
                sortie.append(k + tuple(f(par[v]) if v in par else None for v in valeurs for f in fa))
            return sortie

        noms = ", ".join(c._nom for c in self.cles)
        partiel = _noeud(f"HashAggregate(keys=[{noms}], functions=[{', '.join('partial_' + c._nom for c in cs)}])", df._plan)
        return df._suite(cols, produire, _noeud(f"HashAggregate(keys=[{noms}], functions=[{', '.join(c._nom for c in cs)}])", _echange(f"hashpartitioning({noms})" if noms else "SinglePartition", partiel)))

    def count(self):
        return self.agg(_compter("*").alias("count"))

    sum = lambda self, *c: self.agg(*[_somme(x) for x in c])
    avg = mean = lambda self, *c: self.agg(*[_moyenne(x) for x in c])
    min = lambda self, *c: self.agg(*[F.min(x) for x in c])
    max = lambda self, *c: self.agg(*[F.max(x) for x in c])


# ----- Lecture, écriture, session -----
class Lecteur:
    def __init__(self, s, options=None, schema=None):
        self.s, self.o, self.sch = s, options or {}, schema

    def option(self, cle, valeur):
        return Lecteur(self.s, {**self.o, cle.lower(): str(valeur).lower()}, self.sch)

    def options(self, **k):
        r = self
        for c, v in k.items():
            r = r.option(c, v)
        return r

    def schema(self, s):
        return Lecteur(self.s, self.o, _ddl(s))

    def csv(self, chemin_, header=None, inferSchema=None, schema=None):
        r = self
        for c, v in (("header", header), ("inferSchema", inferSchema)):
            r = r if v is None else r.option(c, v)
        return (r.schema(schema) if schema else r)._csv(chemin_)

    def _csv(self, chemin_):
        nom = _nom_fichier(chemin_)
        if nom not in TABLES:
            raise AnalysisException(f"[PATH_NOT_FOUND] Le fichier « {chemin_} » n'existe pas. Écris chemin(\"ventes.csv\").")
        noms, typ, _ = TABLES[nom]
        entete = self.o.get("header") == "true"
        if self.sch:
            cols = self.sch
        elif entete:
            cols = [(n, t if self.o.get("inferschema") == "true" else "string") for n, t in zip(noms, typ)]
        else:
            cols = [(f"_c{i}", "string") for i in range(len(noms))]

        def produire():
            brut = _donnees(nom)
            ts = [t for _, t in cols]
            if ts == typ:
                lignes = brut
            else:
                lignes = [tuple(_convertir(str(v), t, False) for v, t in zip(r, ts)) + (None,) * (len(ts) - len(r)) for r in brut]
            return lignes if entete else [tuple(_convertir(n, t, False) for n, t in zip(noms, ts)), *lignes]

        return self.s._scan(cols, produire, "csv", nom)

    def json(self, chemin_):
        if _nom_fichier(chemin_) != "evenements.json":
            raise AnalysisException(f"[PATH_NOT_FOUND] Le fichier JSON « {chemin_} » n'existe pas. Écris chemin(\"evenements.json\").")
        cols = [("date", "string"), ("id", "bigint"), ("montant", "double"), ("tags", "array<string>"), ("type", "string"), ("utilisateur", "struct<id:bigint,pays:string>")]
        return self.s._scan(cols, lambda: _donnees("evenements.json"), "json", "evenements.json")

    def parquet(self, chemin_):
        nom = _nom_fichier(chemin_)
        if nom not in self.s._parquets:
            raise AnalysisException(f"[PATH_NOT_FOUND] Aucun dossier Parquet « {nom} » : écris-le d'abord.")
        cols, lignes, part = self.s._parquets[nom]
        ordre = [i for i, c in enumerate(cols) if c[0] not in part] + [i for p in part for i, c in enumerate(cols) if c[0] == p]
        return self.s._scan([cols[i][:2] for i in ordre], lambda: [tuple(r[i] for i in ordre) for r in lignes], "parquet", nom, part)

    def load(self, chemin_):
        return self.parquet(chemin_)


class Ecrivain:
    def __init__(self, df, mode="error", part=()):
        self.df, self._mode, self._part = df, mode, part

    def mode(self, m):
        if m not in ("error", "errorifexists", "overwrite", "append", "ignore"):
            raise AnalysisException(f"[INVALID_SAVE_MODE] Mode inconnu : « {m} ».")
        return Ecrivain(self.df, m, self._part)

    def partitionBy(self, *noms):
        noms = _plat(noms)
        for n in noms:
            _chercher(self.df._cols, n)
        return Ecrivain(self.df, self._mode, noms)

    def parquet(self, chemin_):
        ps, nom = self.df._s._parquets, _nom_fichier(chemin_)
        if nom in ps and self._mode.startswith("error"):
            raise AnalysisException(f"[PATH_ALREADY_EXISTS] Le dossier « {nom} » existe déjà. Ajoute mode(\"overwrite\") pour l'écraser.")
        if nom in ps and self._mode == "ignore":
            return
        avant = ps[nom][1] if nom in ps and self._mode == "append" else []
        ps[nom] = (self.df._cols, avant + self.df._lignes(), list(self._part))

    save = parquet


class SparkSession:
    def __init__(self):
        self._vues, self._parquets, self._conf, self.version = {}, {}, {}, "simulé"
        self.conf = types.SimpleNamespace(set=lambda c, v: self._conf.__setitem__(c, str(v)), get=lambda c, d=None: self._conf.get(c, d), unset=lambda c: self._conf.pop(c, None))
        self.catalog = types.SimpleNamespace(listTables=lambda: [types.SimpleNamespace(name=n) for n in sorted(self._vues)], dropTempView=lambda n: self._vues.pop(n.lower(), None) is not None)

    read = property(Lecteur)

    def _scan(self, cols, produire, format_, nom, part=()):
        return DataFrame(self, [(n, t, next(_uid)) for n, t in cols], produire, _noeud(f"FileScan {format_} {nom} [{', '.join(n for n, _ in cols)}]", scan=True, pf=[], push=[], part=part))

    def createDataFrame(self, lignes, schema=None):
        noms_dict = list(lignes)
        lignes = [tuple(r.values()) if isinstance(r, dict) else tuple(r) if isinstance(r, (list, tuple)) else (r,) for r in noms_dict]
        if isinstance(schema, (str, StructType)):
            cols = _ddl(schema)
            attendus = {"int": int, "bigint": int, "double": float, "string": str, "date": datetime.date, "boolean": bool}
            for r in lignes:
                for v, (n, t) in zip(r, cols):
                    if v is not None and type(v) is not attendus[t]:
                        raise TypeError(f"[CANNOT_ACCEPT_OBJECT_IN_TYPE] La colonne « {n} » est {t.upper()}, mais reçoit {v!r}.")
        else:
            if schema is None and noms_dict and isinstance(noms_dict[0], (dict, Row)):
                schema = list(noms_dict[0]) if isinstance(noms_dict[0], dict) else noms_dict[0].__fields__
            noms = schema or [f"_{i + 1}" for i in range(len(lignes[0]))]
            cols = [(n, _type_colonne(r[i] for r in lignes)) for i, n in enumerate(noms)]
        return DataFrame(self, [(n, t, next(_uid)) for n, t in cols], lambda: lignes, _noeud(f"LocalTableScan [{', '.join(n for n, _ in cols)}]"))

    def range(self, a, b=None):
        a, b = (0, a) if b is None else (a, b)
        return self.createDataFrame([(i,) for i in range(a, b)], ["id"])

    def table(self, nom):
        return self.sql(f"SELECT * FROM {nom}")

    def _sql(self, requete, vues, numero=False):
        base = sqlite3.connect(":memory:")
        try:
            motif = lambda f: lambda d, *a: None if d is None else f(datetime.date.fromisoformat(d), *a)
            for nom, n, f in (("date_format", 2, _formater), ("year", 1, lambda d: d.year), ("month", 1, lambda d: d.month)):
                base.create_function(nom, n, motif(f))
            dates = set()
            for nom, df in vues.items():
                if not re.search(rf"\b{nom}\b", requete, re.I):
                    continue
                garde = [i for i, c in enumerate(df._cols) if c[1] in CONNUS]
                dates |= {df._cols[i][0] for i in garde if df._cols[i][1] == "date"}
                sql_type = {"double": "REAL", "string": "TEXT", "date": "TEXT"}
                champs = [f'"{df._cols[i][0]}" {sql_type.get(df._cols[i][1], "INTEGER")}' for i in garde] + (["_n INTEGER"] if numero else [])
                base.execute(f'CREATE TABLE "{nom}" ({", ".join(champs)})')
                quand = {i for i in garde if df._cols[i][1] == "date"}
                base.executemany(f'INSERT INTO "{nom}" VALUES ({", ".join("?" * len(champs))})', ((*(str(r[i]) if i in quand and r[i] is not None else r[i] for i in garde), *([k] if numero else [])) for k, r in enumerate(df._lignes())))
            cur = base.execute(requete)
            lignes, noms = cur.fetchall(), [d[0] for d in cur.description or []]
            for k, n in enumerate(noms):
                if n in dates:
                    lignes = [(*r[:k], _convertir(r[k], "date", False), *r[k + 1:]) for r in lignes]
            return noms, lignes
        except sqlite3.Error as e:
            t = str(e)
            m = re.match(r"no such (table|column|function): (.+)", t)
            if m and m[1] == "table":
                raise AnalysisException(f"[TABLE_OR_VIEW_NOT_FOUND] La vue « {m[2]} » n'existe pas. Crée-la avec createOrReplaceTempView.") from None
            if m and m[1] == "column":
                raise AnalysisException(f"[UNRESOLVED_COLUMN] La colonne « {m[2]} » n'existe pas dans cette requête.") from None
            if t.startswith("ambiguous column name"):
                raise AnalysisException(f"[AMBIGUOUS_REFERENCE] « {t.split(': ')[1]} » existe dans deux tables : précise laquelle, comme c.id_client.") from None
            if "misuse of aliased window" in t or "misuse of window" in t:
                raise AnalysisException("WHERE passe avant la fenêtre. Mets la requête dans une sous-requête, puis filtre sur le rang.") from None
            if "misuse of aggregate" in t:
                raise AnalysisException("Une agrégation ne va pas dans WHERE : utilise HAVING, après GROUP BY.") from None
            raise AnalysisException(f"[PARSE_SYNTAX_ERROR] Requête SQL refusée : {t}.") from None
        finally:
            base.close()

    def sql(self, requete):
        requete = requete.strip().rstrip(";")
        noms, lignes = self._sql(requete, dict(self._vues))
        cols = [(n, _type_colonne(r[i] for r in lignes), next(_uid)) for i, n in enumerate(noms)]
        return DataFrame(self, cols, lambda: lignes, _noeud("Requête SQL (calculée par SQLite : plan non simulé)"))

    def stop(self):
        pass


# ----- Données du TP : mêmes générateurs, mêmes graines -----
MAGASINS = ["Paris", "Lyon", "Marseille", "Nanterre", "Lille", "Nantes"]
TABLES = {
    "ventes.csv": (["id_vente", "date", "magasin", "produit", "categorie", "quantite", "prix_unitaire"], ["int", "date", "string", "string", "string", "int", "double"], "ventes"),
    "clients.csv": (["id_client", "nom", "ville", "date_inscription"], ["int", "string", "string", "date"], "clients"),
    "commandes.csv": (["id_commande", "id_client", "date", "montant"], ["int", "int", "date", "double"], "commandes"),
    "serie.csv": (["t", "valeur"], ["int", "double"], "serie"),
    "produits.csv": (["produit", "fournisseur", "poids_g"], ["string", "string", "int"], "produits"),
}
_CACHE = {}


def _ventes():
    g = random.Random(2026)
    for _ in range(3000):
        g.choice([None] * 12)
    produits = [("clavier", "Informatique", 25.0), ("souris", "Informatique", 15.0), ("ecran", "Informatique", 180.0), ("casque", "Audio", 60.0), ("enceinte", "Audio", 90.0), ("micro", "Audio", 45.0), ("cafe", "Alimentation", 6.0), ("the", "Alimentation", 5.0), ("biscuits", "Alimentation", 3.0), ("stylo", "Papeterie", 2.0), ("cahier", "Papeterie", 4.0), ("agenda", "Papeterie", 12.0)]
    jours = [datetime.date(2025, 1, 1) + datetime.timedelta(days=i) for i in range(365)]
    for i in range(1, 60001):
        m = g.choices(MAGASINS, [40, 18, 14, 12, 9, 7])[0]
        p, c, px = g.choice(produits)
        q = g.randint(1, 5)
        px = round(px * g.uniform(0.9, 1.1), 2)
        yield i, jours[g.randint(0, 364)], m, p, c, q, px


def _clients():
    g = random.Random(7)
    prenoms = ["Alice", "Bruno", "Chloe", "David", "Emma", "Farid", "Gaelle", "Hugo", "Ines", "Jules", "Karim", "Lea", "Malik", "Nora", "Oscar", "Paula", "Quentin", "Rania", "Samir", "Theo", "Ursula", "Victor", "Yasmine", "Zoe"]
    clients = []
    for i in range(1, 221):
        d = datetime.date(2022, 1, 1) + datetime.timedelta(days=g.randint(0, 3 * 365))
        clients.append((i, g.choice(prenoms), g.choice([*MAGASINS, "Toulouse"]), d))
    commandes = []
    for i in range(1, 5001):
        c = g.randint(900, 904) if i % 200 == 0 else g.randint(1, 200)
        d = datetime.date(2025, 1, 1) + datetime.timedelta(days=g.randint(0, 364))
        commandes.append((i, c, d, round(g.uniform(5, 500), 2)))
    return clients, commandes


def _serie():
    g = random.Random(19)
    return [(t, round(100 + 0.05 * t + g.uniform(-20, 20), 2)) for t in range(1, 1001)]


def _evenements():
    g, sortie = random.Random(23), []
    tags = ["promo", "nouveau", "mobile", "web", "fidelite", "cadeau"]
    for i in range(1, 2001):
        t = g.choices(["vue", "clic", "achat"], [60, 30, 10])[0]
        u = _ligne(["id", "pays"], (g.randint(1, 150), g.choice(["FR", "FR", "FR", "BE", "CH", "CA"])))
        d = str(datetime.date(2025, 1, 1) + datetime.timedelta(days=g.randint(0, 364)))
        e = g.sample(tags, g.randint(0, 3))
        sortie.append((d, i, round(g.uniform(5, 200), 2) if t == "achat" else None, e, t, u))
    return sortie


def _donnees(nom):
    if nom not in _CACHE:
        if nom in ("clients.csv", "commandes.csv"):
            _CACHE["clients.csv"], _CACHE["commandes.csv"] = _clients()
        elif nom == "produits.csv":
            f = {"TechPlus": [("clavier", 520), ("souris", 90)], "VisioPro": [("ecran", 3800)], "SonoMax": [("casque", 280), ("enceinte", 950), ("micro", 210)], "Gourmet": [("cafe", 250), ("the", 100), ("biscuits", 300)], "Papyrus": [("stylo", 12), ("cahier", 180), ("agenda", 260)]}
            _CACHE[nom] = [(p, n, w) for n, ps in f.items() for p, w in ps]
        else:
            _CACHE[nom] = list({"ventes.csv": _ventes, "serie.csv": _serie, "evenements.json": _evenements}[nom]())
    return _CACHE[nom]


def _nom_fichier(c):
    return str(c).rstrip("/").split("/")[-1]


def chemin(nom):
    return f"file:///data/{nom}"


def chemin_sortie(nom):
    return f"/data/{nom}"


def _lecture(nom):
    def lire(spark):
        noms, typ, _ = TABLES[nom]
        return spark.read.option("header", "true").schema(", ".join(f"{n} {t}" for n, t in zip(noms, typ))).csv(chemin(nom))

    return lire


def lignes(df):
    return [tuple(r) for r in df.collect()]


def dico(df):
    return {r[0]: r[1] for r in df.collect()}


def somme(df, colonne):
    return round(df.agg(F.sum(colonne)).first()[0], 2)


def plan_texte(df):
    tampon = io.StringIO()
    with contextlib.redirect_stdout(tampon):
        df.explain()
    return tampon.getvalue()


def dossiers(spark, nom):
    """Les sous-dossiers de partition d'un Parquet écrit."""
    cols, contenu, part = spark._parquets[_nom_fichier(nom)]
    i = [c[0] for c in cols].index(part[0]) if part else None
    return sorted({f"{part[0]}={r[i]}" for r in contenu}) if part else []


def espace():
    sql = types.ModuleType("pyspark.sql")
    fenetre, typ, racine = types.ModuleType("pyspark.sql.window"), types.ModuleType("pyspark.sql.types"), types.ModuleType("pyspark")
    sql.functions, sql.Window, sql.Row, sql.window, sql.types, racine.sql, fenetre.Window = F, Window, Row, fenetre, typ, sql, Window
    typ.StructType, typ.StructField = StructType, StructField
    for n, t in (("IntegerType", "int"), ("LongType", "bigint"), ("DoubleType", "double"), ("StringType", "string"), ("DateType", "date"), ("BooleanType", "boolean")):
        setattr(typ, n, _classe_type(t))
    sys.modules.update({"pyspark": racine, "pyspark.sql": sql, "pyspark.sql.functions": F, "pyspark.sql.window": fenetre, "pyspark.sql.types": typ})
    env = {f"lire_{n[:-4]}": _lecture(n) for n in TABLES}
    return {**env, "spark": SparkSession(), "F": F, "Window": Window, "Row": Row, "json": json, "datetime": datetime, "chemin": chemin, "chemin_sortie": chemin_sortie, "lignes": lignes, "dico": dico, "somme": somme, "plan_texte": plan_texte, "dossiers": dossiers}
