# Données créées pour le site : 60 chauves-souris, mêmes colonnes que bats.csv, mêmes pièges.
.creer_bats <- function() {
  set.seed(20270104)
  Diet <- rep(c(1, 2, 3, 4), c(26, 8, 24, 2))
  Clade <- c(rep(c("I", "II"), c(9, 17)), rep(c("I", "II"), c(5, 3)), rep(c("I", "II", "III", "IV"), c(7, 1, 1, 15)), "II", "II")
  BOW <- round(exp(rnorm(60, c(3.6, 2.4, 2.4, 3.4)[Diet], 0.6)), 1); BOW[4] <- 980
  BRW <- round(62 * BOW^0.72 * exp(rnorm(60, 0, 0.12)) * c(1.25, 0.9, 0.9, 1)[Diet])
  AUD <- round(0.0098 * BRW * c(0.85, 1.35, 1.6, 1.1)[Diet] * exp(rnorm(60, 0, 0.12)), 2)
  HIP <- round(0.075 * BRW * c(1.15, 0.85, 0.75, 0.8)[Diet] * exp(rnorm(60, 0, 0.1)), 2)
  MOB <- round(0.045 * BRW * c(1.2, 0.6, 0.45, 0.7)[Diet] * exp(rnorm(60, 0, 0.2)), 2)
  data.frame(Species = sprintf("espece_%02d", 1:60), Diet, Clade, BOW, BRW, AUD, MOB, HIP)
}
utils::write.table(.creer_bats(), "bats.csv", sep = ";", row.names = FALSE, quote = FALSE)

.json <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) return(if (is.null(names(x))) paste0("[", paste(vapply(x, .json, ""), collapse = ","), "]") else paste0("{", paste0(vapply(names(x), .json, ""), ":", vapply(x, .json, ""), collapse = ","), "}"))
  if (is.logical(x)) return(if (isTRUE(x)) "true" else "false")
  if (is.numeric(x)) return(if (is.na(x)) "null" else format(x))
  x <- gsub("\\", "\\\\", enc2utf8(x), fixed = TRUE); x <- gsub("\"", "\\\"", x, fixed = TRUE)
  x <- gsub("\n", "\\n", x, fixed = TRUE); x <- gsub("\t", "\\t", x, fixed = TRUE); x <- gsub("[[:cntrl:]]", "", x)
  paste0("\"", x, "\"")
}

.simple <- function(x) {
  if (is.factor(x)) return(as.character(x))
  if (is.data.frame(x)) return(lapply(as.list(x), .simple))
  if (is.table(x) || is.matrix(x)) return(list(noms = dimnames(x), valeurs = as.vector(unclass(x)), dim = dim(x)))
  if (is.list(x)) return(lapply(x, .simple))
  x
}
.egal <- function(a, b) {
  if (is.list(a) || is.list(b)) return(is.list(a) && is.list(b) && length(a) == length(b) && identical(names(a), names(b)) && all(mapply(.egal, a, b)))
  if (length(a) != length(b)) return(FALSE)
  if (!is.null(names(a)) && !is.null(names(b)) && !identical(names(a), names(b))) return(FALSE)
  if (is.numeric(a) && is.numeric(b)) {
    if (any(is.na(a) != is.na(b))) return(FALSE)
    tol <- ifelse(a == round(a, 2) & a != round(a) | b == round(b, 2) & b != round(b), 0.0051, 1e-6 * pmax(1, abs(b)))
    return(all(abs(a - b) <= tol, na.rm = TRUE))
  }
  identical(unname(a), unname(b))
}
.court <- function(x, n = 400) { t <- paste(utils::capture.output(print(x)), collapse = "\n"); if (nchar(t) > n) paste0(substr(t, 1, n), "…") else t }

.conseil <- function(m) {
  regles <- c(
    "could not find function \"([^\"]+)\"" = "Cette fonction n'existe pas ici. Vérifie l'orthographe : R distingue majuscules et minuscules.",
    "object '([^']+)' not found" = "Ce nom n'existe pas. Vérifie l'orthographe de la colonne ou de la variable, et les guillemets autour d'un texte.",
    "unexpected symbol" = "Il manque sans doute une virgule, un opérateur ou un pipe juste avant l'endroit indiqué.",
    "unexpected end of input" = "Une parenthèse ou une accolade n'est pas fermée.",
    "unexpected '\\)'|unexpected '\\}'" = "Il y a une parenthèse ou une accolade en trop.",
    "unexpected SPECIAL|unexpected '\\|>'" = "Le pipe doit être à la fin de la ligne précédente, pas au début de la suivante.",
    "unexpected '='" = "Pour comparer, écris == avec deux signes égal.",
    "non-numeric argument" = "Un calcul porte sur du texte. Vérifie le type avec str().",
    "'x' must be numeric" = "Garde seulement les colonnes numériques avant cor().",
    "undefined columns" = "Une colonne demandée n'existe pas dans la table.")
  for (r in names(regles)) if (grepl(r, m, perl = TRUE)) return(regles[[r]])
  ""
}
.erreur <- function(e, ligne = NULL) {
  m <- conditionMessage(e)
  if (is.null(ligne) && grepl("^<text>:[0-9]+", m)) ligne <- as.integer(sub("^<text>:([0-9]+).*", "\\1", m))
  list(type = "Erreur R", message = sub("^<text>:[0-9]+:[0-9]+: ", "", strsplit(m, "\n")[[1]][1]), ligne = ligne, conseil = .conseil(m))
}
.sans_prefixe <- function(code) gsub("\\b(dplyr|purrr|tidyr|ppcor|magrittr)::", "", code, perl = TRUE)
.espace <- function() { e <- new.env(parent = globalenv()); e$bats <- utils::read.table("bats.csv", header = TRUE, sep = ";"); e }

.lancer <- function(code, env) {
  ligne <- NULL
  tryCatch({
    blocs <- parse(text = .sans_prefixe(code), keep.source = TRUE)
    refs <- attr(blocs, "srcref")
    for (i in seq_along(blocs)) { ligne <- as.integer(refs[[i]][1]); v <- withVisible(eval(blocs[[i]], env)); if (v$visible) print(v$value) }
    NULL
  }, error = function(e) .erreur(e, ligne))
}
verifier <- function(code, solution, noms, appels, attendus) {
  env <- .espace(); ref <- .espace(); err <- NULL; tests <- list()
  sortie <- utils::capture.output(err <- .lancer(code, env))
  if (is.null(err)) {
    utils::capture.output(.lancer(solution, ref))
    tests <- lapply(seq_along(noms), function(i) {
      appels[i] <- .sans_prefixe(appels[i])
      brut <- eval(parse(text = if (attendus[i] == "solution") appels[i] else attendus[i]), ref)
      attendu <- .simple(brut)
      res <- tryCatch({ v <- eval(parse(text = appels[i]), env); list(juste = .egal(.simple(v), attendu), obtenu = .court(v), erreur = NULL) }, error = function(e) list(juste = FALSE, obtenu = NULL, erreur = .erreur(e)))
      list(nom = noms[i], attendu = .court(brut), obtenu = res$obtenu, juste = res$juste, erreur = res$erreur)
    })
  }
  .json(list(tests = tests, erreur = err, sortie = paste(sortie, collapse = "\n"), jobs = list(), paires = 0))
}
