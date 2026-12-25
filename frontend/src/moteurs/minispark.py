"""Simulation de l'API RDD de Spark, en Python pur.

Ce n'est PAS Spark : tout tourne dans un seul processus. Le module reproduit ce qui
compte pour apprendre : partitions, évaluation paresseuse, lignage, shuffle, cache,
copies des variables dans les tâches, et le compte des jobs, stages et tâches.
"""
import heapq
import types
import zlib

FICHIERS = {}


class ErreurSpark(Exception):
    pass


def _hachage(cle):
    """Hachage stable d'une clé (différent de celui de Spark)."""
    if cle is None:
        return 0
    if isinstance(cle, (bool, int)):
        return int(cle)
    if isinstance(cle, float) and cle.is_integer():
        return int(cle)
    if isinstance(cle, tuple):
        h = 17
        for x in cle:
            h = h * 31 + _hachage(x)
        return h
    try:
        hash(cle)
    except TypeError:
        raise ErreurSpark(
            f"La clé {cle!r} est de type {type(cle).__name__} : une clé doit être hachable "
            "(texte, nombre ou tuple, pas une liste)."
        ) from None
    return zlib.crc32(repr(cle).encode())


def _copie_tache(f):
    """Chaque tâche reçoit sa copie de la fonction et des variables qu'elle utilise."""
    if not isinstance(f, types.FunctionType):
        return f
    env = dict(f.__globals__)
    for nom in f.__code__.co_names:
        if type(env.get(nom)) in (list, dict, set):
            env[nom] = env[nom].copy()
    g = types.FunctionType(f.__code__, env, f.__name__, f.__defaults__, f.__closure__)
    g.__kwdefaults__ = f.__kwdefaults__
    return g


def _paire(x, operation):
    if not isinstance(x, tuple) or len(x) != 2:
        raise ErreurSpark(f"{operation} attend des paires (clé, valeur), mais a reçu {x!r}.")
    return x


class Broadcast:
    def __init__(self, value):
        self.value = value


class Accumulator:
    def __init__(self, value):
        self.value = value

    def add(self, x):
        self.value += x

    def __iadd__(self, x):
        self.add(x)
        return self


class SparkContext:
    defaultParallelism = 4

    def __init__(self):
        self.jobs = []
        self.paires_shuffle = 0
        self._id = 0
        self._dans_tache = 0

    def _nouvel_id(self):
        self._id += 1
        return self._id - 1

    def _driver_seulement(self):
        if self._dans_tache:
            raise ErreurSpark(
                "Un RDD est utilisé à l'intérieur d'une transformation. Seul le driver "
                "manipule les RDD : utilise une jointure ou broadcast."
            )

    def parallelize(self, donnees, numSlices=None):
        donnees = list(donnees)
        n = numSlices or self.defaultParallelism
        t = len(donnees)
        parts = [donnees[i * t // n : (i + 1) * t // n] for i in range(n)]
        return RDD(self, n, lambda p: iter(parts[p]), nom="parallelize")

    def textFile(self, chemin, minPartitions=2):
        def lire(p):
            if chemin not in FICHIERS:
                raise ErreurSpark(f"Input path does not exist: {chemin}")
            lignes = FICHIERS[chemin].splitlines()
            t = len(lignes)
            return iter(lignes[p * t // n : (p + 1) * t // n])

        n = 1 if chemin.endswith(".gz") else max(1, minPartitions)
        return RDD(self, n, lire, nom=f"textFile {chemin}")

    def wholeTextFiles(self, dossier, minPartitions=2):
        noms = sorted(f for f in FICHIERS if f.startswith(dossier.rstrip("/") + "/"))
        return self.parallelize([(f"file:/{f}", FICHIERS[f]) for f in noms], minPartitions)

    def broadcast(self, valeur):
        return Broadcast(valeur)

    def accumulator(self, valeur):
        return Accumulator(valeur)

    def emptyRDD(self):
        return self.parallelize([], 1)

    def union(self, rdds):
        r = rdds[0]
        for x in rdds[1:]:
            r = r.union(x)
        return r


class RDD:
    def __init__(self, sc, n, calcul, parents=(), large=False, nom="", partitionneur=None):
        sc._driver_seulement()
        self.ctx = self.context = sc
        self._n = n
        self._calcul = calcul
        self._parents = list(parents)
        self._large = large
        self._nom = nom
        self._partitionneur = partitionneur
        self._cache = None
        self._en_cache = False
        self._sortie_shuffle = None
        self._id = sc._nouvel_id()

    def __repr__(self):
        return f"PythonRDD[{self._id}] ({self._nom}), {self._n} partitions : rien n'est calculé avant une action"

    def __iter__(self):
        raise ErreurSpark("On ne parcourt pas un RDD avec une boucle. Utilise map, ou une action comme collect().")

    def __len__(self):
        raise ErreurSpark("len() ne marche pas sur un RDD. Utilise l'action count().")

    def __getitem__(self, i):
        raise ErreurSpark("Un RDD n'a pas d'indice. Utilise take(n), first() ou lookup(clé).")

    # --- exécution -----------------------------------------------------------------
    def _iter(self, p):
        if self._en_cache:
            self._cache = self._cache or {}
            if p not in self._cache:
                self._cache[p] = list(self._calcul(p))
            return iter(self._cache[p])
        return self._calcul(p)

    def _tout_en_cache(self):
        return self._en_cache and self._cache is not None and len(self._cache) == self._n

    def _stages_avant(self, vus):
        """Tâches de chaque stage à exécuter avant celui-ci."""
        if self._id in vus or self._tout_en_cache():
            return []
        vus.add(self._id)
        if self._large and self._sortie_shuffle is not None:
            return []
        total = []
        for parent, large in self._parents:
            total += parent._stages_avant(vus)
            if large:
                total.append(parent._n)
        return total

    def _job(self, action, partitions=None):
        self.ctx._driver_seulement()
        avant = self._stages_avant(set())
        parts = range(self._n) if partitions is None else partitions
        self.ctx.jobs.append({"action": action, "stages": len(avant) + 1, "taches": sum(avant) + len(parts)})
        return [self._executer(p) for p in parts]

    def _executer(self, p):
        self.ctx._dans_tache += 1
        try:
            return list(self._iter(p))
        finally:
            self.ctx._dans_tache -= 1

    def _etroite(self, f, nom, garde=False):
        """f(iterateur, numero de partition) -> iterateur"""
        return RDD(self.ctx, self._n, lambda p: f(self._iter(p), p), [(self, False)], nom=nom,
                   partitionneur=self._partitionneur if garde else None)

    def _shuffle(self, n, destination, nom, local=None, final=None, partitionneur=None):
        n = n or self._n
        parent = self

        def calcul(p):
            if r._sortie_shuffle is None:
                seaux = [[] for _ in range(n)]
                for i in range(parent._n):
                    it = parent._iter(i)
                    for x in local(it) if local else it:
                        parent.ctx.paires_shuffle += 1
                        seaux[destination(x) % n].append(x)
                r._sortie_shuffle = seaux
            return iter(final(r._sortie_shuffle[p])) if final else iter(r._sortie_shuffle[p])

        r = RDD(self.ctx, n, calcul, [(self, True)], large=True, nom=nom, partitionneur=partitionneur)
        return r

    # --- informations --------------------------------------------------------------
    def getNumPartitions(self):
        return self._n

    def id(self):
        return self._id

    def cache(self):
        self._en_cache = True
        return self

    def persist(self, niveau=None):
        return self.cache()

    def unpersist(self):
        self._en_cache, self._cache = False, None
        return self

    def toDebugString(self):
        lignes = []

        def visiter(r, marge, signe):
            lignes.append(f"{marge}{signe}({r._n}) {r._nom} [{r._id}]")
            for parent, large in r._parents:
                visiter(parent, marge + "    " if large else marge, "+-" if large else "| ")

        visiter(self, "", "")
        return "\n".join(lignes).encode()

    # --- transformations étroites --------------------------------------------------
    def map(self, f, preservesPartitioning=False):
        return self._etroite(lambda it, p: map(_copie_tache(f), it), "map")

    def filter(self, f):
        return self._etroite(lambda it, p: filter(_copie_tache(f), it), "filter", True)

    def flatMap(self, f):
        def g(it, p):
            h = _copie_tache(f)
            for x in it:
                yield from h(x)

        return self._etroite(g, "flatMap")

    def mapPartitions(self, f):
        return self._etroite(lambda it, p: _copie_tache(f)(it), "mapPartitions")

    def mapPartitionsWithIndex(self, f):
        return self._etroite(lambda it, p: _copie_tache(f)(p, it), "mapPartitionsWithIndex")

    def mapValues(self, f):
        def g(it, p):
            h = _copie_tache(f)
            for x in it:
                k, v = _paire(x, "mapValues")
                yield k, h(v)

        return self._etroite(g, "mapValues", True)

    def flatMapValues(self, f):
        def g(it, p):
            h = _copie_tache(f)
            for x in it:
                k, v = _paire(x, "flatMapValues")
                for w in h(v):
                    yield k, w

        return self._etroite(g, "flatMapValues", True)

    def keys(self):
        return self._etroite(lambda it, p: (_paire(x, "keys")[0] for x in it), "keys")

    def values(self):
        return self._etroite(lambda it, p: (_paire(x, "values")[1] for x in it), "values")

    def keyBy(self, f):
        return self.map(lambda x: (f(x), x))

    def glom(self):
        return self._etroite(lambda it, p: iter([list(it)]), "glom")

    def union(self, autre):
        def calcul(p):
            return self._iter(p) if p < self._n else autre._iter(p - self._n)

        return RDD(self.ctx, self._n + autre._n, calcul, [(self, False), (autre, False)], nom="union")

    def coalesce(self, n, shuffle=False):
        if shuffle:
            return self.repartition(n)
        n = min(n, self._n)

        def calcul(p):
            for i in range(p * self._n // n, (p + 1) * self._n // n):
                yield from self._iter(i)

        return RDD(self.ctx, n, calcul, [(self, False)], nom="coalesce")

    def zipWithIndex(self):
        def calcul(p):
            debut = sum(1 for i in range(p) for _ in self._iter(i))
            return ((x, debut + i) for i, x in enumerate(self._iter(p)))

        return RDD(self.ctx, self._n, calcul, [(self, False)], nom="zipWithIndex")

    def cartesian(self, autre):
        def calcul(p):
            droite = list(autre._iter(p % autre._n))
            return ((a, b) for a in self._iter(p // autre._n) for b in droite)

        return RDD(self.ctx, self._n * autre._n, calcul, [(self, False), (autre, False)], nom="cartesian")

    # --- transformations larges ----------------------------------------------------
    def combineByKey(self, creer, ajouter, fusionner, numPartitions=None, _nom="combineByKey", _local=True):
        def agreger(it):
            c, a, d = _copie_tache(creer), _copie_tache(ajouter), {}
            for x in it:
                k, v = _paire(x, _nom)
                _hachage(k)
                d[k] = a(d[k], v) if k in d else c(v)
            return d.items()

        def final(paires):
            f, d = _copie_tache(fusionner), {}
            for k, c in paires:
                d[k] = f(d[k], c) if k in d else c
            return d.items()

        n = numPartitions or self._n
        if self._partitionneur == ("hachage", n):
            return self._etroite(lambda it, p: iter(agreger(it)), _nom, True)
        return self._shuffle(n, lambda kv: _hachage(kv[0]), _nom, agreger, final, ("hachage", n))

    def reduceByKey(self, f, numPartitions=None):
        return self.combineByKey(lambda v: v, f, f, numPartitions, "reduceByKey")

    def foldByKey(self, zero, f, numPartitions=None):
        return self.aggregateByKey(zero, f, f, numPartitions)

    def aggregateByKey(self, zero, seqFunc, combFunc, numPartitions=None):
        import copy

        seq = _copie_tache(seqFunc)
        return self.combineByKey(lambda v: seq(copy.deepcopy(zero), v), seqFunc, combFunc, numPartitions, "aggregateByKey")

    def groupByKey(self, numPartitions=None):
        """Aucune agrégation locale : toutes les paires traversent le réseau."""
        n = numPartitions or self._n

        def final(paires):
            d = {}
            for k, v in paires:
                d.setdefault(k, []).append(v)
            return d.items()

        if self._partitionneur == ("hachage", n):
            return self._etroite(lambda it, p: iter(final(it)), "groupByKey", True)
        return self._shuffle(n, lambda x: _hachage(_paire(x, "groupByKey")[0]), "groupByKey", None, final, ("hachage", n))

    def groupBy(self, f, numPartitions=None):
        return self.map(lambda x: (f(x), x)).groupByKey(numPartitions)

    def partitionBy(self, numPartitions, partitionFunc=_hachage):
        cle = ("hachage", numPartitions) if partitionFunc is _hachage else ("autre", id(partitionFunc))
        return self._shuffle(numPartitions, lambda x: partitionFunc(_paire(x, "partitionBy")[0]), "partitionBy", partitionneur=cle)

    def repartition(self, n):
        compteur = iter(range(10**12))
        return self._shuffle(n, lambda x: next(compteur), "repartition")

    def distinct(self, numPartitions=None):
        r = self._shuffle(numPartitions, _hachage, "distinct", lambda it: dict.fromkeys(it), lambda xs: dict.fromkeys(xs))
        return r

    def cogroup(self, autre, numPartitions=None, _nom="cogroup"):
        n = numPartitions or max(self._n, autre._n)
        g, d = self, autre
        if g._partitionneur != ("hachage", n):
            g = g.partitionBy(n)
        if d._partitionneur != ("hachage", n):
            d = d.partitionBy(n)

        def calcul(p):
            t = {}
            for i, r in enumerate((g, d)):
                for k, v in r._iter(p):
                    t.setdefault(k, ([], []))[i].append(v)
            return iter(t.items())

        return RDD(self.ctx, n, calcul, [(g, False), (d, False)], nom=_nom, partitionneur=("hachage", n))

    def _jointure(self, autre, n, nom, gauche, droite):
        def f(gd):
            a, b = gd
            a = a or ([None] if droite else [])
            b = b or ([None] if gauche else [])
            return [(x, y) for x in a for y in b]

        r = self.cogroup(autre, n, nom).flatMapValues(f)
        r._nom = nom
        return r

    def join(self, autre, numPartitions=None):
        return self._jointure(autre, numPartitions, "join", False, False)

    def leftOuterJoin(self, autre, numPartitions=None):
        return self._jointure(autre, numPartitions, "leftOuterJoin", True, False)

    def rightOuterJoin(self, autre, numPartitions=None):
        return self._jointure(autre, numPartitions, "rightOuterJoin", False, True)

    def fullOuterJoin(self, autre, numPartitions=None):
        return self._jointure(autre, numPartitions, "fullOuterJoin", True, True)

    def subtractByKey(self, autre, numPartitions=None):
        return self.cogroup(autre, numPartitions, "subtractByKey").flatMapValues(lambda gd: [] if gd[1] else gd[0])

    def subtract(self, autre, numPartitions=None):
        a, b = self.map(lambda x: (x, True)), autre.map(lambda x: (x, True))
        return a.subtractByKey(b, numPartitions).keys()

    def intersection(self, autre):
        a, b = self.map(lambda x: (x, True)), autre.map(lambda x: (x, True))
        return a.cogroup(b).filter(lambda kv: kv[1][0] and kv[1][1]).keys()

    def sortBy(self, keyfunc, ascending=True, numPartitions=None):
        n = numPartitions or self._n
        parent = self

        def calcul(p):
            if r._sortie_shuffle is None:
                k = _copie_tache(keyfunc)
                tout = sorted((x for i in range(parent._n) for x in parent._iter(i)), key=k, reverse=not ascending)
                parent.ctx.paires_shuffle += len(tout)
                t = len(tout)
                r._sortie_shuffle = [tout[i * t // n : (i + 1) * t // n] for i in range(n)]
            return iter(r._sortie_shuffle[p])

        r = RDD(self.ctx, n, calcul, [(self, True)], large=True, nom="sortBy")
        return r

    def sortByKey(self, ascending=True, numPartitions=None):
        r = self.sortBy(lambda kv: _paire(kv, "sortByKey")[0], ascending, numPartitions)
        r._nom = "sortByKey"
        return r

    # --- actions -------------------------------------------------------------------
    def collect(self):
        return [x for part in self._job("collect") for x in part]

    def count(self):
        return sum(len(p) for p in self._job("count"))

    def take(self, n):
        """S'arrête dès que n éléments sont trouvés."""
        resultat, lues = [], []
        self.ctx._driver_seulement()
        avant = self._stages_avant(set())
        for p in range(self._n):
            if len(resultat) >= n:
                break
            lues.append(p)
            self.ctx._dans_tache += 1
            try:
                for x in self._iter(p):
                    resultat.append(x)
                    if len(resultat) >= n:
                        break
            finally:
                self.ctx._dans_tache -= 1
        self.ctx.jobs.append({"action": f"take({n})", "stages": len(avant) + 1, "taches": sum(avant) + len(lues)})
        return resultat

    def first(self):
        r = self.take(1)
        if not r:
            raise ValueError("RDD is empty")
        return r[0]

    def isEmpty(self):
        return not self.take(1)

    def reduce(self, f):
        import functools

        partiels = [functools.reduce(f, p) for p in self._job("reduce") if p]
        if not partiels:
            raise ValueError("Can not reduce() empty RDD")
        return functools.reduce(f, partiels)

    def fold(self, zero, f):
        import functools

        return functools.reduce(f, [functools.reduce(f, p, zero) for p in self._job("fold")], zero)

    def aggregate(self, zero, seqOp, combOp):
        import functools

        return functools.reduce(combOp, [functools.reduce(seqOp, p, zero) for p in self._job("aggregate")], zero)

    def sum(self):
        return sum(sum(p) for p in self._job("sum"))

    def mean(self):
        x = self.collect()
        return sum(x) / len(x)

    def stdev(self):
        x = self.collect()
        m = sum(x) / len(x)
        return (sum((v - m) ** 2 for v in x) / len(x)) ** 0.5

    def max(self, key=None):
        return max((x for p in self._job("max") for x in p), key=key)

    def min(self, key=None):
        return min((x for p in self._job("min") for x in p), key=key)

    def top(self, n, key=None):
        return heapq.nlargest(n, (x for p in self._job("top") for x in p), key=key)

    def takeOrdered(self, n, key=None):
        return heapq.nsmallest(n, (x for p in self._job("takeOrdered") for x in p), key=key)

    def countByKey(self):
        d = {}
        for p in self._job("countByKey"):
            for x in p:
                k = _paire(x, "countByKey")[0]
                d[k] = d.get(k, 0) + 1
        return d

    def countByValue(self):
        d = {}
        for p in self._job("countByValue"):
            for x in p:
                d[x] = d.get(x, 0) + 1
        return d

    def collectAsMap(self):
        return dict(self.collect())

    def lookup(self, cle):
        return [v for k, v in self.collect() if k == cle]

    def foreach(self, f):
        for p in self._job("foreach"):
            g = _copie_tache(f)
            for x in p:
                g(x)

    def foreachPartition(self, f):
        for p in self._job("foreachPartition"):
            _copie_tache(f)(iter(p))

    def saveAsTextFile(self, chemin):
        if any(f.startswith(chemin.rstrip("/") + "/") for f in FICHIERS):
            raise ErreurSpark(f"Output directory {chemin} already exists")
        for i, p in enumerate(self._job("saveAsTextFile")):
            FICHIERS[f"{chemin.rstrip('/')}/part-{i:05d}"] = "\n".join(map(str, p))
