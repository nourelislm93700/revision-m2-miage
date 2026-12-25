"""Petits jeux de données créés pour le site (graines fixes). Mêmes colonnes que le TP."""
import random

from minispark import FICHIERS


def generer():
    r = random.Random(20270105)
    produits = [
        ("stylo", "Papeterie", 1.9), ("cahier", "Papeterie", 3.5), ("agenda", "Papeterie", 12.0),
        ("cafe", "Alimentation", 5.4), ("the", "Alimentation", 4.2), ("chocolat", "Alimentation", 2.8),
        ("souris", "Informatique", 24.9), ("clavier", "Informatique", 49.0), ("ecran", "Informatique", 179.0),
        ("casque", "Audio", 89.0), ("enceinte", "Audio", 59.0), ("micro", "Audio", 39.5),
    ]
    magasins = ["Paris"] * 4 + ["Lyon"] * 2 + ["Lille", "Nanterre", "Nantes", "Marseille"]
    lignes = ["id_vente,date,magasin,produit,categorie,quantite,prix_unitaire"]
    for i in range(1, 1201):
        p, c, prix = r.choice(produits)
        prix = round(prix * r.uniform(0.9, 1.1), 2)
        lignes.append(f"{i},2025-{r.randint(1, 12):02d}-{r.randint(1, 28):02d},{r.choice(magasins)},{p},{c},{r.randint(1, 5)},{prix}")
    FICHIERS["data/ventes.csv"] = "\n".join(lignes)

    sujets = ["Spark", "Hadoop", "Le driver", "Le cluster", "Kafka", "Un executor"]
    verbes = ["lit", "garde", "envoie", "découpe", "traite", "stocke"]
    objets = ["les données", "les partitions", "le fichier", "les données du cluster", "la mémoire", "les messages"]
    fins = ["en mémoire.", "sur le disque.", "par partition.", "sans attendre.", "pour le driver."]
    FICHIERS["data/textes.txt"] = "\n".join(
        " ".join(f"{r.choice(sujets)} {r.choice(verbes)} {r.choice(objets)} {r.choice(fins)}" for _ in range(r.randint(1, 3)))
        for _ in range(200)
    )

    noms = ["Amar", "Bernard", "Costa", "Diallo", "Evrard", "Faure", "Garcia", "Haddad", "Ito", "Joly"]
    villes = ["Paris", "Lyon", "Nantes", "Lille", "Marseille"]
    clients = ["id_client,nom,ville,date_inscription"]
    for i in range(1, 41):
        clients.append(f"{i},{r.choice(noms)},{r.choice(villes)},2024-{r.randint(1, 12):02d}-{r.randint(1, 28):02d}")
    FICHIERS["data/clients.csv"] = "\n".join(clients)
    commandes = ["id_commande,id_client,date,montant"]
    for i in range(1, 401):
        # Les clients 36 à 40 ne commandent jamais ; 99 est absent de clients.csv.
        c = 99 if i % 80 == 0 else r.randint(1, 35)
        commandes.append(f"{i},{c},2025-{r.randint(1, 12):02d}-{r.randint(1, 28):02d},{r.uniform(5, 500):.2f}")
    FICHIERS["data/commandes.csv"] = "\n".join(commandes)

    FICHIERS["data/serie.csv"] = "t,valeur\n" + "\n".join(f"{t},{100 + 10 * r.gauss(0, 1):.2f}" for t in range(1, 61))

    arcs = set()
    while len(arcs) < 60:
        u, v = r.randint(1, 16), r.randint(1, 20)
        if u != v:
            arcs.add((u, v))
    FICHIERS["data/graphe.txt"] = "\n".join(f"{u} {v}" for u, v in sorted(arcs))

    pages = [f"p{i:02d}" for i in range(1, 11)]
    liens = []
    for p in pages:
        autres = [q for q in pages if q != p]
        cibles = set(r.sample(autres, r.randint(1, 4)))
        if p != "p07" and r.random() < 0.6:
            cibles.add("p07")
        liens.append(" ".join([p, *sorted(cibles)]))
    FICHIERS["data/liens_web.txt"] = "\n".join(liens)

    docs = {
        "spark.txt": "Spark garde les données en mémoire. Spark lit HDFS. Le driver pilote Spark.",
        "hadoop.txt": "HDFS stocke les données en blocs. Hadoop lit HDFS à chaque étape.",
        "kafka.txt": "Kafka transporte les messages. Spark peut lire Kafka. Kafka garde les messages.",
    }
    for nom, contenu in docs.items():
        FICHIERS[f"data/documents/{nom}"] = contenu

    # Jeu du niveau 6 : même forme, autre domaine.
    livres = [
        ("Dune", "SF", 9), ("Fondation", "SF", 8), ("Neuromancien", "SF", 7), ("Emma", "Roman", 12),
        ("Germinal", "Roman", 14), ("Nana", "Roman", 11), ("Sapiens", "Essai", 15), ("Cosmos", "Essai", 13),
    ]
    biblio = ["Centre"] * 3 + ["Nord", "Sud", "Gare"]
    lignes = ["id_pret;date;bibliotheque;livre;genre;exemplaires;jours"]
    for i in range(1, 801):
        l, g, j = r.choice(livres)
        lignes.append(f"{i};2026-{r.randint(1, 9):02d}-{r.randint(1, 28):02d};{r.choice(biblio)};{l};{g};{r.randint(1, 3)};{j + r.randint(-4, 6)}")
    FICHIERS["data/prets.csv"] = "\n".join(lignes)


generer()
