"""Imite Flink SQL sur un flux fini, rejoué dans l'ordre d'arrivée : watermarks, fenêtres, changements, sinks. Ce n'est pas Flink."""
import datetime
import random
import re
import sqlite3
import sys
import types

BASE = datetime.datetime(2026, 12, 8, 10)
UNITES = {"SECOND": 1, "MINUTE": 60, "HOUR": 3600, "DAY": 86400}
INTERVALLE = r"INTERVAL\s+(?:'([^']*)'|(\d+))\s+(SECOND|MINUTE|HOUR|DAY)S?\b"


class ErreurFlink(Exception):
    pass


def scenario():
    """Le scénario fixe du TP, dans l'ordre d'arrivée : 240 commandes, dont 5 très en retard."""
    g, evts = random.Random(2026), []
    for i in range(240):
        ts = BASE + datetime.timedelta(seconds=i * 1.5 + g.uniform(0, 1.5 * 0.9))
        evts.append({"commande_id": i + 1, "client_id": f"c{g.randint(1, 12):02d}", "magasin": g.choice(["Paris", "Lyon", "Lille"]), "montant": round(g.uniform(5, 200), 2), "ts": ts.replace(microsecond=0)})
    ordre = sorted((e["ts"] + datetime.timedelta(seconds=g.uniform(0, 3.0)), k) for k, e in enumerate(evts))
    arrivee = [evts[k] for _, k in ordre]
    rangs = [30, 70, 110, 150, 170]
    retards = [arrivee[p] for p in rangs]
    reste = [e for e in arrivee if not any(e is r for r in retards)]
    for p, e in sorted(zip(rangs, retards), key=lambda x: x[0], reverse=True):
        reste.insert(min(p + 60, len(reste)), e)
    return [{**e, "ts": e["ts"].strftime("%Y-%m-%dT%H:%M:%S")} for e in reste]


def _sans_commentaires(s):
    return re.sub(r"--[^\n]*", "", s).strip().rstrip(";").strip()


def _couper(s):
    """Coupe aux virgules qui ne sont ni entre parenthèses, ni dans un texte."""
    morceaux, niveau, texte, debut = [], 0, False, 0
    for i, c in enumerate(s):
        if c == "'":
            texte = not texte
        elif not texte and c in "()":
            niveau += 1 if c == "(" else -1
        elif c == "," and not niveau and not texte:
            morceaux.append(s[debut:i].strip())
            debut = i + 1
    return [m for m in [*morceaux, s[debut:].strip()] if m]


def _bloc(s, i):
    """Contenu entre la parenthèse ouverte en i et celle qui la ferme."""
    niveau, texte = 0, False
    for j in range(i, len(s)):
        if s[j] == "'":
            texte = not texte
        elif not texte and s[j] in "()":
            niveau += 1 if s[j] == "(" else -1
            if not niveau:
                return s[i + 1:j], j + 1
    raise ErreurFlink("SQL parse failed. Une parenthèse n'est pas fermée.")


def _secondes(m):
    n = m[0] if m[0] is not None and m[0] != "" else m[1]
    if not re.fullmatch(r"\d+", n or ""):
        raise ErreurFlink(f"Intervalle illisible : « {n} ». Exemple : INTERVAL '5' SECOND.")
    if len(n) > 2:
        raise ErreurFlink(f"Interval field value {n} exceeds precision of {m[2]}(2) field. Deux chiffres au maximum : écris par exemple INTERVAL '2' MINUTE.")
    return int(n) * UNITES[m[2].upper()]


def _intervalle(texte):
    m = re.fullmatch(INTERVALLE, texte.strip(), re.I)
    if not m:
        raise ErreurFlink(f"Intervalle attendu, reçu « {texte.strip()} ». Exemple : INTERVAL '1' MINUTE.")
    return _secondes(m.groups())


def _date(v, iso):
    if isinstance(v, datetime.datetime):
        return v
    if ("T" in v) != iso:
        raise ErreurFlink("Failed to deserialize JSON. La date est écrite comme 2026-12-08T10:00:21 : ajoute l'option 'json.timestamp-format.standard' = 'ISO-8601'.")
    return datetime.datetime.fromisoformat(v)


class Table:
    def __init__(self, nom, colonnes, watermark, options, cle=None, proctime=()):
        self.nom, self.colonnes, self.watermark, self.options, self.cle, self.proctime = nom, colonnes, watermark, options, cle, proctime


class Flink:
    """Une session du client SQL. Les topics sont des listes, dans l'ordre d'arrivée."""

    def __init__(self, evenements=None, prete=True):
        self.tables, self.reglages = {}, {}
        self.topics = {"commandes": list(scenario() if evenements is None else evenements)}
        self.ecrits = {}
        if prete:
            self.sql(TABLE_COMMANDES)

    def sql(self, ordre):
        s = _sans_commentaires(ordre)
        if ";" in re.sub(r"'[^']*'", "", s):
            raise ErreurFlink("only single statement supported : le client SQL n'accepte qu'une instruction à la fois.")
        verbe = (re.match(r"\w+", s) or [""])[0].upper()
        if verbe == "CREATE":
            return self._creer(s)
        if verbe == "SET":
            m = re.fullmatch(r"SET\s+'([^']+)'\s*=\s*'([^']*)'", s, re.I)
            if not m:
                raise ErreurFlink("Forme attendue : SET 'cle' = 'valeur'.")
            self.reglages[m[1]] = m[2]
            return None
        if verbe == "INSERT":
            return self._inserer(s)
        if verbe in ("SELECT", "WITH"):
            return self.requete(s)["lignes"]
        raise ErreurFlink(f"SQL parse failed. Instruction non reconnue : « {verbe} ».")

    # ----- CREATE TABLE -----
    def _creer(self, s):
        m = re.match(r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*\(", s, re.I)
        if not m:
            raise ErreurFlink("SQL parse failed. Forme attendue : CREATE TABLE nom ( … ) WITH ( … ).")
        nom, (corps, fin) = m[1], _bloc(s, m.end() - 1)
        if nom in self.tables:
            raise ErreurFlink(f"Table (or view) {nom} already exists.")
        colonnes, watermark, cle, proctime = {}, None, None, []
        for d in _couper(corps):
            w = re.fullmatch(r"WATERMARK\s+FOR\s+`?(\w+)`?\s+AS\s+`?(\w+)`?\s*(?:-\s*(INTERVAL\b.*))?", d, re.I | re.S)
            if w:
                watermark = (w[1], w[2], _intervalle(w[3]) if w[3] else 0)
                continue
            if re.match(r"WATERMARK\b", d, re.I):
                raise ErreurFlink("SQL parse failed. Forme attendue : WATERMARK FOR ts AS ts - INTERVAL '5' SECOND.")
            p = re.fullmatch(r"PRIMARY\s+KEY\s*\(([^)]*)\)\s*(NOT\s+ENFORCED)?", d, re.I)
            if p:
                if not p[2]:
                    raise ErreurFlink("Flink doesn't support ENFORCED mode for PRIMARY KEY : ajoute NOT ENFORCED. Flink ne possède pas les données, il ne peut pas vérifier la clé.")
                cle = [c.strip() for c in p[1].split(",")]
                continue
            t = re.fullmatch(r"`?(\w+)`?\s+(?:AS\s+PROCTIME\s*\(\s*\)|(BIGINT|INT|STRING|DOUBLE|BOOLEAN|TIMESTAMP(?:\s*\(\s*3\s*\))?|TIMESTAMP_LTZ\s*\(\s*3\s*\)|DECIMAL\s*\(\s*\d+\s*,\s*\d+\s*\))(\s+METADATA.*)?)", d, re.I | re.S)
            if not t:
                raise ErreurFlink(f"SQL parse failed près de « {d[:60]} ». Forme attendue : nom TYPE, avec BIGINT, STRING, DOUBLE ou TIMESTAMP(3).")
            if t[2] is None:
                proctime.append(t[1])
            colonnes[t[1]] = re.sub(r"\s", "", t[2] or "PROCTIME").upper()
        suite = s[fin:].strip()
        like = re.match(r"LIKE\s+`?(\w+)`?\s*(?:\(([^)]*)\))?\s*$", suite, re.I)
        options = {}
        if like:
            base = self._table(like[1])
            if watermark and base.watermark and not re.search(r"(OVERWRITING|EXCLUDING)\s+WATERMARKS", like[2] or "", re.I):
                raise ErreurFlink("There already exists a watermark spec for column 'ts' in the base table : ajoute (OVERWRITING WATERMARKS).")
            colonnes, options, watermark, cle = {**base.colonnes, **colonnes}, dict(base.options), watermark or base.watermark, cle or base.cle
        else:
            w = re.match(r"WITH\s*\(", suite, re.I)
            if w:
                for o in _couper(_bloc(suite, w.end() - 1)[0]):
                    k = re.fullmatch(r"'([^']+)'\s*=\s*'([^']*)'", o, re.S)
                    if not k:
                        raise ErreurFlink(f"SQL parse failed près de « {o[:60]} ». Une option s'écrit 'cle' = 'valeur', avec des apostrophes.")
                    options[k[1]] = k[2]
            elif suite:
                raise ErreurFlink(f"SQL parse failed près de « {suite[:40]} ».")
        if watermark:
            col, expr, _ = watermark
            if col not in colonnes or expr != col:
                raise ErreurFlink(f"Le watermark parle de « {col} », qui n'est pas une colonne de la table.")
            if not colonnes[col].startswith("TIMESTAMP"):
                raise ErreurFlink(f"Cannot apply '-' to arguments of type '<{colonnes[col]}> - <INTERVAL>'. Le temps d'événement doit être un TIMESTAMP(3).")
            if colonnes[col] == "TIMESTAMP":
                raise ErreurFlink("Le temps d'événement a une précision de 3 au maximum : écris TIMESTAMP(3).")
        self.tables[nom] = Table(nom, colonnes, watermark, options, cle, proctime)
        return None

    def _table(self, nom):
        for t in self.tables.values():
            if t.nom == nom:
                return t
        raise ErreurFlink(f"Object '{nom}' not found. Tables : {', '.join(self.tables) or 'aucune'}.")

    def _lire(self, t):
        """Les événements du topic, avec leur date."""
        c = t.options.get("connector")
        if c is None:
            raise ErreurFlink("Table options do not contain an option key 'connector' for discovering a connector.")
        if c not in ("kafka", "upsert-kafka"):
            raise ErreurFlink(f"Could not find any factory for identifier '{c}'. Ici, seul 'kafka' est simulé.")
        for o in ("topic", "properties.bootstrap.servers", "format"):
            if o not in t.options and not (c == "upsert-kafka" and o == "format"):
                raise ErreurFlink(f"One or more required options are missing : '{o}'.")
        topic = t.options["topic"]
        if topic not in self.topics:
            raise ErreurFlink(f"This server does not host this topic : « {topic} ».")
        if t.options.get("scan.startup.mode", "group-offsets") == "latest-offset":
            return []
        iso = t.options.get("json.timestamp-format.standard") == "ISO-8601"
        return [{k: (_date(e[k], iso) if v.startswith("TIMESTAMP") else e.get(k)) for k, v in t.colonnes.items() if v != "PROCTIME"} for e in self.topics[topic]]

    # ----- SELECT -----
    def requete(self, s):
        s = _sans_commentaires(s)
        if '"' in s:
            raise ErreurFlink("SQL parse failed. Un texte s'écrit entre apostrophes : 'Paris', pas \"Paris\".")
        if re.search(r"\bGROUP\s+BY\b[^()]*\bWHERE\b", s, re.I):
            raise ErreurFlink("SQL parse failed. WHERE s'écrit avant GROUP BY. Pour filtrer un total, utilise HAVING.")
        m = re.search(r"TABLE\s*\(\s*(TUMBLE|HOP|CUMULATE|SESSION)\s*\(", s, re.I)
        if m:
            return self._fenetres(s, m)
        if re.search(r"\b(TUMBLE|HOP|CUMULATE)\s*\(", s, re.I):
            raise ErreurFlink("Une fonction de fenêtre s'écrit dans FROM TABLE( … ) : FROM TABLE(TUMBLE(TABLE commandes, DESCRIPTOR(ts), INTERVAL '1' MINUTE)).")
        noms = [n for n in self.tables if re.search(rf"\b{n}\b", re.sub(r"'[^']*'", "", s))]
        if not noms:
            inconnue = re.search(r"\bFROM\s+`?(\w+)", s, re.I)
            self._table(inconnue[1] if inconnue else "?")
        noms_col, lignes = _executer(s, {n: (self.tables[n], self._lire(self.tables[n])) for n in noms})
        return {"colonnes": noms_col, "lignes": lignes, "fenetre": False, "maj": bool(re.search(r"\bGROUP\s+BY\b|\b(SUM|COUNT|AVG|MIN|MAX)\s*\(", s, re.I)), "tables": noms}

    def _fenetres(self, s, m):
        genre = m[1].upper()
        if genre == "SESSION":
            raise ErreurFlink("Les fenêtres de session ne sont pas simulées ici.")
        args, fin = _bloc(s, m.end() - 1)
        args = _couper(args)
        fin = _bloc(s, s.index("(", m.start()))[1]
        t0 = re.fullmatch(r"(?:DATA\s*=>\s*)?TABLE\s+`?(\w+)`?", args[0], re.I)
        d = re.fullmatch(r"(?:TIMECOL\s*=>\s*)?DESCRIPTOR\s*\(\s*`?(\w+)`?\s*\)", args[1] if len(args) > 1 else "", re.I)
        if not t0 or not d:
            raise ErreurFlink(f"{genre} attend d'abord TABLE nom, puis DESCRIPTOR(colonne de temps).")
        if len(args) != (3 if genre == "TUMBLE" else 4):
            raise ErreurFlink(f"{genre} attend " + ("une taille." if genre == "TUMBLE" else "deux durées : d'abord le pas, ensuite la taille."))
        durees = [_intervalle(a) for a in args[2:]]
        pas, taille = durees[0], durees[-1]
        if taille % pas or pas > taille:
            raise ErreurFlink(f"{genre} table function based aggregate requires size must be an integral multiple of slide : taille {taille} s, pas {pas} s. Le pas s'écrit en premier.")
        t = self._table(t0[1])
        if d[1] not in t.colonnes:
            raise ErreurFlink(f"Column '{d[1]}' not found in any table.")
        if d[1] in t.proctime:
            raise ErreurFlink("Le temps de traitement dépend de l'horloge : il n'est pas simulé ici. Essaie dans le TP.")
        if not t.watermark or t.watermark[0] != d[1]:
            raise ErreurFlink(f"The window function requires the timecol is a time attribute type, but is {t.colonnes[d[1]]}. Il manque WATERMARK FOR {d[1]} dans la table.")
        if re.search(r"\bGROUP\s+BY\b", s, re.I):
            for g in _groupes(s):
                if not {"window_start", "window_end"} <= g and {"window_start", "window_end"} & g:
                    raise ErreurFlink("Mets window_start ET window_end dans GROUP BY : sinon, Flink fait une agrégation sans fin, pas une agrégation de fenêtre.")
        ouvertes, garde, watermark = {}, [], datetime.datetime.min
        for e in self._lire(t):
            ts, s0 = e[d[1]], int((e[d[1]] - datetime.datetime(1970, 1, 1)).total_seconds())
            if genre == "CUMULATE":
                debut = s0 // taille * taille
                bornes = [(debut, debut + k) for k in range(pas, taille + 1, pas) if s0 < debut + k]
            else:
                premier = s0 // pas * pas
                bornes = [(premier - k, premier - k + taille) for k in range(0, taille, pas)]
            for a, b in bornes:
                a, b = (datetime.datetime(1970, 1, 1) + datetime.timedelta(seconds=x) for x in (a, b))
                # Fenêtre déjà émise : l'événement est en retard, il est ignoré.
                if b > watermark:
                    ouvertes.setdefault((b, a), []).append({**e, "window_start": a, "window_end": b})
            watermark = max(watermark, ts - datetime.timedelta(seconds=t.watermark[2]))
            for cle in sorted(k for k in ouvertes if k[0] <= watermark):
                garde += ouvertes.pop(cle)
        faux = Table("_fenetre", {**t.colonnes, "window_start": "TIMESTAMP(3)", "window_end": "TIMESTAMP(3)"}, None, {})
        requete = s[: m.start()] + " _fenetre " + s[fin:]
        noms, lignes = _executer(requete, {"_fenetre": (faux, garde)})
        if "window_end" in noms:
            k = noms.index("window_end")
            lignes.sort(key=lambda r: r[k])
        return {"colonnes": noms, "lignes": lignes, "fenetre": True, "maj": False, "tables": [t.nom], "ouvertes": len(ouvertes)}

    def journal(self, requete):
        """Rejoue le flux un événement à la fois. Rend les changements : (op, ligne)."""
        s = _sans_commentaires(requete)
        nom = self.requete(s)["tables"][0]
        t = self.tables[nom]
        evts, avant, sortie = self._lire(t), {}, []
        groupe = _groupes(s)
        for i in range(1, len(evts) + 1):
            noms, lignes = _executer(s, {nom: (t, evts[:i])})
            cles = [k for k, n in enumerate(noms) if groupe and n in groupe[0]]
            apres = {tuple(r[k] for k in cles) if groupe else j: r for j, r in enumerate(lignes)}
            for c, r in apres.items():
                if c not in avant:
                    sortie.append(("+I", r))
                elif avant[c] != r:
                    sortie += [("-U", avant[c]), ("+U", r)]
            sortie += [("-D", r) for c, r in avant.items() if c not in apres]
            avant = apres
        return sortie

    # ----- INSERT INTO -----
    def _inserer(self, s):
        m = re.match(r"INSERT\s+INTO\s+`?(\w+)`?\s+(?=SELECT|WITH)", s, re.I)
        if not m:
            raise ErreurFlink("Forme attendue : INSERT INTO table_de_sortie SELECT …")
        t, r = self._table(m[1]), self.requete(s[m.end():])
        c = t.options.get("connector")
        if c not in ("kafka", "upsert-kafka"):
            raise ErreurFlink("Table options do not contain an option key 'connector'." if c is None else f"Could not find any factory for identifier '{c}'.")
        if len(r["colonnes"]) != len(t.colonnes):
            raise ErreurFlink(f"Column types of query result and sink for '{t.nom}' do not match : {len(r['colonnes'])} colonnes calculées, {len(t.colonnes)} attendues.")
        for i, (n, typ) in enumerate(t.colonnes.items()):
            for ligne in r["lignes"][:1]:
                v = ligne[i]
                juste = isinstance(v, int) if typ in ("INT", "BIGINT") else isinstance(v, (int, float)) if typ == "DOUBLE" else isinstance(v, str) and bool(re.match(r"\d{4}-\d\d-\d\d \d", v)) == typ.startswith("TIMESTAMP")
                if not juste:
                    raise ErreurFlink(f"Column types of query result and sink for '{t.nom}' do not match : la colonne « {n} » est {typ}, mais reçoit {v!r}.")
        if c == "upsert-kafka" and not t.cle:
            raise ErreurFlink("'upsert-kafka' tables require to define a PRIMARY KEY constraint.")
        if c == "kafka" and r["maj"]:
            raise ErreurFlink(f"Table sink '{t.nom}' doesn't support consuming update changes which is produced by node GroupAggregate. Un topic simple n'accepte que des ajouts : utilise une fenêtre, ou 'upsert-kafka' avec une clé primaire.")
        exact = t.options.get("sink.delivery-guarantee", "at-least-once")
        if exact not in ("exactly-once", "at-least-once", "none"):
            raise ErreurFlink(f"Invalid value for option 'sink.delivery-guarantee' : « {exact} ».")
        if exact == "exactly-once" and "sink.transactional-id-prefix" not in t.options:
            raise ErreurFlink("sink.transactional-id-prefix must be specified when using DeliveryGuarantee.EXACTLY_ONCE.")
        if exact == "exactly-once" and int(t.options.get("properties.transaction.timeout.ms", "3600000")) > 900000:
            raise ErreurFlink("The transaction timeout is larger than the maximum value allowed by the broker : Kafka refuse plus de 15 minutes, Flink en demande 60. Ajoute 'properties.transaction.timeout.ms' = '600000'.")
        self.ecrits.setdefault(t.options.get("topic", t.nom), []).append((t, r["lignes"], exact == "exactly-once"))
        return None

    def lire(self, topic, isolation="read_uncommitted", panne=False):
        """Contenu du topic de sortie. « panne » : un TaskManager tombe une fois avant la fin."""
        points, sortie = "execution.checkpointing.interval" in self.reglages, []
        for t, lignes, exact in self.ecrits.get(topic, []):
            if t.options["connector"] == "upsert-kafka":
                k = [list(t.colonnes).index(c) for c in t.cle]
                sortie += list({tuple(r[i] for i in k): r for r in lignes}.values())
                continue
            if exact and isolation == "read_committed" and not points:
                continue
            # Après la panne : reprise au dernier checkpoint (3 lignes avant la fin), ou au tout début sans checkpoint.
            refaites = (lignes[-3:] if points else lignes) if panne else []
            sortie += lignes + ([] if exact and isolation == "read_committed" else refaites)
        return sortie


TABLE_COMMANDES = """CREATE TABLE commandes (
  commande_id BIGINT, client_id STRING, magasin STRING, montant DOUBLE, ts TIMESTAMP(3),
  WATERMARK FOR ts AS ts - INTERVAL '5' SECOND
) WITH ('connector' = 'kafka', 'topic' = 'commandes', 'properties.bootstrap.servers' = 'kafka:19092',
  'scan.startup.mode' = 'earliest-offset', 'format' = 'json', 'json.timestamp-format.standard' = 'ISO-8601')"""


def _groupes(s):
    """Les colonnes de chaque GROUP BY."""
    return [{c.strip().strip("`").split(".")[-1] for c in _couper(g)} for g in re.findall(r"\bGROUP\s+BY\s+(.+?)(?=\bHAVING\b|\bORDER\b|\bLIMIT\b|\)|$)", s, re.I | re.S)]


def _verifier_groupes(s):
    """Flink refuse une colonne ni groupée ni agrégée. SQLite l'accepterait."""
    for m in re.finditer(r"\bSELECT\s+((?:(?!\bSELECT\b).)+?)\s+FROM\b((?:(?!\bSELECT\b).)*?)\bGROUP\s+BY\s+(.+?)(?=\bHAVING\b|\bORDER\b|\bLIMIT\b|\)|$)", s, re.I | re.S):
        groupe = {c.strip().strip("`").split(".")[-1] for c in _couper(m[3])}
        for c in _couper(m[1]):
            n = re.fullmatch(r"(?:\w+\.)?`?(\w+)`?(?:\s+(?:AS\s+)?\w+)?", c, re.I)
            if n and n[1] not in groupe:
                raise ErreurFlink(f"Expression '{n[1]}' is not being grouped : ajoute « {n[1]} » à GROUP BY.")


def _executer(s, tables):
    _verifier_groupes(s)
    s = re.sub(r"((?:\w+\.)?\w+)\s*([+-])\s*" + INTERVALLE, lambda m: f"_decaler({m[1]}, {m[2]}{_secondes(m.groups()[2:])})", s, flags=re.I)
    base = sqlite3.connect(":memory:")
    try:
        base.create_function("_decaler", 2, lambda d, n: None if d is None else str(datetime.datetime.fromisoformat(d) + datetime.timedelta(seconds=n)))
        for nom, (t, evts) in tables.items():
            cols = [c for c in t.colonnes if t.colonnes[c] != "PROCTIME"]
            genre = lambda c: "TEXT" if t.colonnes[c].startswith(("STRING", "TIMESTAMP")) else "REAL" if t.colonnes[c] == "DOUBLE" else "INTEGER"
            base.execute(f'CREATE TABLE "{nom}" ({", ".join(f"{c} {genre(c)}" for c in cols)})')
            base.executemany(f'INSERT INTO "{nom}" VALUES ({", ".join("?" * len(cols))})', [[str(e[c]) if isinstance(e[c], datetime.datetime) else e[c] for c in cols] for e in evts])
        cur = base.execute(s)
        return [d[0] for d in cur.description], cur.fetchall()
    except sqlite3.Error as e:
        t = str(e)
        m = re.match(r"no such (table|column): (.+)", t)
        if m and m[1] == "column":
            raise ErreurFlink(f"Column '{m[2]}' not found in any table.") from None
        if m:
            raise ErreurFlink(f"Object '{m[2]}' not found.") from None
        if "misuse of aliased window" in t:
            raise ErreurFlink("Column 'rang' not found in any table : le rang se filtre dans une requête extérieure.") from None
        raise ErreurFlink(f"SQL parse failed. {t}") from None
    finally:
        base.close()


# ----- Un opérateur avec état, comme dans PyFlink -----
class _Etat:
    def __init__(self, cases, ctx):
        self._cases, self._ctx = cases, ctx

    value = lambda self: self._cases.get(self._ctx.cle)

    def update(self, v):
        self._cases[self._ctx.cle] = v

    def clear(self):
        self._cases.pop(self._ctx.cle, None)


class ValueStateDescriptor:
    def __init__(self, name, value_type_info=None):
        self.name = name


class RuntimeContext:
    def __init__(self, etats):
        self._etats, self.cle = etats, None

    def get_state(self, d):
        return _Etat(self._etats.setdefault(d.name, {}), self)

    get_current_key = lambda self: self.cle


class KeyedProcessFunction:
    Context = RuntimeContext

    def open(self, runtime_context):
        pass

    def process_element(self, value, ctx):
        raise NotImplementedError("Écris process_element.")


def derouler(classe, evenements, cle, panne=None):
    """Applique la fonction, clé par clé. Avec « panne » : checkpoint, puis TaskManager perdu avant cet événement."""
    etats, sortie = {}, []

    def demarrer():
        ctx, f = RuntimeContext(etats), classe()
        f.open(ctx)
        return ctx, f

    ctx, f = demarrer()
    for i, e in enumerate(evenements):
        if i == panne:
            ctx, f = demarrer()
        ctx.cle = cle(e)
        sortie += list(f.process_element(e, ctx) or [])
    return sortie


def installer():
    m = {n: types.ModuleType(n) for n in ("pyflink", "pyflink.common", "pyflink.datastream", "pyflink.datastream.state")}
    genre = types.SimpleNamespace(DOUBLE=lambda: None, FLOAT=lambda: None, STRING=lambda: None, INT=lambda: None, LONG=lambda: None, PICKLED_BYTE_ARRAY=lambda: None)
    m["pyflink.common"].Types = genre
    m["pyflink.datastream"].KeyedProcessFunction, m["pyflink.datastream"].RuntimeContext = KeyedProcessFunction, RuntimeContext
    m["pyflink.datastream.state"].ValueStateDescriptor = ValueStateDescriptor
    sys.modules.update(m)
    return {"Flink": Flink, "scenario": scenario, "derouler": derouler, "arrondi": lambda lignes: sorted(tuple(round(v, 2) if isinstance(v, float) else v for v in r) for r in lignes)}
