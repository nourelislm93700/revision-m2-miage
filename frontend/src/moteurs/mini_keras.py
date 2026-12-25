"""Imite Keras avec numpy : mêmes couches, mêmes nombres de paramètres, et un vrai apprentissage sur de petites données."""
import sys
import types

import numpy as np

_g = np.random.default_rng(0)
_trace = False


# ----- Un petit calcul de gradient : chaque opération sait remonter l'erreur -----
class T:
    def __init__(self, v, parents=(), retour=None):
        # Sans apprentissage, on ne garde pas la trace : une chaîne de 200 mots ferait déborder la pile du navigateur.
        self.v, self.parents, self.retour, self.g = v, parents if _trace else (), retour if _trace else None, None

    def __add__(self, o):
        return T(self.v + o.v, (self, o), lambda g: (_reduire(g, self.v.shape), _reduire(g, o.v.shape)))

    def __mul__(self, o):
        return T(self.v * o.v, (self, o), lambda g: (_reduire(g * o.v, self.v.shape), _reduire(g * self.v, o.v.shape)))

    def __matmul__(self, o):
        return T(self.v @ o.v, (self, o), lambda g: (g @ o.v.T, self.v.T @ g))

    def moins_un(self):
        """1 - x"""
        return T(1 - self.v, (self,), lambda g: (-g,))

    def part(self, a, b):
        def retour(g):
            r = np.zeros_like(self.v)
            r[..., a:b] = g
            return (r,)

        return T(self.v[..., a:b], (self,), retour)

    def pas(self, t):
        def retour(g):
            r = np.zeros_like(self.v)
            r[:, t] = g
            return (r,)

        return T(self.v[:, t], (self,), retour)

    def remonter(self):
        ordre, vus = [], set()

        def visiter(n):
            pile = [(n, False)]
            while pile:
                x, fini = pile.pop()
                if fini:
                    ordre.append(x)
                elif id(x) not in vus:
                    vus.add(id(x))
                    pile.append((x, True))
                    pile += [(p, False) for p in x.parents]

        visiter(self)
        self.g = np.ones_like(self.v)
        for n in reversed(ordre):
            if n.retour is not None and n.g is not None:
                for p, g in zip(n.parents, n.retour(n.g)):
                    p.g = g if p.g is None else p.g + g
        for n in ordre:
            n.parents, n.retour = (), None


def _reduire(g, forme):
    while g.ndim > len(forme):
        g = g.sum(0)
    for i, n in enumerate(forme):
        if n == 1 and g.shape[i] != 1:
            g = g.sum(i, keepdims=True)
    return g


def _tanh(x):
    v = np.tanh(x.v)
    return T(v, (x,), lambda g: (g * (1 - v * v),))


def _sigmoide(x):
    v = 1 / (1 + np.exp(-np.clip(x.v, -60, 60)))
    return T(v, (x,), lambda g: (g * v * (1 - v),))


def _relu(x):
    return T(np.maximum(x.v, 0), (x,), lambda g: (g * (x.v > 0),))


def _softmax(x):
    e = np.exp(x.v - x.v.max(-1, keepdims=True))
    p = e / e.sum(-1, keepdims=True)
    return T(p, (x,), lambda g: (p * (g - (g * p).sum(-1, keepdims=True)),))


ACTIVATIONS = {None: lambda x: x, "linear": lambda x: x, "relu": _relu, "sigmoid": _sigmoide, "tanh": _tanh, "softmax": _softmax}


def _coller(xs, axe):
    tailles = np.cumsum([x.v.shape[axe] for x in xs])[:-1]
    return T(np.concatenate([x.v for x in xs], axe), tuple(xs), lambda g: tuple(np.split(g, tailles, axe)))


def _empiler(xs):
    return T(np.stack([x.v for x in xs], 1), tuple(xs), lambda g: tuple(g[:, i] for i in range(len(xs))))


def _glorot(*forme):
    a = np.sqrt(6 / (forme[0] + forme[-1]))
    return T(_g.uniform(-a, a, forme))


def _orthogonal(n, m):
    q = [np.linalg.qr(_g.normal(size=(n, n)))[0] for _ in range(m // n)]
    return T(np.concatenate(q, 1))


# ----- Couches -----
_noms = {}


class Couche:
    genre = "layer"

    def __init__(self, name=None):
        k = _noms[self.genre] = _noms.get(self.genre, -1) + 1
        self.name = name or (self.genre if k == 0 else f"{self.genre}_{k}")
        self.poids, self.construite, self.forme = [], False, None

    def construire(self, forme):
        self.construite = True
        self.forme = self.sortie(forme)
        return self.forme

    def count_params(self):
        return int(sum(p.v.size for p in self.poids))

    output = property(lambda self: types.SimpleNamespace(shape=self.forme))
    get_weights = lambda self: [p.v.copy() for p in self.poids]

    def set_weights(self, valeurs):
        if [np.shape(v) for v in valeurs] != [p.v.shape for p in self.poids]:
            raise ValueError(f"Formes attendues : {[p.v.shape for p in self.poids]}.")
        for p, v in zip(self.poids, valeurs):
            p.v = np.array(v, dtype=float)


def _entier(nom, v):
    if not isinstance(v, (int, np.integer)) or v <= 0:
        raise ValueError(f"« {nom} » doit être un entier positif, pas {v!r}.")
    return int(v)


def _activation(nom):
    if nom not in ACTIVATIONS:
        raise ValueError(f"Unknown activation : {nom!r}. Choix ici : relu, sigmoid, tanh, softmax.")
    return nom


class Input:
    def __init__(self, shape=None, dtype=None, name=None, batch_size=None):
        if not isinstance(shape, (tuple, list)):
            raise ValueError("shape est un tuple : Input(shape=(200,)), avec la virgule.")
        self.shape = (None, *shape)


class Embedding(Couche):
    genre = "embedding"

    def __init__(self, input_dim, output_dim, mask_zero=False, input_length=None, name=None, **_):
        super().__init__(name)
        if input_length is not None:
            raise ValueError("input_length n'existe plus dans Keras 3 : mets Input(shape=(longueur,)) en première couche.")
        self.n, self.d = _entier("input_dim", input_dim), _entier("output_dim", output_dim)

    def sortie(self, f):
        if len(f) != 2:
            raise ValueError(f"Embedding attend des indices (lot, temps), pas {f}.")
        return (*f, self.d)

    def construire(self, f):
        self.poids = [T(_g.uniform(-0.05, 0.05, (self.n, self.d)))]
        return super().construire(f)

    def calculer(self, x, _):
        i, p = x.v.astype(int), self.poids[0]
        if i.max(initial=0) >= self.n or i.min(initial=0) < 0:
            raise ValueError(f"Indice {i.max()} hors du vocabulaire : input_dim vaut {self.n}, les indices vont de 0 à {self.n - 1}.")

        def retour(g):
            r = np.zeros_like(p.v)
            np.add.at(r, i, g)
            # Comme Keras : Adam met au carré chaque occurrence d'un mot, puis additionne.
            p.carres = np.zeros_like(p.v)
            np.add.at(p.carres, i, g ** 2)
            return (r,)

        return T(p.v[i], (p,), retour)


class Dense(Couche):
    genre = "dense"

    def __init__(self, units, activation=None, name=None, **_):
        super().__init__(name)
        self.units, self.activation = _entier("units", units), _activation(activation)

    def sortie(self, f):
        return (*f[:-1], self.units)

    def construire(self, f):
        self.poids = [_glorot(f[-1], self.units), T(np.zeros(self.units))]
        return super().construire(f)

    def calculer(self, x, _):
        if x.v.ndim == 3:
            return _empiler([ACTIVATIONS[self.activation](x.pas(t) @ self.poids[0] + self.poids[1]) for t in range(x.v.shape[1])])
        return ACTIVATIONS[self.activation](x @ self.poids[0] + self.poids[1])


class Dropout(Couche):
    genre = "dropout"

    def __init__(self, rate, name=None, **_):
        super().__init__(name)
        if not 0 <= rate <= 1:
            raise ValueError("Dropout attend une proportion entre 0 et 1, comme 0.3.")
        self.rate = rate

    sortie = lambda self, f: f

    def calculer(self, x, apprend):
        if not apprend or not self.rate:
            return x
        return x * T((_g.random(x.v.shape) >= self.rate) / (1 - self.rate))


class Flatten(Couche):
    genre = "flatten"

    def sortie(self, f):
        return (f[0], int(np.prod(f[1:])))

    def calculer(self, x, _):
        return T(x.v.reshape(len(x.v), -1), (x,), lambda g: (g.reshape(x.v.shape),))


class GlobalAveragePooling1D(Couche):
    genre = "global_average_pooling1d"
    sortie = lambda self, f: (f[0], f[2])

    def calculer(self, x, _):
        n = x.v.shape[1]
        return T(x.v.mean(1), (x,), lambda g: (np.repeat(g[:, None] / n, n, 1),))


class Recurrente(Couche):
    portes = 1

    def __init__(self, units, return_sequences=False, dropout=0.0, recurrent_dropout=0.0, activation="tanh", name=None, **_):
        super().__init__(name)
        self.units, self.suite, self.taux = _entier("units", units), return_sequences, dropout

    def sortie(self, f):
        if len(f) != 3:
            raise ValueError(f"Input 0 of layer « {self.name} » is incompatible with the layer : expected ndim=3, found ndim={len(f)}. Une couche récurrente attend (lot, temps, valeurs). Il manque un Embedding, ou return_sequences=True dans la couche d'avant.")
        return (f[0], f[1], self.units) if self.suite else (f[0], self.units)

    def construire(self, f):
        self.sortie(f)
        u, k = self.units, self.portes
        self.poids = [_glorot(f[2], u * k), _orthogonal(u, u * k), T(self.biais())]
        return super().construire(f)

    biais = lambda self: np.zeros(self.units * self.portes)

    def calculer(self, x, apprend):
        lot, temps = x.v.shape[:2]
        etat = tuple(T(np.zeros((lot, self.units))) for _ in range(2))
        masque = T((_g.random((lot, x.v.shape[2])) >= self.taux) / (1 - self.taux)) if apprend and self.taux else None
        sorties = []
        for t in range(temps):
            xt = x.pas(t) if masque is None else x.pas(t) * masque
            etat = self.avancer(xt, *etat)
            sorties.append(etat[0])
        return _empiler(sorties) if self.suite else sorties[-1]


class SimpleRNN(Recurrente):
    genre = "simple_rnn"

    def avancer(self, x, h, c):
        W, U, b = self.poids
        return _tanh(x @ W + h @ U + b), c


class LSTM(Recurrente):
    genre, portes = "lstm", 4

    def biais(self):
        b = np.zeros(4 * self.units)
        b[self.units:2 * self.units] = 1  # la porte d'oubli commence ouverte
        return b

    def avancer(self, x, h, c):
        (W, U, b), u = self.poids, self.units
        z = x @ W + h @ U + b
        entree, oubli, sortie = _sigmoide(z.part(0, u)), _sigmoide(z.part(u, 2 * u)), _sigmoide(z.part(3 * u, 4 * u))
        c = oubli * c + entree * _tanh(z.part(2 * u, 3 * u))
        return sortie * _tanh(c), c


class GRU(Recurrente):
    genre, portes = "gru", 3
    biais = lambda self: np.zeros((2, 3 * self.units))

    def avancer(self, x, h, c):
        (W, U, b), u = self.poids, self.units
        b0, b1 = (T(b.v[i], (b,), lambda g, i=i: (np.stack([g if j == i else np.zeros_like(g) for j in range(2)]),)) for i in range(2))
        zx, zh = x @ W + b0, h @ U + b1
        maj, remise = (_sigmoide(zx.part(k * u, (k + 1) * u) + zh.part(k * u, (k + 1) * u)) for k in range(2))
        nouveau = _tanh(zx.part(2 * u, 3 * u) + remise * zh.part(2 * u, 3 * u))
        return maj * h + maj.moins_un() * nouveau, c


class Bidirectional(Couche):
    genre = "bidirectional"

    def __init__(self, layer, merge_mode="concat", name=None, **_):
        super().__init__(name)
        if not isinstance(layer, Recurrente):
            raise ValueError("Bidirectional entoure une couche récurrente : Bidirectional(LSTM(32)).")
        self.layer = layer
        self.arriere = type(layer)(layer.units, return_sequences=layer.suite, dropout=layer.taux)

    def sortie(self, f):
        s = self.layer.sortie(f)
        return (*s[:-1], 2 * s[-1])

    def construire(self, f):
        self.layer.construire(f)
        self.arriere.construire(f)
        self.poids = self.layer.poids + self.arriere.poids
        return super().construire(f)

    def calculer(self, x, apprend):
        inverse = lambda y: T(y.v[:, ::-1], (y,), lambda g: (g[:, ::-1],))
        b = self.arriere.calculer(inverse(x), apprend)
        return _coller([self.layer.calculer(x, apprend), inverse(b) if self.layer.suite else b], -1)


# ----- Modèle -----
PERTES = ("binary_crossentropy", "sparse_categorical_crossentropy", "mse", "mean_squared_error")


class EarlyStopping:
    def __init__(self, monitor="val_loss", patience=0, restore_best_weights=False, min_delta=0, mode="auto", **_):
        self.monitor, self.patience, self.restaurer, self.delta = monitor, patience, restore_best_weights, min_delta
        self.sens = 1 if "acc" in monitor else -1


class Adam:
    def __init__(self, learning_rate=0.001, **_):
        self.taux = learning_rate


class SGD(Adam):
    def __init__(self, learning_rate=0.01, **_):
        self.taux = learning_rate


class History:
    def __init__(self):
        self.history, self.epoch = {}, []


class Sequential:
    def __init__(self, layers=None, name=None):
        self._couches, self._entree, self.perte = [], None, None
        for c in layers or []:
            self.add(c)

    layers = property(lambda self: list(self._couches))
    built = property(lambda self: bool(self._couches) and all(c.construite for c in self._couches))

    def add(self, c):
        if isinstance(c, Input):
            self._entree = c.shape
            return
        if not isinstance(c, Couche):
            raise TypeError(f"Sequential attend des couches, pas {c!r}.")
        self._couches.append(c)
        if self._entree:
            c.construire(self._couches[-2].forme if len(self._couches) > 1 else self._entree)

    def build(self, input_shape):
        self._entree = f = tuple(input_shape)
        for c in self._couches:
            f = f if c.construite and c.forme is None else c.construire(f)

    input_shape = property(lambda self: self._entree)
    loss = property(lambda self: self.perte)
    output_shape = property(lambda self: self._couches[-1].forme)

    def count_params(self):
        if not self.built:
            raise ValueError("Le modèle n'est pas construit : ajoute Input(shape=(longueur,)) en première couche, ou appelle build((None, longueur)).")
        return sum(c.count_params() for c in self._couches)

    def summary(self, **_):
        nombre = lambda n: f"{n:,}"
        print('Model: "sequential"')
        print(f"{'Layer (type)':<34}{'Output Shape':<22}{'Param #':>12}")
        for c in self._couches:
            print(f"{c.name + ' (' + type(c).__name__ + ')':<34}{str(c.forme) if c.construite else '?':<22}{nombre(c.count_params()) if c.construite else '0 (unbuilt)':>12}")
        total = sum(c.count_params() for c in self._couches)
        print(f" Total params: {nombre(total)}")

    def compile(self, optimizer="adam", loss=None, metrics=None, **_):
        noms = {"adam": Adam, "sgd": SGD}
        if isinstance(optimizer, str):
            if optimizer.lower() not in noms:
                raise ValueError(f"Could not interpret optimizer identifier : {optimizer}. Ici : adam ou sgd.")
            optimizer = noms[optimizer.lower()]()
        if loss not in PERTES:
            raise ValueError(f"Could not interpret loss identifier : {loss}. Pour deux classes : binary_crossentropy.")
        self.optimiseur, self.perte, self.metriques = optimizer, loss, metrics or []
        self._moments, self._n = {}, 0

    def _sortie(self, X, apprend=False):
        X = np.asarray(X)
        if X.dtype == object:
            raise ValueError("Les séquences n'ont pas toutes la même longueur : utilise d'abord pad_sequences.")
        if not self.built:
            self.build((None, *X.shape[1:]))
        if len(X.shape) != len(self._entree) or any(a is not None and a != b for a, b in zip(self._entree[1:], X.shape[1:])):
            raise ValueError(f"Forme attendue : {self._entree}. Forme reçue : {X.shape}.")
        x = T(X.astype(float))
        for c in self._couches:
            x = c.calculer(x, apprend)
        return x

    def _perte(self, p, y):
        """Valeur de la perte, et sa pente par rapport à la sortie."""
        n, e = len(y), 1e-7
        if self.perte == "binary_crossentropy":
            y = np.asarray(y, float).reshape(n, -1)
            if y.shape != p.shape:
                raise ValueError(f"La sortie a la forme {p.shape}, mais y a la forme {y.shape}. Pour deux classes : une seule sortie, Dense(1, activation=\"sigmoid\").")
            q = np.clip(p, e, 1 - e)
            return float(-(y * np.log(q) + (1 - y) * np.log(1 - q)).mean()), (q - y) / (q * (1 - q)) / y.size
        if self.perte.startswith("sparse"):
            i, q = (np.arange(n), np.asarray(y, int).ravel()), np.clip(p, e, 1 - e)
            g = np.zeros_like(p)
            g[i] = -1 / q[i] / n
            return float(-np.log(q[i]).mean()), g
        y = np.asarray(y, float).reshape(p.shape)
        return float(((p - y) ** 2).mean()), 2 * (p - y) / p.size

    def _justesse(self, p, y):
        y = np.asarray(y).ravel()
        return float(((p.ravel() > 0.5) == y).mean() if p.shape[-1] == 1 else (p.argmax(-1) == y).mean())

    def train_on_batch(self, X, y):
        for c in self._couches:
            for p in c.poids:
                p.g = None
        global _trace
        _trace, s = True, None
        try:
            s = self._sortie(X, True)
            perte, g = self._perte(s.v, y)
            T(np.zeros(()), (s,), lambda _: (g,)).remonter()
        finally:
            _trace = False
            pile = [s] if s is not None else []
            while pile:
                n = pile.pop()
                pile += n.parents
                n.parents, n.retour = (), None
        self._n += 1
        for c in self._couches:
            for p in c.poids:
                if p.g is None:
                    continue
                if type(self.optimiseur) is SGD:
                    p.v = p.v - self.optimiseur.taux * p.g
                    continue
                m, v = self._moments.get(id(p), (0, 0))
                m, v = 0.9 * m + 0.1 * p.g, 0.999 * v + 0.001 * getattr(p, "carres", p.g ** 2)
                self._moments[id(p)] = m, v
                p.v = p.v - self.optimiseur.taux * np.sqrt(1 - 0.999 ** self._n) / (1 - 0.9 ** self._n) * m / (np.sqrt(v) + 1e-7)
        return perte, self._justesse(s.v, y)

    def fit(self, X, y, epochs=1, batch_size=32, validation_split=0.0, validation_data=None, callbacks=None, verbose="auto", shuffle=True, **_):
        if self.perte is None:
            raise ValueError("You must call `compile()` before calling `fit()`.")
        X, y = np.asarray(X), np.asarray(y)
        if len(X) != len(y):
            raise ValueError(f"X a {len(X)} exemples, y en a {len(y)}.")
        if validation_split:
            k = int(len(X) * (1 - validation_split))
            validation_data, X, y = (X[k:], y[k:]), X[:k], y[:k]
        histoire, arret = History(), next((c for c in callbacks or [] if isinstance(c, EarlyStopping)), None)
        meilleur, attente, garde = None, 0, None
        for e in range(epochs):
            ordre = _g.permutation(len(X)) if shuffle else np.arange(len(X))
            lots = [ordre[i:i + batch_size] for i in range(0, len(X), batch_size)]
            r = [(*self.train_on_batch(X[l], y[l]), len(l)) for l in lots]
            n = sum(x[2] for x in r)
            bilan = {"loss": sum(x[0] * x[2] for x in r) / n}
            if self.metriques:
                bilan["accuracy"] = sum(x[1] * x[2] for x in r) / n
            if validation_data is not None:
                v = self.evaluate(*validation_data, verbose=0)
                bilan.update(zip(("val_loss", "val_accuracy"), v if isinstance(v, list) else [v]))
            for k, v in bilan.items():
                histoire.history.setdefault(k, []).append(v)
            histoire.epoch.append(e)
            if verbose:
                print(f"Epoch {e + 1}/{epochs} - " + " - ".join(f"{k}: {v:.4f}" for k, v in bilan.items()))
            if arret:
                if arret.monitor not in bilan:
                    raise ValueError(f"EarlyStopping surveille « {arret.monitor} », qui n'est pas mesuré. Ajoute validation_split.")
                valeur = bilan[arret.monitor]
                if meilleur is None or arret.sens * (valeur - meilleur) > arret.delta:
                    meilleur, attente = valeur, 0
                    garde = [p.v.copy() for c in self._couches for p in c.poids]
                else:
                    attente += 1
                    if attente >= max(arret.patience, 1):
                        break
        if arret and arret.restaurer and garde:
            for p, v in zip((p for c in self._couches for p in c.poids), garde):
                p.v = v
        return histoire

    def predict(self, X, **_):
        return self._sortie(X).v

    __call__ = lambda self, X, training=False: self._sortie(X, training).v

    def evaluate(self, X, y, **_):
        if self.perte is None:
            raise ValueError("You must call `compile()` before calling `evaluate()`.")
        p = self._sortie(X).v
        perte = self._perte(p, y)[0]
        return [perte, self._justesse(p, y)] if self.metriques else perte


def pad_sequences(sequences, maxlen=None, padding="pre", truncating="pre", value=0, dtype="int32"):
    n = maxlen or max(len(s) for s in sequences)
    r = np.full((len(sequences), n), value, dtype=dtype)
    for i, s in enumerate(sequences):
        s = list(s)[-n:] if truncating == "pre" else list(s)[:n]
        if s:
            r[i, -len(s):] = s if padding == "pre" else r[i, -len(s):]
            if padding == "post":
                r[i, :len(s)] = s
    return r


# ----- Données créées pour le site -----
def avis(n=600, graine=11):
    """Avis où l'ordre décide : « bon, pas mauvais » est positif, « mauvais, pas bon » est négatif. Mêmes mots des deux côtés."""
    r = np.random.default_rng(graine)
    sujets, plus, moins = ["service", "film", "repas", "produit", "livre"], ["bon", "beau", "rapide", "clair"], ["mauvais", "laid", "lent", "confus"]
    textes, y = [], []
    for _ in range(n):
        k = int(r.integers(4))
        positif = bool(r.integers(2))
        a, b = (plus[k], moins[k]) if positif else (moins[k], plus[k])
        textes.append(f"le {r.choice(sujets)} est {'vraiment ' if r.random() < 0.5 else ''}{a} pas {b}")
        y.append(int(positif))
    return textes, np.array(y)


def coder(textes, longueur=8):
    """Indices des mots, complétés à gauche par des zéros."""
    mots = {m: i + 3 for i, m in enumerate(sorted({m for t in textes for m in t.split()}))}
    return pad_sequences([[mots[m] for m in t.split()] for t in textes], maxlen=longueur), len(mots) + 3


def graine(n=0):
    global _g
    _g = np.random.default_rng(n)


def installer():
    graine()
    _noms.clear()
    c = types.ModuleType("keras.layers")
    for k in (Embedding, Dense, Dropout, Flatten, GlobalAveragePooling1D, SimpleRNN, LSTM, GRU, Bidirectional, Input):
        setattr(c, k.__name__, k)
    keras = types.ModuleType("keras")
    noms = {"layers": c}
    for n, attrs in {"models": {"Sequential": Sequential}, "callbacks": {"EarlyStopping": EarlyStopping}, "optimizers": {"Adam": Adam, "SGD": SGD}, "utils": {"pad_sequences": pad_sequences, "set_random_seed": graine}, "preprocessing.sequence": {"pad_sequences": pad_sequences}}.items():
        m = types.ModuleType(f"keras.{n}")
        m.__dict__.update(attrs)
        noms[n] = m
    noms["preprocessing"] = types.ModuleType("keras.preprocessing")
    noms["preprocessing"].sequence = noms["preprocessing.sequence"]
    keras.Sequential, keras.Input = Sequential, Input
    tf = types.ModuleType("tensorflow")
    tf.keras = keras
    sys.modules.update({"keras": keras, "tensorflow": tf, "tensorflow.keras": keras})
    for n, m in noms.items():
        if "." not in n:
            setattr(keras, n, m)
        sys.modules[f"keras.{n}"] = sys.modules[f"tensorflow.keras.{n}"] = m
    return {"np": np, "keras": keras, "layers": c, "avis": avis, "coder": coder, "graine": graine}
