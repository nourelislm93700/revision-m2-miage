# Les verbes dplyr et purrr du cours, réécrits en R de base. Le vrai paquet n'est pas livré avec le site.
`%>%` <- function(lhs, rhs) {
  appel <- substitute(rhs); env <- parent.frame()
  if (is.symbol(appel)) return(eval(as.call(list(appel, quote(.valeur))), list(.valeur = lhs), env))
  if (is.call(appel) && (identical(appel[[1]], as.name("(")) || identical(appel[[1]], as.name("function")))) return(eval(appel, env)(lhs))
  a_point <- any(vapply(as.list(appel)[-1], function(x) identical(x, as.name(".")), logical(1))) || (is.call(appel) && as.character(appel[[1]])[1] %in% c("$", "[[", "["))
  if (!a_point) appel <- as.call(c(appel[[1]], quote(.), as.list(appel)[-1]))
  eval(appel, list(. = lhs), env)
}

.groupes <- function(d) attr(d, "groupes")
.verifier <- function(d, verbe) if (!is.data.frame(d)) stop(sprintf("%s attend un data.frame en premier. Vérifie ce qui se trouve avant le pipe.", verbe), call. = FALSE)
.parts <- function(d) {
  g <- .groupes(d)
  if (is.null(g)) return(list(seq_len(nrow(d))))
  cle <- do.call(order, unname(lapply(g, function(x) d[[x]])))
  id <- do.call(paste, c(unname(lapply(g, function(x) as.character(d[[x]]))), sep = "\r"))[cle]
  unname(split(cle, factor(id, unique(id))))
}
.dans <- function(expr, d, lignes, env) {
  sous <- lapply(d, `[`, lignes)
  eval(expr, c(sous, list(n = function() length(lignes))), env)
}
.points <- function(...) eval(substitute(alist(...)))
.nom <- function(e) paste(deparse(e), collapse = "")

filter <- function(.data, ...) {
  .verifier(.data, "filter"); env <- parent.frame(); exprs <- .points(...)
  if (any(names(exprs) != "")) stop("filter compare avec ==, pas avec un seul =.", call. = FALSE)
  garde <- rep(TRUE, nrow(.data))
  for (p in .parts(.data)) for (e in exprs) garde[p] <- garde[p] & rep_len(as.logical(.dans(e, .data, p, env)), length(p))
  res <- .data[!is.na(garde) & garde, , drop = FALSE]; rownames(res) <- NULL
  attr(res, "groupes") <- .groupes(.data); res
}
select <- function(.data, ...) {
  .verifier(.data, "select"); noms <- names(.data); exprs <- .points(...)
  place <- as.list(stats::setNames(seq_along(noms), noms))
  aide <- list(starts_with = function(x) which(startsWith(noms, x)), ends_with = function(x) which(endsWith(noms, x)), contains = function(x) grep(x, noms, fixed = TRUE), everything = function() seq_along(noms))
  lire <- function(e) { v <- eval(e, c(place, aide), parent.frame(3)); if (is.character(v)) match(v, noms) else v }
  idx <- unlist(lapply(exprs, lire))
  if (length(idx) && all(idx < 0)) idx <- setdiff(seq_along(noms), -idx) else idx <- unique(idx)
  res <- .data[, idx, drop = FALSE]
  nv <- names(exprs); if (!is.null(nv)) for (i in which(nv != "")) names(res)[i] <- nv[i]
  res
}
mutate <- function(.data, ...) {
  .verifier(.data, "mutate"); env <- parent.frame(); exprs <- .points(...); g <- .groupes(.data)
  for (i in seq_along(exprs)) {
    nom <- names(exprs)[i]; if (is.null(nom) || nom == "") nom <- .nom(exprs[[i]])
    if (is.null(g)) { v <- .dans(exprs[[i]], .data, seq_len(nrow(.data)), env); .data[[nom]] <- if (is.null(v)) NULL else rep_len(v, nrow(.data)) }
    else { col <- NULL; for (p in .parts(.data)) { v <- .dans(exprs[[i]], .data, p, env); if (is.null(col)) col <- rep(v[NA_integer_], nrow(.data)); col[p] <- v }; .data[[nom]] <- col }
  }
  attr(.data, "groupes") <- g; .data
}
arrange <- function(.data, ...) {
  .verifier(.data, "arrange"); env <- parent.frame()
  cles <- lapply(.points(...), function(e) .dans(e, .data, seq_len(nrow(.data)), env))
  res <- .data[do.call(order, cles), , drop = FALSE]; rownames(res) <- NULL; res
}
desc <- function(x) -xtfrm(x)
group_by <- function(.data, ...) { .verifier(.data, "group_by"); g <- vapply(.points(...), .nom, ""); absents <- setdiff(g, names(.data)); if (length(absents)) stop(sprintf("Colonne inconnue dans group_by : %s", absents[1]), call. = FALSE); attr(.data, "groupes") <- g; .data }
ungroup <- function(x) { attr(x, "groupes") <- NULL; x }
summarise <- summarize <- function(.data, ..., .groups = NULL) {
  .verifier(.data, "summarise"); env <- parent.frame(); exprs <- .points(...); g <- .groupes(.data)
  lignes <- lapply(.parts(.data), function(p) {
    calc <- list()
    for (i in seq_along(exprs)) {
      nom <- names(exprs)[i]; if (is.null(nom) || nom == "") nom <- .nom(exprs[[i]])
      v <- eval(exprs[[i]], c(calc, lapply(.data, `[`, p), list(n = function() length(p))), env)
      if (length(v) != 1) stop(sprintf("summarise attend une seule valeur par groupe pour %s, tu en donnes %d.", nom, length(v)), call. = FALSE)
      calc[[nom]] <- v
    }
    data.frame(c(lapply(stats::setNames(g, g), function(x) .data[[x]][p[1]]), calc), check.names = FALSE)
  })
  do.call(rbind, lignes)
}
count <- function(.data, ..., sort = FALSE) {
  g <- c(.groupes(.data), vapply(.points(...), .nom, "")); attr(.data, "groupes") <- g
  res <- do.call(rbind, lapply(.parts(.data), function(p) data.frame(c(lapply(stats::setNames(g, g), function(x) .data[[x]][p[1]]), list(n = length(p))), check.names = FALSE)))
  if (sort) res <- res[order(-res$n), , drop = FALSE]; rownames(res) <- NULL; res
}
pull <- function(.data, var) .data[[.nom(substitute(var))]]
n_distinct <- function(x) length(unique(x))

.fonction <- function(f) {
  if (is.function(f)) return(f)
  if (inherits(f, "formula")) { corps <- f[[2]]; env <- environment(f); return(function(.x, .y = NULL, ...) eval(corps, list(.x = .x, . = .x, .y = .y), env)) }
  if (is.character(f) || is.numeric(f)) return(function(x, ...) x[[f]])
  stop("map attend une fonction, une formule ~ ou un nom d'élément.", call. = FALSE)
}
map <- function(.x, .f, ...) lapply(.x, .fonction(.f), ...)
.type <- function(l, nom, test, modele) { for (v in l) if (length(v) != 1 || !test(v)) stop(sprintf("%s attend une seule valeur du bon type par élément.", nom), call. = FALSE); vapply(l, identity, modele) }
map_dbl <- function(.x, .f, ...) .type(lapply(map(.x, .f, ...), function(v) if (is.integer(v)) as.numeric(v) else v), "map_dbl", is.numeric, 0)
map_int <- function(.x, .f, ...) .type(map(.x, .f, ...), "map_int", is.integer, 0L)
map_chr <- function(.x, .f, ...) .type(map(.x, .f, ...), "map_chr", is.character, "")
map_lgl <- function(.x, .f, ...) .type(map(.x, .f, ...), "map_lgl", is.logical, TRUE)
map2 <- function(.x, .y, .f, ...) Map(.fonction(.f), .x, .y, ...)
map2_dbl <- function(.x, .y, .f, ...) .type(map2(.x, .y, .f, ...), "map2_dbl", is.numeric, 0)
keep <- function(.x, .p) .x[vapply(.x, .fonction(.p), TRUE)]
discard <- function(.x, .p) .x[!vapply(.x, .fonction(.p), TRUE)]
reduce <- function(.x, .f, ...) Reduce(.fonction(.f), .x, ...)
possibly <- function(.f, otherwise) { f <- .fonction(.f); function(...) tryCatch(f(...), error = function(e) otherwise) }

# ppcor::pcor : corrélations partielles, à partir de l'inverse de la matrice de corrélation.
pcor <- function(x) { p <- solve(stats::cor(x)); r <- -stats::cov2cor(p); diag(r) <- 1; dimnames(r) <- list(colnames(x), colnames(x)); list(estimate = r) }

library <- require <- function(package, ...) {
  nom <- as.character(substitute(package))
  if (!nom %in% c("tidyverse", "dplyr", "purrr", "tidyr", "stats", "ppcor", "utils", "base")) stop(sprintf("Le paquet %s n'est pas disponible ici. Utilise-le dans RStudio.", nom), call. = FALSE)
  invisible(TRUE)
}
ggplot <- function(...) stop("Les graphiques ne s'affichent pas dans le site. Trace-les dans RStudio.", call. = FALSE)
