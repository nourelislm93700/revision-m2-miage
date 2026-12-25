"""Imite confluent-kafka en mémoire, avec partitions, offsets, groupes et commits. Aucun serveur."""
import json
import random
import sys
import types
import zlib
from datetime import datetime, timedelta

TOPICS = {}
COMMITS = {}
_hasard = random.Random(6)


def vider(partitions=3):
    """Repart d'un Kafka vide, avec les topics du TP."""
    TOPICS.clear()
    COMMITS.clear()
    _hasard.seed(6)
    creer_topic("commandes", partitions)
    creer_topic("test-garanties", 1)


def creer_topic(nom, partitions=1):
    TOPICS[nom] = [[] for _ in range(partitions)]


def _octets(x, quoi):
    if x is None or isinstance(x, bytes):
        return x
    if isinstance(x, str):
        return x.encode("utf-8")
    raise TypeError(f"{quoi} : Kafka transporte des octets ou du texte, pas {type(x).__name__}. Pour un dictionnaire : json.dumps(…).")


class Message:
    def __init__(self, topic, partition, offset, key, value):
        self._ = topic, partition, offset, key, value

    topic = lambda self: self._[0]
    partition = lambda self: self._[1]
    offset = lambda self: self._[2]
    key = lambda self: self._[3]
    value = lambda self: self._[4]
    error = lambda self: None


class Producer:
    """Les messages attendent dans un tampon : sans flush(), rien n'est garanti."""

    def __init__(self, config):
        if "bootstrap.servers" not in config:
            raise ValueError("Il manque « bootstrap.servers » dans la configuration.")
        self.tampon = []

    def produce(self, topic, value=None, key=None, on_delivery=None, callback=None, **_):
        self.tampon.append((topic, _octets(key, "key"), _octets(value, "value"), on_delivery or callback))

    def _envoyer(self, combien):
        lot, self.tampon = self.tampon[:combien], self.tampon[combien:]
        for topic, cle, valeur, rapport in lot:
            if topic not in TOPICS:
                creer_topic(topic)
            parts = TOPICS[topic]
            # Même règle que confluent-kafka : crc32 de la clé, ou une partition au hasard sans clé.
            p = zlib.crc32(cle) % len(parts) if cle is not None else _hasard.randrange(len(parts))
            m = Message(topic, p, len(parts[p]), cle, valeur)
            parts[p].append(m)
            if rapport:
                rapport(None, m)

    def poll(self, timeout=0):
        # Le dernier message reste en attente, comme un lot pas encore plein.
        self._envoyer(max(0, len(self.tampon) - 1))
        return 0

    def flush(self, timeout=None):
        self._envoyer(len(self.tampon))
        return 0


class Consumer:
    """Un seul membre par groupe. poll() rend None quand tout est lu, puis simule Ctrl+C après trois tours vides."""

    def __init__(self, config):
        for c in ("bootstrap.servers", "group.id"):
            if c not in config:
                raise ValueError(f"Il manque « {c} » dans la configuration.")
        self.groupe, self.config, self.position, self.topic, self.vides = config["group.id"], config, {}, None, 0

    def subscribe(self, topics, **_):
        if isinstance(topics, str):
            raise TypeError("subscribe attend une liste : c.subscribe([\"commandes\"]).")
        self.topic = topics[0]
        for p, m in enumerate(TOPICS.setdefault(self.topic, [[]])):
            defaut = 0 if self.config.get("auto.offset.reset", "latest") in ("earliest", "smallest") else len(m)
            self.position[p] = COMMITS.get((self.groupe, self.topic, p), defaut)

    def poll(self, timeout=None):
        if self.topic is None:
            raise RuntimeError("Appelle subscribe avant poll.")
        for p, messages in enumerate(TOPICS[self.topic]):
            if self.position[p] < len(messages):
                self.position[p] += 1
                self.vides = 0
                self.dernier = messages[self.position[p] - 1]
                return self.dernier
        self.vides += 1
        if self.vides > 3:
            raise CtrlC("poll a rendu None plusieurs fois : le site arrête la boucle, comme Ctrl+C. Ici, sors de la boucle dès que msg vaut None.")
        return None

    def commit(self, message=None, asynchronous=True, **_):
        if message is not None:
            COMMITS[(self.groupe, message.topic(), message.partition())] = message.offset() + 1
        else:
            for p, n in self.position.items():
                COMMITS[(self.groupe, self.topic, p)] = n

    def close(self):
        pass


class CtrlC(KeyboardInterrupt, Exception):
    """Arrêt simulé d'une boucle sans fin : visible comme une erreur, ou attrapé par except KeyboardInterrupt."""


class Panne(BaseException):
    """Arrêt brutal : ni commit, ni close."""


def commande(i):
    """La commande numéro i du TP : toujours la même."""
    r = random.Random(f"42-{i}")
    ts = datetime(2026, 12, 8, 9, 0, 0) + timedelta(seconds=i * 3)
    return {"commande_id": i, "client_id": r.choice([f"c0{k}" for k in range(1, 9)]), "magasin": r.choice(["Paris", "Lyon", "Lille", "Nantes"]), "montant": round(r.uniform(5, 200), 2), "ts": ts.isoformat(timespec="seconds")}


def remplir(topic, numeros):
    p = Producer({"bootstrap.servers": "test"})
    for i in numeros:
        c = commande(i)
        p.produce(topic, key=c["client_id"], value=json.dumps(c))
    p.flush()


def contenu(topic):
    """Pour chaque partition, les couples (clé, valeur) en texte."""
    return [[(m.key().decode() if m.key() else None, m.value().decode()) for m in p] for p in TOPICS.get(topic, [])]


def consommateur(groupe="g", topic="commandes"):
    c = Consumer({"bootstrap.servers": "localhost:9092", "group.id": groupe, "auto.offset.reset": "earliest", "enable.auto.commit": False})
    c.subscribe([topic])
    return c


def apres_panne(consommer, panne_au):
    """Lance consommer(c, traiter), coupe tout juste après le traitement numéro « panne_au », puis relance. Rend les offsets traités."""
    vider()
    remplir("test-garanties", range(10))
    traites = []

    def traiter(m):
        traites.append(m.offset())
        if len(traites) == panne_au:
            raise Panne

    try:
        consommer(consommateur(topic="test-garanties"), traiter)
    except Panne:
        panne_au = 0
        consommer(consommateur(topic="test-garanties"), traiter)
    return traites


def panne_avant(consommer, panne_au):
    """Pareil, mais la panne arrive au début du traitement : il n'a pas lieu."""
    vider()
    remplir("test-garanties", range(10))
    traites, vus = [], [0]

    def traiter(m):
        vus[0] += 1
        if vus[0] == panne_au:
            raise Panne
        traites.append(m.offset())

    try:
        consommer(consommateur(topic="test-garanties"), traiter)
    except Panne:
        consommer(consommateur(topic="test-garanties"), traiter)
    return traites


def installer():
    m = types.ModuleType("confluent_kafka")
    m.Producer, m.Consumer = Producer, Consumer
    sys.modules["confluent_kafka"] = m
    vider()
