"""Données des TD de Deep Learning. Trois jeux sont ceux des énoncés, les autres sont créés pour le site (graines fixes)."""
import numpy as np
import pandas as pd


def _logements():
    """TP1, partie 2 : les 12 logements de l'énoncé."""
    return pd.DataFrame({
        "surface": [30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140],
        "prix": [145, 170, 198, 225, 250, 278, 305, 333, 360, 388, 415, 443],
    })


def _pages():
    """TP1, exercice 1 : même graine et mêmes tirages que l'énoncé."""
    r = np.random.RandomState(2)
    temps = r.normal(3.0, 1.0, 1000)
    return pd.DataFrame({"temps": temps, "achat": r.normal(50.0, 10.0, 1000) / temps})


def _cancer():
    """TP4 : le vrai jeu Breast Cancer Wisconsin, livré avec scikit-learn."""
    from sklearn.datasets import load_breast_cancer

    d = load_breast_cancer(as_frame=True)
    return d.frame.rename(columns={"target": "classe"})


def _californie():
    """TP2 : données créées, mêmes colonnes que California Housing. AveRooms et AveBedrms sont très liées."""
    r = np.random.default_rng(20270105)
    n = 1200
    revenu = r.gamma(4.0, 1.0, n)
    pieces = 3.5 + 0.45 * revenu + r.normal(0, 0.8, n)
    X = pd.DataFrame({
        "MedInc": revenu,
        "HouseAge": r.integers(1, 53, n).astype(float),
        "AveRooms": pieces,
        "AveBedrms": pieces / 5 + r.normal(0, 0.03, n),
        "Population": r.gamma(2.0, 700.0, n).round(),
        "AveOccup": r.normal(3.0, 0.6, n).clip(1),
        "Latitude": r.uniform(32.5, 42.0, n),
        "Longitude": r.uniform(-124.3, -114.3, n),
    }).round(4)
    prix = 0.9 + 0.42 * X.MedInc + 0.009 * X.HouseAge - 0.1 * X.AveRooms + 0.6 * X.AveBedrms - 0.2 * X.AveOccup - 0.02 * (X.Latitude - 37)
    return X.assign(MedHouseVal=(prix + r.normal(0, 0.6, n)).clip(0.15, 5.0).round(3))


def _fromages():
    """TP3 : 29 fromages créés, avec 9 variables nutritives du même type que fromage.txt."""
    r = np.random.default_rng(7)
    colonnes = ["calories", "sodium", "calcium", "lipides", "retinol", "folates", "proteines", "cholesterol", "magnesium"]
    types = {
        "pate_dure": ([385, 480, 930, 30, 85, 12, 28, 100, 40], 9),
        "pate_molle": ([315, 760, 260, 25, 90, 48, 19, 85, 20], 10),
        "bleu": ([345, 1320, 560, 29, 70, 34, 20, 90, 24], 5),
        "frais": ([105, 45, 105, 6, 45, 18, 8, 18, 11], 5),
    }
    lignes, noms = [], []
    for nom, (centre, n) in types.items():
        for i in range(n):
            lignes.append(np.array(centre) * r.normal(1, 0.08, 9))
            noms.append(f"{nom}_{i + 1}")
    return pd.DataFrame(np.round(lignes, 1), columns=colonnes, index=pd.Index(noms, name="Fromages"))


def _fraude():
    """TP6 et TD8 : 6 000 transactions créées, 60 fraudes. Colonnes réduites de creditcard.csv : Time, V1 à V6, Amount, Class."""
    r = np.random.default_rng(11)
    n, f = 5940, 60
    V = r.normal(0, 1, (n + f, 6))
    V[n:] = r.normal([-2.2, 1.8, 0.0, 1.4, 0.0, 0.0], 1.3, (f, 6))
    montant = np.concatenate([r.lognormal(3.1, 1.2, n), r.lognormal(3.6, 1.5, f)])
    d = pd.DataFrame(V, columns=[f"V{i}" for i in range(1, 7)]).round(4)
    d.insert(0, "Time", np.sort(r.integers(0, 172800, n + f)))
    d["Amount"] = montant.round(2)
    d["Class"] = [0] * n + [1] * f
    d = d.sample(frac=1, random_state=3).reset_index(drop=True)
    d["Time"] = np.sort(d["Time"].values)
    return d


def _transactions():
    """TD8, exercices 1 et 2 : même tirage que l'énoncé, 1 960 points normaux et 40 fraudes, en deux dimensions."""
    from sklearn.datasets import make_blobs

    normales, _ = make_blobs(n_samples=1960, centers=[[2, 2]], cluster_std=0.5, random_state=42)
    fraudes = np.random.RandomState(42).uniform(low=-2, high=6, size=(40, 2))
    return pd.DataFrame(np.vstack([normales, fraudes]), columns=["x1", "x2"]).assign(fraude=[0] * 1960 + [1] * 40)


def _avis():
    """TP Sentiment : 90 avis créés pour le site, trois classes équilibrées."""
    sujets = ["L'application", "Le virement", "Le service client", "La carte", "Le conseiller", "Le compte", "Le paiement", "Le support"]
    fins = {
        "positif": ["est super, merci !", "est rapide et simple.", "marche très bien, je recommande.", "n'est pas mal du tout.", "est fluide, bravo.",
                    "répond vite, je suis ravi.", "est top depuis 2 ans.", "est clair et sans frais cachés.", "m'a bien aidé.", "est excellent, rien à dire."],
        "neutre": ["est correct, sans plus.", "est dans la moyenne.", "marche, rien de spécial.", "n'est ni bon ni mauvais.", "est acceptable.",
                   "fait le minimum.", "est comme les autres.", "est moyen mais utile.", "convient pour un usage simple.", "est normal, délai de 3 jours."],
        "negatif": ["ne marche pas, je suis déçu.", "est nul et trop lent.", "est bloqué, arnaque !", "n'est pas bon.", "ne répond jamais.",
                    "a des frais cachés.", "est encore en panne.", "est une catastrophe.", "m'a coûté 40€ pour rien.", "est inadmissible, je pars."],
    }
    l = [(f"{sujets[(7 * i + 3 * k) % 8]} {f}", c) for c, fs in fins.items() for i, f in enumerate(fs) for k in range(3)]
    return pd.DataFrame(l, columns=["text", "label"]).sample(frac=1, random_state=1).reset_index(drop=True)


def _patients():
    """TP5 : 300 personnes créées, puis dégradées comme dans l'énoncé : trous, âges impossibles, fautes de frappe, doublons."""
    r = np.random.default_rng(23)
    n = 300
    taille = r.normal(1.7, 0.09, n).round(2)
    imc = r.normal(26, 5, n).clip(16, 45)
    d = pd.DataFrame({
        "Gender": r.choice(["Female", "Male"], n),
        "Age": r.integers(16, 62, n).astype(float),
        "Height": taille,
        "Weight": (imc * taille**2).round(1),
        "CAEC": r.choice(["no", "Sometimes", "Frequently", "Always"], n, p=[0.1, 0.5, 0.25, 0.15]),
        "MTRANS": r.choice(["Automobile", "Public_Transportation", "Walking"], n, p=[0.3, 0.55, 0.15]),
    })
    d["Obese"] = (imc + r.normal(0, 1.5, n) >= 30).astype(int)
    d.loc[r.choice(n, 24, replace=False), "Age"] = np.nan
    d.loc[r.choice(n, 15, replace=False), "Weight"] = np.nan
    d.loc[r.choice(n, 12, replace=False), "CAEC"] = np.nan
    d.loc[r.choice(n, 4, replace=False), "Age"] = [230.0, 199.0, -4.0, 560.0]
    for i in r.choice(n, 12, replace=False):
        d.loc[i, "Gender"] = " " + d.loc[i, "Gender"].lower()
        d.loc[i, "MTRANS"] = d.loc[i, "MTRANS"].replace("_", " ").upper()
    return pd.concat([d, d.sample(10, random_state=1)], ignore_index=True)


def _patients_propres():
    """Le même jeu, après nettoyage : fautes corrigées, âges impossibles vidés, doublons retirés. Il reste des trous."""
    d = _patients()
    d["Gender"] = d["Gender"].str.strip().str.capitalize()
    d["MTRANS"] = d["MTRANS"].str.replace(" ", "_").str.lower().map({"automobile": "Automobile", "public_transportation": "Public_Transportation", "walking": "Walking"})
    d["Age"] = d["Age"].where(d["Age"].between(10, 100))
    return d.drop_duplicates().reset_index(drop=True)


def _capteurs():
    """TD7 : 480 fenêtres créées, 40 variables, 4 activités. Seules 8 variables portent l'information."""
    from sklearn.datasets import make_classification

    X, y = make_classification(480, 40, n_informative=8, n_redundant=12, n_classes=4, n_clusters_per_class=1, class_sep=1.3, random_state=9)
    d = pd.DataFrame(X.round(4), columns=[f"capteur_{i:02d}" for i in range(1, 41)])
    return d.assign(activite=np.array(["marche", "escalier", "assis", "debout"])[y])


def _societe():
    """TD LLM : 16 courts documents internes d'une société inventée. Certains se ressemblent, d'autres trompent la recherche."""
    return [
        "VPN : le certificat VPN doit être renouvelé tous les 60 jours sur le portail interne.",
        "Panne du VPN : si ton certificat a expiré, ouvre un ticket au support, catégorie Réseau.",
        "Congés payés : chaque salarié a droit à 28 jours de congés par an, à demander dans Planor.",
        "Congé sans solde : il faut l'accord écrit du chef de service.",
        "La cantine du site de Lyon ferme le vendredi en juillet et en août.",
        "La cantine propose un plat végétarien chaque jour ; le menu est publié le lundi.",
        "Stationnement : les salariés avec un badge se garent sur le parking B.",
        "Télétravail : 2 jours par semaine au maximum, avec l'accord du manager.",
        "Matériel de télétravail : un écran et une chaise sont prêtés sur demande.",
        "Notes de frais : à envoyer dans Planor avant 45 jours, avec les justificatifs.",
        "Voyages : le train est obligatoire sous 3 heures de trajet ; l'avion demande l'accord du directeur.",
        "Le support informatique répond du lundi au vendredi, de 9 h à 18 h, au poste 3131.",
        "Mots de passe : à changer tous les 120 jours, avec 14 caractères au minimum.",
        "Le premier jour, chaque nouveau reçoit son badge et son ordinateur au bureau 12.",
        "Les salles de réunion se réservent dans l'agenda ; les plus grandes portent un nom de fleuve.",
        "La formation à la sécurité est obligatoire, à finir avant le 31 mars.",
    ]


_JEUX = {n[1:]: f for n, f in list(globals().items()) if n.startswith("_") and not n.startswith("__") and callable(f)}
_cache = {}


def charger(nom):
    """Renvoie une copie du jeu demandé."""
    if nom not in _JEUX:
        raise KeyError(f"Jeu inconnu : {nom}. Jeux disponibles : {', '.join(_JEUX)}.")
    if nom not in _cache:
        _cache[nom] = _JEUX[nom]()
    return _cache[nom].copy()
