"""TD LLM, graphes de connaissances : rdflib est réel, le petit graphe est créé pour le site."""
import re

from rdflib import RDF, RDFS, XSD, Graph, Literal, Namespace, URIRef

from donnees import boutique

NB = Namespace("http://boutique.example/kg#")

JOURNAL = """Ticket T-101 | commande C-2026-000 | Le casque grésille. Retour accepté.
Ticket T-102 | commande C-2026-006 | La veste est trop petite.
Note : la commande C-2026-003 est mentionnée par erreur.
Ticket T-103 | commande C-2026-011 | Le client a changé d'avis."""


def uri(genre, brut):
    """uri("produit", "CA-10") donne nb:produit_CA_10."""
    return NB[f"{genre}_{re.sub(r'[^A-Za-z0-9]+', '_', brut).strip('_')}"]


def court(x):
    """Écriture courte d'un nœud ou d'une valeur."""
    if isinstance(x, URIRef):
        for debut, prefixe in ((str(NB), "nb:"), (str(RDF), "rdf:"), (str(RDFS), "rdfs:"), (str(XSD), "xsd:")):
            if str(x).startswith(debut):
                return prefixe + str(x)[len(debut):]
        return str(x)
    return x.n3() if isinstance(x, Literal) and x.datatype is None else f'"{x}"^^{court(x.datatype)}' if isinstance(x, Literal) else str(x)


def triplets(g):
    """Tous les triplets, triés, en écriture courte."""
    return sorted(" ".join(map(court, t)) for t in g)


def vide():
    g = Graph()
    g.bind("nb", NB)
    return g


def graphe():
    """Le graphe complet : base, tickets et décisions. Un nouveau à chaque appel."""
    g, con = vide(), boutique()
    for ref, nom, cat, prix in con.execute("SELECT * FROM produits"):
        p, c = uri("produit", ref), uri("cat", cat.replace("É", "E"))
        for t in ((p, RDF.type, NB.Produit), (p, RDFS.label, Literal(nom)), (p, NB.prix, Literal(prix)), (p, NB.dansCategorie, c),
                  (c, RDF.type, NB.Categorie), (c, RDFS.label, Literal(cat)), (p, NB.vientDe, uri("doc", "base"))):
            g.add(t)
    for cat, jours in con.execute("SELECT * FROM delais"):
        r = uri("regle", cat.replace("É", "E"))
        for t in ((r, RDF.type, NB.Regle), (r, NB.jours, Literal(jours)), (r, NB.regit, uri("cat", cat.replace("É", "E"))), (r, NB.partieDe, uri("doc", "retours"))):
            g.add(t)
    for num, ref, jour, montant in con.execute("SELECT * FROM commandes"):
        o = uri("commande", num)
        for t in ((o, RDF.type, NB.Commande), (o, NB.contient, uri("produit", ref)), (o, NB.jour, Literal(jour, datatype=XSD.date)), (o, NB.montant, Literal(montant))):
            g.add(t)
    for num, commande in (("T-101", "C-2026-000"), ("T-102", "C-2026-006"), ("T-103", "C-2026-011")):
        k = uri("ticket", num)
        for t in ((k, RDF.type, NB.Ticket), (k, RDFS.label, Literal(f"Ticket {num}")), (k, NB.concerne, uri("commande", commande)), (k, NB.vientDe, uri("doc", "journal"))):
            g.add(t)
    comite, politique = uri("comite", "Logistique"), uri("doc", "retours")
    for t in ((politique, RDF.type, NB.Document), (politique, RDFS.label, Literal("Politique de retours")),
              (comite, RDF.type, NB.Comite), (comite, RDFS.label, Literal("Comité logistique"))):
        g.add(t)
    for num, texte in (("D1", "Délai de Noël prolongé"), ("D2", "Second entrepôt à Lyon")):
        d = uri("decision", num)
        for t in ((d, RDF.type, NB.Decision), (d, RDFS.label, Literal(texte)), (d, NB.decidePar, comite)):
            g.add(t)
    g.add((uri("decision", "D1"), NB.modifie, politique))
    return g


def avec_delais(g):
    """Ajoute des décisions de délai : une actuelle par catégorie, et une ancienne pour Son."""
    for cat, an, jours, statut in (("Son", 2026, 20, "actuel"), ("Son", 2024, 14, "archive"), ("Mode", 2026, 40, "actuel"), ("Maison", 2026, 28, "actuel")):
        d = uri("decision", f"RW-{cat}-{an}")
        for t in ((d, RDF.type, NB.Decision), (d, NB.sAppliqueA, uri("cat", cat)), (d, NB.delai, Literal(jours)), (d, NB.statut, Literal(statut))):
            g.add(t)
    return g


def espace():
    return dict(avec_delais=avec_delais, Graph=Graph, Literal=Literal, Namespace=Namespace, URIRef=URIRef, RDF=RDF, RDFS=RDFS, XSD=XSD, NB=NB,
                JOURNAL=JOURNAL, uri=uri, court=court, triplets=triplets, vide=vide, graphe=graphe, boutique=boutique)
