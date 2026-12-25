"""Imite kafka-python, MinIO, Matplotlib, Seaborn et Plotly pour les ateliers. Rien n'est envoyé ni dessiné.

Chaque outil garde ce qu'on lui demande : le site vérifie les messages, les fichiers et les graphiques décrits.
"""
import io
import sys
import types

import numpy as np
import pandas as pd

TOPICS, BUCKETS, GRAPHIQUES = {}, {}, []
_vrais = {}


def vider():
    TOPICS.clear()
    BUCKETS.clear()
    GRAPHIQUES.clear()


# --- Kafka -------------------------------------------------------------------
class KafkaProducer:
    def __init__(self, bootstrap_servers="localhost:9092", key_serializer=None, value_serializer=None, **_):
        self.cle, self.valeur, self.ferme = key_serializer, value_serializer, False

    def send(self, topic, value=None, key=None, **_):
        if self.ferme:
            raise RuntimeError("KafkaProducer is closed : le producteur est déjà fermé.")
        v = self.valeur(value) if self.valeur else value
        k = self.cle(key) if self.cle and key is not None else key
        if not isinstance(v, (bytes, bytearray, type(None))):
            raise AssertionError("Kafka transporte des octets : ajoute value_serializer, avec json.dumps(…).encode('utf-8').")
        file = TOPICS.setdefault(topic, [])
        file.append((k, bytes(v) if v is not None else None))
        accuse = types.SimpleNamespace(topic=topic, partition=0, offset=len(file) - 1)
        return types.SimpleNamespace(get=lambda timeout=None: accuse)

    def flush(self, *_, **__):
        pass

    def close(self, *_, **__):
        self.ferme = True


class KafkaConsumer:
    """Lit les messages présents, puis s'arrête. Le vrai consommateur attend la suite sans fin."""

    def __init__(self, *topics, auto_offset_reset="latest", key_deserializer=None, value_deserializer=None, **_):
        self.topics, self.cle, self.valeur = topics, key_deserializer, value_deserializer
        # Comme Kafka : sans « earliest », un nouveau groupe commence à la fin et ne voit pas les anciens messages.
        self.debut = {t: 0 if auto_offset_reset == "earliest" else len(TOPICS.get(t, [])) for t in topics}

    def __iter__(self):
        for t in self.topics:
            for i, (k, v) in enumerate(TOPICS.get(t, [])):
                if i >= self.debut[t]:
                    yield types.SimpleNamespace(topic=t, partition=0, offset=i, key=self.cle(k) if self.cle and k is not None else k, value=self.valeur(v) if self.valeur else v)

    def close(self, *_, **__):
        pass


# --- MinIO -------------------------------------------------------------------
class S3Error(Exception):
    pass


class Minio:
    def __init__(self, endpoint, access_key=None, secret_key=None, secure=True, **_):
        if "://" in endpoint:
            raise ValueError("path in endpoint is not allowed : écris localhost:9000, sans http://.")

    def bucket_exists(self, bucket_name):
        return bucket_name in BUCKETS

    def make_bucket(self, bucket_name, **_):
        if bucket_name in BUCKETS:
            raise S3Error(f"BucketAlreadyOwnedByYou : {bucket_name} existe déjà.")
        BUCKETS[bucket_name] = {}

    def _bucket(self, nom):
        if nom not in BUCKETS:
            raise S3Error(f"NoSuchBucket : crée d'abord {nom} avec make_bucket.")
        return BUCKETS[nom]

    def put_object(self, bucket_name, object_name, data, length, content_type=None, **_):
        contenu = data.read(length if length >= 0 else -1)
        if length > 0 and len(contenu) < length:
            raise ValueError("stream having not enough data : reviens au début du tampon avec seek(0).")
        self._bucket(bucket_name)[object_name] = contenu

    def get_object(self, bucket_name, object_name, **_):
        b = self._bucket(bucket_name)
        if object_name not in b:
            raise S3Error(f"NoSuchKey : {object_name}")
        r = io.BytesIO(b[object_name])
        r.release_conn = lambda: None
        return r

    def list_objects(self, bucket_name, prefix="", recursive=False, **_):
        vus = set()
        for nom in sorted(self._bucket(bucket_name)):
            if nom.startswith(prefix):
                reste = nom[len(prefix):]
                court = nom if recursive or "/" not in reste else prefix + reste.split("/")[0] + "/"
                if court not in vus:
                    vus.add(court)
                    yield types.SimpleNamespace(object_name=court, is_dir=court.endswith("/"))


def _vers_parquet(self, path=None, index=None, **_):
    """Le vrai Parquet demande pyarrow. Ici le tableau est gardé tel quel, avec la signature PAR1."""
    b = io.BytesIO()
    (self if index else self.reset_index(drop=True)).to_pickle(b)
    contenu = b"PAR1" + b.getvalue()
    if path is None:
        return contenu
    path.write(contenu)


def _lire_parquet(path, columns=None, **_):
    contenu = path if isinstance(path, bytes) else path.read()
    if contenu[:4] != b"PAR1":
        raise ValueError("Parquet magic bytes not found : ce n'est pas un fichier Parquet, ou le tampon est déjà lu (seek(0)).")
    df = pd.read_pickle(io.BytesIO(contenu[4:]))
    return df[columns] if columns else df


# --- Graphiques --------------------------------------------------------------
class Figure:
    def __init__(self, g=None):
        self.graphique = g

    def _suite(self, **options):
        if self.graphique is not None:
            if "title" in options:
                self.graphique["titre"] = options["title"]
            self.graphique["options"].update({k: v for k, v in options.items() if k != "title"})
        return self

    update_layout = update_xaxes = update_yaxes = update_traces = _suite

    def show(self, *_, **__):
        pass


def _noter(genre, valeurs, titre=None, x=None, y=None, **options):
    g = {"genre": genre, "x": x, "y": y, "titre": titre, "valeurs": valeurs, "options": {k: v for k, v in options.items() if v is not None}}
    GRAPHIQUES.append(g)
    apercu = str(valeurs)
    print(f"[Graphique simulé] {genre}, x = {x}, y = {y}" + (f", titre = {titre}" if titre else "") + f"\n  valeurs : {apercu[:300]}{'…' if len(apercu) > 300 else ''}")
    return Figure(g)


def _colonne(df, nom):
    if nom is not None and nom not in df.columns:
        raise ValueError(f"La colonne {nom!r} n'existe pas. Colonnes : {', '.join(map(str, df.columns))}.")
    return nom


def _nombre(v):
    return round(float(v), 2)


def _par(df, x, y, calcul):
    _colonne(df, x), _colonne(df, y)
    s = df.groupby(x, sort=False)[y].agg(calcul)
    return {str(k): _nombre(v) for k, v in s.items()}


def _points(df, x, y):
    return [(str(a) if not isinstance(a, (int, float, np.number)) else _nombre(a), _nombre(b)) for a, b in zip(df[_colonne(df, x)], df[_colonne(df, y)])]


def _px(genre, lire):
    def tracer(df, x=None, y=None, title=None, **o):
        for c in ("color", "size", "hover_name", "facet_col"):
            if isinstance(o.get(c), str):
                _colonne(df, o[c])
        return _noter(genre, lire(df, x, y), title, x, y, **o)

    return tracer


def _carte(df, locations=None, color=None, title=None, locationmode=None, geojson=None, **o):
    if geojson is None and locationmode == "country names":
        print("Attention : « country names » attend des pays. Des régions demandent un fichier geojson.")
    return _noter("carte", _par(df, locations, color, "sum"), title, locations, color, locationmode=locationmode, geojson=geojson, **o)


def _serie(s):
    return s.tolist() if hasattr(s, "tolist") else list(s)


def _reglage(nom):
    def regler(texte, *_, **__):
        if GRAPHIQUES:
            GRAPHIQUES[-1][nom] = texte

    return regler


def _histogramme(x, bins=10, **o):
    n, bornes = np.histogram(np.asarray(x, dtype=float), bins=bins)
    _noter("histogramme", [int(v) for v in n], None, getattr(x, "name", None), "effectif", bins=bins, **o)
    return n, bornes, None


def _boite(data=None, x=None, y=None, **o):
    s = data[x if x is not None else y] if data is not None else (x if x is not None else y)
    q1, mediane, q3 = (float(v) for v in np.percentile(s, [25, 50, 75]))
    e = q3 - q1
    return _noter("boxplot", {"q1": _nombre(q1), "mediane": _nombre(mediane), "q3": _nombre(q3), "isoles": int(((s < q1 - 1.5 * e) | (s > q3 + 1.5 * e)).sum())}, None, getattr(s, "name", None), None, **o)


def _matrice(data, **o):
    d = pd.DataFrame(data)
    return _noter("heatmap", {str(c): [_nombre(v) for v in d[c]] for c in d.columns}, None, None, None, **o)


class _Trace:
    """Remplace df.plot(…) et serie.plot(…)."""

    def __init__(self, donnees):
        self.d = donnees

    def __call__(self, kind="line", x=None, y=None, title=None, **o):
        noms = {"line": "courbe", "bar": "barres", "barh": "barres", "hist": "histogramme", "box": "boxplot", "scatter": "nuage"}
        d = self.d if isinstance(self.d, pd.Series) else (self.d.set_index(x) if x else self.d)[y or self.d.columns[-1]]
        v = [(str(a), _nombre(b)) for a, b in d.items()]
        return _noter(noms.get(kind, kind), dict(v) if kind in ("bar", "barh") else v, title, x or d.index.name, y or d.name, **o)

    def __getattr__(self, kind):
        return lambda *a, **o: self(kind=kind, **o)


def _module(nom, **contenu):
    m = types.ModuleType(nom)
    m.__dict__.update(contenu)
    return m


def _fabriquer():
    barres = _px("barres", lambda d, x, y: _par(d, x, y, "sum"))
    courbe = _px("courbe", _points)
    nuage = _px("nuage", _points)
    px = _module("plotly.express", bar=barres, line=courbe, scatter=nuage, choropleth=_carte,
                 histogram=lambda df, x=None, nbins=10, title=None, **o: _noter("histogramme", [int(v) for v in np.histogram(df[_colonne(df, x)], bins=nbins)[0]], title, x, "effectif", bins=nbins, **o),
                 pie=lambda df, names=None, values=None, title=None, **o: _noter("camembert", _par(df, names, values, "sum"), title, names, values, **o))
    sns = _module("seaborn", boxplot=_boite, heatmap=_matrice, set_theme=lambda *a, **o: None,
                  histplot=lambda data=None, x=None, bins=10, **o: Figure(_histogramme(data[x] if data is not None else x, bins=bins) and GRAPHIQUES[-1]),
                  countplot=lambda data=None, x=None, **o: _noter("barres", {str(k): int(v) for k, v in data[_colonne(data, x)].value_counts(sort=False).items()}, None, x, "effectif", **o),
                  barplot=lambda data=None, x=None, y=None, estimator="mean", **o: _noter("barres", _par(data, x, y, estimator), None, x, y, estimator=str(estimator), **o),
                  lineplot=lambda data=None, x=None, y=None, **o: _noter("courbe", _points(data, x, y), None, x, y, **o),
                  scatterplot=lambda data=None, x=None, y=None, **o: _noter("nuage", _points(data, x, y), None, x, y, **o),
                  pairplot=lambda data, **o: _noter("pairplot", [str(c) for c in data.select_dtypes("number").columns], None, None, None, **o))
    rien = lambda *a, **o: None
    plt = _module("matplotlib.pyplot", hist=_histogramme, title=_reglage("titre"), xlabel=_reglage("x"), ylabel=_reglage("y"), show=rien, figure=rien, legend=rien, grid=rien, tight_layout=rien, xticks=rien, savefig=rien, close=rien,
                  bar=lambda x, h, **o: _noter("barres", {str(a): _nombre(b) for a, b in zip(_serie(x), _serie(h))}, None, None, None, **o),
                  plot=lambda x, y=None, *a, **o: _noter("courbe", [(str(p), _nombre(q)) for p, q in zip(_serie(x), _serie(y))] if y is not None else [(i, _nombre(q)) for i, q in enumerate(_serie(x))], None, None, None, **o),
                  scatter=lambda x, y, **o: _noter("nuage", [(_nombre(p), _nombre(q)) for p, q in zip(x, y)], None, getattr(x, "name", None), getattr(y, "name", None), **o),
                  boxplot=lambda x, **o: _boite(x=x, **o))
    return {"kafka": _module("kafka", KafkaProducer=KafkaProducer, KafkaConsumer=KafkaConsumer), "minio": _module("minio", Minio=Minio, S3Error=S3Error),
            "plotly": _module("plotly", express=px), "plotly.express": px, "seaborn": sns, "matplotlib": _module("matplotlib", pyplot=plt), "matplotlib.pyplot": plt}


def installer():
    """À appeler avant un atelier qui utilise ces outils."""
    if not _vrais:
        _vrais.update(parquet=pd.DataFrame.to_parquet, lire=pd.read_parquet, df=pd.DataFrame.plot, serie=pd.Series.plot)
    sys.modules.update(_fabriquer())
    pd.DataFrame.to_parquet, pd.read_parquet = _vers_parquet, _lire_parquet
    pd.DataFrame.plot = pd.Series.plot = property(_Trace)
    vider()


def retirer():
    """Les autres ateliers retrouvent les messages habituels : pas de graphiques dans le site."""
    if _vrais:
        for m in _fabriquer():
            sys.modules.pop(m, None)
        pd.DataFrame.to_parquet, pd.read_parquet, pd.DataFrame.plot, pd.Series.plot = _vrais["parquet"], _vrais["lire"], _vrais["df"], _vrais["serie"]


# --- Lecture par les tests ---------------------------------------------------
def graphique(fonction, *args):
    """Lance la fonction et décrit le dernier graphique demandé."""
    vider()
    fonction(*args)
    if not GRAPHIQUES:
        raise ValueError("Aucun graphique demandé : appelle la fonction de tracé, avec des parenthèses.")
    return GRAPHIQUES[-1]


def envois(topic, fonction, *args):
    vider()
    fonction(*args)
    return [v.decode("utf-8") for _, v in TOPICS.get(topic, [])]


def publier(topic, valeurs):
    import json

    TOPICS.setdefault(topic, []).extend((None, json.dumps(v).encode("utf-8")) for v in valeurs)


# --- Données créées ----------------------------------------------------------
def ventes():
    """120 ventes créées, avec les colonnes de sales_data.csv."""
    g = np.random.default_rng(2026)
    n = 120
    produits = {"Clavier": "Informatique", "Écran": "Informatique", "Lampe": "Maison", "Chaise": "Maison", "Vélo": "Sport", "Ballon": "Sport"}
    prix = {"Clavier": 45, "Écran": 190, "Lampe": 30, "Chaise": 85, "Vélo": 320, "Ballon": 20}
    p = g.choice(list(produits), n)
    q = g.integers(1, 9, n)
    r = g.choice([0, 5, 10, 15, 20], n, p=[0.4, 0.2, 0.2, 0.15, 0.05])
    df = pd.DataFrame({"Date": pd.date_range("2025-01-01", periods=30).strftime("%Y-%m-%d").to_numpy()[g.integers(0, 30, n)], "Région": g.choice(["Nord", "Sud", "Est", "Ouest"], n, p=[0.4, 0.25, 0.2, 0.15]), "Produit": p,
                       "Catégorie": [produits[x] for x in p], "Quantité": q, "Remise": r})
    df["Ventes"] = [round(prix[a] * b * (1 - c / 100), 2) for a, b, c in zip(p, q, r)]
    return df


def mesures(n=12, depart="2025-10-20T10:00:00"):
    """Mesures créées, au format de producer.py."""
    g = np.random.default_rng(7)
    t = pd.Timestamp(depart)
    return [{"device_id": f"Sensor_{i % 3 + 1}", "temperature": round(24 + float(g.uniform(-6, 6)), 2), "humidity": round(60 + float(g.uniform(-10, 15)), 2), "timestamp": (t + pd.Timedelta(seconds=i)).isoformat()} for i in range(n)]


def evenements(n=12, defauts=False):
    """Franchissements créés, comme fixture.py du TP SmartTraffic. Avec « defauts » : un doublon et un score trop bas."""
    debut = pd.Timestamp("2026-01-01T08:00:00+00:00")
    lignes = [{"event_id": f"test-{i}", "camera_id": "CAM01", "video_id": "fixture", "track_id": i, "frame_id": i * 30, "timestamp": (debut + pd.Timedelta(seconds=i * 20)).isoformat(),
               "vehicle_type": ("car", "bus", "truck")[i % 3], "confidence": 0.9, "direction": "left" if i % 2 else "right"} for i in range(n)]
    return lignes + [dict(lignes[0]), dict(lignes[1], event_id="bad", confidence=0.2)] if defauts else lignes
