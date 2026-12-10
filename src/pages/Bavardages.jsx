import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useStore } from "../store/StoreContext.jsx";
import { useAuth } from "../store/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { Button, Card, EmptyState, ErrorBox, Field, Modal, PageHeader } from "../components/ui.jsx";
import Icon from "../components/Icon.jsx";
import { ANNEE_SCOLAIRE, PERIODES, RENTREE, TRIMESTRES, aujourdhui, cleNom, fmtPeriode, indexBy, parNiveau, trimestreDe } from "../utils.js";

const ONGLETS = [
  { id: "1", label: "1er trimestre", court: "T1" },
  { id: "2", label: "2e trimestre", court: "T2" },
  { id: "3", label: "3e trimestre", court: "T3" },
  { id: "annee", label: "Année", court: "Année" },
];

/* ---------- Dates (AAAA-MM-JJ, heure locale) ---------- */
const enDate = (d) => new Date(d + "T12:00"); // midi : pas de surprise au changement d'heure
const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
const lendemain = (d) => {
  const x = enDate(d);
  x.setDate(x.getDate() + 1);
  return iso(x);
};
/** Ordre du jour de la semaine, comme dans « Jours » : 1 = lundi … 7 = dimanche */
const ordreDuJour = (d) => enDate(d).getDay() || 7;
const fmtJour = (d) => enDate(d).toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "");
const fmtJourMois = (d) => enDate(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
const fmtDateLongue = (d) => enDate(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Jours de cours entre deux dates incluses : ceux dont le jour de la semaine a une séance de la classe. */
function joursDeCours(ordres, debut, fin) {
  const jours = [];
  if (ordres.size === 0 || !debut || !fin) return jours;
  for (let d = debut; d <= fin; d = lendemain(d)) if (ordres.has(ordreDuJour(d))) jours.push(d);
  return jours;
}

// Couleur d'un total de bavardages
const tonTotal = (n) => (n === 0 ? "text-gray-300" : n >= 3 ? "font-semibold text-red-600" : "font-semibold text-amber-700");

/* ---------- Pointage d'un cours : on coche les élèves qui ont bavardé ---------- */
function Pointage({ classe, eleves, dateInitiale, joursRecents, ordresCours, cochesDe, onCancel, onSaved }) {
  const { enregistrerBavardages } = useStore();
  const [date, setDate] = useState(dateInitiale);
  const [coches, setCoches] = useState(() => cochesDe(dateInitiale));
  const [recherche, setRecherche] = useState("");
  const [error, setError] = useState(null);
  const [enCours, setEnCours] = useState(false);

  // Une autre date : on repart du pointage déjà enregistré pour ce jour
  const choisirDate = (d) => {
    setDate(d);
    setError(null);
    if (d) setCoches(cochesDe(d));
  };
  const basculer = (id) =>
    setCoches((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const horsTrimestre = date && !trimestreDe(date);
  const pasCours = date && !horsTrimestre && ordresCours.size > 0 && !ordresCours.has(ordreDuJour(date));
  const q = cleNom(recherche);
  const affiches = eleves.map((e, i) => ({ e, num: i + 1 })).filter(({ e }) => !q || cleNom(e.nom_prenoms).includes(q));

  const enregistrer = async () => {
    setEnCours(true);
    const r = await enregistrerBavardages(classe.id, date, eleves.filter((e) => coches.has(e.id)).map((e) => e.id));
    setEnCours(false);
    if (!r.ok) return setError(r.error);
    onSaved(r.bavardages.length, date);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="b-date" className="text-sm font-semibold">Jour du cours</label>
        <input id="b-date" type="date" className="field" value={date} onChange={(e) => choisirDate(e.target.value)} required />
        {joursRecents.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1" aria-label="Derniers jours de cours">
            {joursRecents.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => choisirDate(d)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition ${
                  d === date ? "border-ink bg-ink text-ground" : "border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                {d === aujourdhui() ? "Aujourd'hui" : `${fmtJour(d)} ${fmtJourMois(d)}`}
              </button>
            ))}
          </div>
        )}
        {horsTrimestre ? (
          <p className="text-sm text-red-600">Cette date n'est dans aucun trimestre (vacances ou hors année scolaire).</p>
        ) : pasCours ? (
          <p className="flex items-start gap-1.5 text-sm text-amber-700">
            <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
            D'après l'emploi du temps, {classe.nom} n'a pas cours le {fmtJour(date)}. Vous pouvez quand même pointer ce jour.
          </p>
        ) : null}
      </div>

      {eleves.length > 8 && (
        <div className="relative">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <label className="sr-only" htmlFor="b-recherche">Rechercher un élève</label>
          <input
            id="b-recherche"
            type="search"
            className="h-11 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-base outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15 sm:text-[15px]"
            placeholder="Rechercher un élève…"
            autoComplete="off"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />
        </div>
      )}

      <ul className="max-h-[48vh] overflow-y-auto rounded-xl border border-line">
        {affiches.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Aucun élève ne correspond à « {recherche.trim()} ».</li>}
        {affiches.map(({ e, num }) => {
          const coche = coches.has(e.id);
          return (
            <li key={e.id} className="border-b border-gray-100 last:border-0">
              <label className={`flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 transition-colors ${coche ? "bg-amber-50" : "hover:bg-ground"}`}>
                <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted">{num}</span>
                <span className={`min-w-0 flex-1 truncate text-[15px] ${coche ? "font-semibold" : ""}`}>{e.nom_prenoms}</span>
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-amber-600" checked={coche} onChange={() => basculer(e.id)} />
              </label>
            </li>
          );
        })}
      </ul>

      <ErrorBox message={error} />
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-sm text-muted">
          {coches.size === 0 ? "Aucun élève coché" : `${coches.size} élève(s) ${coches.size > 1 ? "ont" : "a"} bavardé`}
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>Annuler</Button>
          <Button icon="check" disabled={!date || horsTrimestre || enCours} onClick={enregistrer}>Enregistrer</Button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Feuille des bavardages imprimable ---------- */
// Établissement, matière et professeur : partagés avec la feuille de notes
const CLE_OPTIONS_NOTES = "feuille-notes-options";
const CLE_OPTIONS_BAVARDAGES = "feuille-bavardages-options";
const JOURS_PAR_FEUILLE = 30; // colonnes de dates par feuille A4 paysage (au-delà : feuille suivante)
// « 6e 1 » → « 6ème 1 » ; « 2nde A » et « Tle D » restent tels quels
const nomClasseLong = (nom = "") => nom.replace(/^(\d)e\b/i, "$1ème");

const lireJson = (cle) => {
  try {
    return JSON.parse(localStorage.getItem(cle)) ?? {};
  } catch {
    return {};
  }
};

function lireOptionsImpression(utilisateur) {
  const { etablissement, matiere, professeur } = lireJson(CLE_OPTIONS_NOTES);
  return {
    etablissement: etablissement ?? "COLLEGE PRIVE OBETON YOPOUGON",
    matiere: matiere ?? "",
    professeur: professeur ?? utilisateur?.nom ?? "",
    contenu: "coches",
    ...lireJson(CLE_OPTIONS_BAVARDAGES),
  };
}

const CONTENUS = [
  ["coches", "Avec les bavardages pointés", "Tous les jours de cours du trimestre, cochés d'une croix"],
  ["jours-pointes", "Seulement les jours avec bavardages", "Une feuille plus courte : les jours où au moins un élève a bavardé"],
  ["vierge", "Feuille vierge", "Les jours de cours du trimestre, à cocher à la main en classe"],
];

function OptionsImpression({ utilisateur, annuel, onCancel, onPrint }) {
  const [form, setForm] = useState(() => lireOptionsImpression(utilisateur));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    const { etablissement, matiere, professeur, contenu } = form;
    localStorage.setItem(CLE_OPTIONS_NOTES, JSON.stringify({ ...lireJson(CLE_OPTIONS_NOTES), etablissement, matiere, professeur }));
    localStorage.setItem(CLE_OPTIONS_BAVARDAGES, JSON.stringify({ contenu }));
    onPrint(form);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Établissement" htmlFor="pb-eta">
        <input id="pb-eta" className="field" value={form.etablissement} onChange={set("etablissement")} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Matière" htmlFor="pb-mat">
          <input id="pb-mat" className="field" value={form.matiere} onChange={set("matiere")} placeholder="Ex. Informatique" />
        </Field>
        <Field label="Professeur" htmlFor="pb-prof">
          <input id="pb-prof" className="field" value={form.professeur} onChange={set("professeur")} />
        </Field>
      </div>
      {annuel ? (
        <p className="text-sm text-muted">Récapitulatif de l'année : nombre de bavardages de chaque élève par trimestre.</p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-semibold">Contenu</legend>
          {CONTENUS.map(([valeur, titre, texte]) => (
            <label key={valeur} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${form.contenu === valeur ? "border-accent bg-accent/5" : "border-line"}`}>
              <input type="radio" name="pb-contenu" className="mt-1 accent-accent" checked={form.contenu === valeur} onChange={() => setForm((f) => ({ ...f, contenu: valeur }))} />
              <span>
                <span className="block text-[15px] font-semibold">{titre}</span>
                <span className="block text-sm text-muted">{texte}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="text-sm text-muted">Pour obtenir un PDF, choisissez « Enregistrer au format PDF » comme imprimante.</p>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onCancel}>Annuler</Button>
        <Button type="submit" icon="printer">Imprimer</Button>
      </div>
    </form>
  );
}

function FeuilleBavardages({ options, classe, trimestre, eleves, colonnes, aBavarde, totalDe }) {
  const annuel = !trimestre;
  const vierge = !annuel && options.contenu === "vierge";
  const jours = annuel ? [] : options.contenu === "jours-pointes" ? colonnes.filter((d) => eleves.some((e) => aBavarde.has(`${e.id}|${d}`))) : colonnes;
  // Beaucoup de jours : plusieurs feuilles, chacune avec tous les élèves
  const groupes = [];
  for (let i = 0; i < jours.length; i += JOURS_PAR_FEUILLE) groupes.push(jours.slice(i, i + JOURS_PAR_FEUILLE));
  if (groupes.length === 0) groupes.push([]);
  const total = (eleveId, t) => (vierge ? "" : totalDe(eleveId, t));

  const tableau = (groupe) => (
    <table>
      <colgroup>
        <col style={{ width: "7mm" }} />
        <col style={{ width: "18.5mm" }} />
        <col style={{ width: annuel ? "80mm" : "58mm" }} />
        {annuel ? [1, 2, 3].map((t) => <col key={t} />) : groupe.map((d) => <col key={d} />)}
        <col style={{ width: annuel ? "22mm" : "12mm" }} />
      </colgroup>
      <thead>
        <tr>
          <th>N°</th>
          <th>MATRICULE</th>
          <th>NOM ET PRENOMS</th>
          {annuel
            ? [1, 2, 3].map((t) => <th key={t}>{TRIMESTRES[t].toUpperCase()}</th>)
            : groupe.map((d) => (
                <th key={d} className="fn-eval">
                  <span style={{ textTransform: "capitalize" }}>{fmtJour(d)}</span>
                  <br />
                  {fmtJourMois(d)}
                </th>
              ))}
          <th>TOTAL</th>
        </tr>
      </thead>
      <tbody>
        {eleves.map((e, i) => (
          <tr key={e.id}>
            <td className="fn-num">{i + 1}</td>
            <td className="fn-c">{e.matricule ?? ""}</td>
            <td className="fn-nom">{e.nom_prenoms}</td>
            {annuel
              ? [1, 2, 3].map((t) => <td key={t} className="fn-c">{total(e.id, t) || ""}</td>)
              : groupe.map((d) => <td key={d} className="fn-note">{!vierge && aBavarde.has(`${e.id}|${d}`) ? "X" : ""}</td>)}
            <td className="fn-c"><strong>{total(e.id, trimestre) || ""}</strong></td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return createPortal(
    <div className="feuille-impression">
      {/* Trimestre : A4 paysage pour loger les jours de cours */}
      {!annuel && <style>{"@page { size: A4 landscape; margin: 7mm 9mm; }"}</style>}
      {groupes.map((groupe, p) => (
        <div key={p} className={p > 0 ? "fn-page-suivante" : undefined}>
          <div className="fn-entete">
            <div className="fn-ecole">
              <div>{options.etablissement}</div>
              <div>Classe : {nomClasseLong(classe?.nom)}</div>
              <div>Effectif : {eleves.length}</div>
            </div>
            <dl className="fn-infos">
              <dt>Année scolaire</dt><dd>{ANNEE_SCOLAIRE}</dd>
              <dt>Période</dt><dd>{annuel ? "Année" : TRIMESTRES[trimestre]}</dd>
              <dt>Matière</dt><dd>{options.matiere}</dd>
              <dt>Prof</dt><dd>{options.professeur}</dd>
            </dl>
          </div>
          <h1 className="fn-titre">
            FEUILLE DES BAVARDAGES
            {groupes.length > 1 && ` (${p + 1}/${groupes.length})`}
          </h1>
          {tableau(groupe)}
        </div>
      ))}
    </div>,
    document.body
  );
}

/* ---------- Ligne d'un élève dans la grille ----------
   Mémorisée : un clic ne redessine que les lignes dont les props changent.
   Les props sont des valeurs simples (nombres, chaînes) ou des références stables. */
const LigneEleve = memo(function LigneEleve({ eleve: e, num, total, t1, t2, t3, colonnes, libelles, pointes, enCours, colNom, onBasculer }) {
  const pointees = useMemo(() => new Set(pointes ? pointes.split(",") : []), [pointes]);
  return (
    <tr className="group">
      <td className={`${colNom} border-b border-gray-100 px-3 py-2 group-hover:bg-ground`}>
        <span className="mr-2 inline-block w-5 text-right text-xs tabular-nums text-muted">{num}</span>
        {e.nom_prenoms}
      </td>
      <td className={`border-b border-gray-100 bg-ground/60 px-3 py-2 text-center tabular-nums ${tonTotal(total)}`}>{total}</td>
      {colonnes
        ? colonnes.map((d) => {
            const oui = pointees.has(d);
            return (
              <td key={d} className="border-b border-gray-100 p-0 text-center group-hover:bg-ground/60">
                <button
                  type="button"
                  aria-pressed={oui}
                  aria-label={`${e.nom_prenoms} a bavardé le ${libelles.get(d).longue}`}
                  disabled={enCours.includes(d)}
                  onClick={() => onBasculer(e.id, d)}
                  className="flex h-10 w-full min-w-11 items-center justify-center transition hover:bg-amber-50 disabled:opacity-50"
                >
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${
                      oui ? "border-amber-600 bg-amber-500 text-white" : "border-gray-200 bg-surface"
                    }`}
                  >
                    {oui && <Icon name="check" size={14} strokeWidth={3} />}
                  </span>
                </button>
              </td>
            );
          })
        : [t1, t2, t3].map((n, t) => (
            <td key={t} className={`border-b border-gray-100 px-3 py-2 text-center tabular-nums group-hover:bg-ground/60 ${tonTotal(n)}`}>{n}</td>
          ))}
    </tr>
  );
});

/* ---------- Page ---------- */
export default function Bavardages({ goTo }) {
  const { data, enregistrerBavardages } = useStore();
  const toast = useToast();
  const classes = useMemo(() => [...data.classes].sort(parNiveau), [data.classes]);
  const [classeId, setClasseId] = useState(
    () => classes.find((c) => data.eleves.some((e) => e.classe_id === c.id))?.id ?? classes[0]?.id ?? ""
  );
  // Ouvre sur le trimestre en cours (pendant les vacances : le suivant ; après l'année : le 3e)
  const [onglet, setOnglet] = useState(() => {
    const jour = aujourdhui();
    return String(trimestreDe(jour) ?? [1, 2, 3].find((n) => PERIODES[n][0] && jour < PERIODES[n][0]) ?? 3);
  });
  const [pointage, setPointage] = useState(null); // date du pointage ouvert, null = fermé
  const [enCours, setEnCours] = useState(() => new Set()); // jours en cours d'enregistrement (clic dans la grille)
  const [recherche, setRecherche] = useState("");
  const grilleRef = useRef(null);
  const { utilisateur } = useAuth();
  const [optionsOuvertes, setOptionsOuvertes] = useState(false);
  const [impression, setImpression] = useState(null); // options de la feuille en cours d'impression

  const classe = classes.find((c) => c.id === classeId);
  const eleves = useMemo(
    () =>
      data.eleves
        .filter((e) => e.classe_id === classeId)
        .sort((a, b) => cleNom(a.nom_prenoms).localeCompare(cleNom(b.nom_prenoms), "fr")),
    [data.eleves, classeId]
  );

  // Jours de la semaine (ordre 1-7) où la classe a cours, d'après l'emploi du temps
  const ordresCours = useMemo(() => {
    const J = indexBy(data.jours);
    return new Set(data.seances.filter((s) => s.classe_id === classeId && J[s.jour_id]?.actif).map((s) => J[s.jour_id].ordre));
  }, [data.jours, data.seances, classeId]);

  const bavardagesClasse = useMemo(() => data.bavardages.filter((b) => b.classe_id === classeId), [data.bavardages, classeId]);
  const aBavarde = useMemo(() => new Set(bavardagesClasse.map((b) => `${b.eleve_id}|${b.date}`)), [bavardagesClasse]);
  const cochesDe = (date) => new Set(bavardagesClasse.filter((b) => b.date === date).map((b) => b.eleve_id));

  /** Tous les comptages en un seul passage sur les bavardages de la classe */
  const stats = useMemo(() => {
    const parEleve = new Map(); // eleve_id → [année, T1, T2, T3]
    const datesEleve = new Map(); // eleve_id → dates pointées
    const parDate = new Map(); // date → nombre d'élèves pointés
    const parTrimestre = [0, 0, 0, 0]; // [année, T1, T2, T3]
    for (const b of bavardagesClasse) {
      const t = trimestreDe(b.date);
      let c = parEleve.get(b.eleve_id);
      if (!c) parEleve.set(b.eleve_id, (c = [0, 0, 0, 0]));
      c[0]++;
      parTrimestre[0]++;
      if (t) {
        c[t]++;
        parTrimestre[t]++;
      }
      (datesEleve.get(b.eleve_id) ?? datesEleve.set(b.eleve_id, []).get(b.eleve_id)).push(b.date);
      parDate.set(b.date, (parDate.get(b.date) ?? 0) + 1);
    }
    // Chaîne par élève : une prop simple pour la ligne mémorisée
    const pointesEleve = new Map([...datesEleve].map(([id, dates]) => [id, dates.join(",")]));
    return { parEleve, pointesEleve, parDate, parTrimestre };
  }, [bavardagesClasse]);
  const totalDe = (eleveId, t) => stats.parEleve.get(eleveId)?.[t ?? 0] ?? 0;

  const jour = aujourdhui();
  const trimestre = onglet === "annee" ? null : Number(onglet);
  /** Colonnes du trimestre : tous ses jours de cours (passés et à venir) + jours déjà pointés (même hors emploi du temps).
   *  Passées par une clé texte : le tableau garde la même référence tant que les jours ne changent pas. */
  const colonnesCle = useMemo(() => {
    if (!trimestre) return "";
    const [debut, fin] = PERIODES[trimestre];
    const cours = joursDeCours(ordresCours, debut ?? RENTREE, fin);
    const pointes = [...stats.parDate.keys()].filter((d) => trimestreDe(d) === trimestre);
    return [...new Set([...cours, ...pointes])].sort().join(",");
  }, [trimestre, ordresCours, stats]);
  const colonnes = useMemo(() => (colonnesCle ? colonnesCle.split(",") : []), [colonnesCle]);
  // Libellés des dates : mis en forme une fois par colonne, pas une fois par case
  const libelles = useMemo(
    () => new Map(colonnes.map((d) => [d, { jour: fmtJour(d), jourMois: fmtJourMois(d), longue: fmtDateLongue(d) }])),
    [colonnes]
  );

  // Recherche différée : la saisie reste fluide, la grille suit juste après
  const rechercheDifferee = useDeferredValue(recherche);
  const lignes = useMemo(() => {
    const q = cleNom(rechercheDifferee);
    return eleves.map((e, i) => ({ eleve: e, num: i + 1 })).filter((l) => !q || cleNom(l.eleve.nom_prenoms).includes(q));
  }, [eleves, rechercheDifferee]);

  // Derniers jours de cours (pour le choix rapide de la date) et date proposée à l'ouverture du pointage
  const joursRecents = useMemo(
    () => joursDeCours(ordresCours, RENTREE, jour).filter((d) => trimestreDe(d)).slice(-6).reverse(),
    [ordresCours, jour]
  );
  // Onglet d'un autre trimestre (ex. le 2e, pas encore commencé) : on propose son premier jour de cours
  const dateProposee =
    trimestre && trimestreDe(joursRecents[0] ?? jour) !== trimestre ? colonnes[0] ?? jour : joursRecents[0] ?? jour;

  // La grille s'ouvre sur le dernier jour de cours passé (au début pour un trimestre à venir)
  useEffect(() => {
    const grille = grilleRef.current;
    if (!grille) return;
    const passes = grille.querySelectorAll("th[data-passe]");
    const dernier = passes[passes.length - 1];
    grille.scrollLeft = dernier ? dernier.offsetLeft + dernier.offsetWidth - grille.clientWidth / 2 : 0;
  }, [classeId, onglet]);

  useEffect(() => {
    if (!impression) return;
    const titre = document.title;
    // Nom proposé pour le PDF
    document.title = `Feuille des bavardages - ${classe?.nom ?? ""} - ${trimestre ? TRIMESTRES[trimestre] : "Année"}`;
    const fin = () => setImpression(null);
    window.addEventListener("afterprint", fin);
    // Laisse le temps à la fenêtre d'options de se fermer et à la feuille d'être rendue
    const t = setTimeout(() => window.print(), 350);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", fin);
      document.title = titre;
    };
  }, [impression]); // eslint-disable-line react-hooks/exhaustive-deps

  const basculer = async (eleveId, date) => {
    if (enCours.has(date)) return;
    const coches = cochesDe(date);
    coches.has(eleveId) ? coches.delete(eleveId) : coches.add(eleveId);
    setEnCours((s) => new Set(s).add(date));
    const r = await enregistrerBavardages(classeId, date, [...coches]);
    setEnCours((s) => {
      const n = new Set(s);
      n.delete(date);
      return n;
    });
    if (!r.ok) toast(r.error, "error");
  };
  // Fonction stable pour les lignes mémorisées, qui appelle toujours la dernière version de basculer
  const basculerRef = useRef(basculer);
  basculerRef.current = basculer;
  const onBasculer = useCallback((eleveId, date) => basculerRef.current(eleveId, date), []);
  const enCoursCle = [...enCours].join(",");

  if (classes.length === 0) {
    return (
      <>
        <PageHeader title="Bavardages" />
        <EmptyState icon="chat" title="Créez d'abord une classe" text="Les bavardages sont pointés par classe et par jour de cours." action={<Button onClick={() => goTo("classes")}>Gérer les classes</Button>} />
      </>
    );
  }

  const totalClasse = stats.parTrimestre[trimestre ?? 0];

  const th = "sticky top-0 bg-surface px-2 py-2 text-xs font-semibold text-muted";
  const colNom = "sticky left-0 z-10 bg-surface";
  const nbColonnes = 2 + (trimestre ? colonnes.length : 3);

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            Bavardages
            {trimestre && (
              <span className="inline-flex items-center gap-1.5 font-sans text-sm font-bold tracking-normal text-muted">
                <Icon name="calendar" size={16} />
                {TRIMESTRES[trimestre]} : {fmtPeriode(trimestre).toLowerCase()}
              </span>
            )}
          </span>
        }
        subtitle={`${classe ? `${classe.nom} · ${eleves.length} élève(s) · ` : ""}Année scolaire ${ANNEE_SCOLAIRE}`}
        actions={
          <>
            <Button variant="secondary" icon="printer" disabled={eleves.length === 0} onClick={() => setOptionsOuvertes(true)}>
              Imprimer la feuille
            </Button>
            <Button icon="check" disabled={eleves.length === 0} onClick={() => setPointage(dateProposee)}>
              Pointer un cours
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="sr-only" htmlFor="b-classe">Classe</label>
        <select id="b-classe" className="field sm:w-auto! sm:min-w-44" value={classeId} onChange={(e) => setClasseId(e.target.value)}>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.nom}</option>
          ))}
        </select>
        <div role="tablist" aria-label="Période" className="grid grid-cols-4 gap-1 rounded-xl bg-surface p-1 ring-1 ring-line sm:inline-grid">
          {ONGLETS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="tab"
              aria-selected={onglet === o.id}
              onClick={() => setOnglet(o.id)}
              className={`relative rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${onglet === o.id ? "text-ground" : "text-muted hover:text-ink"}`}
            >
              {onglet === o.id && <motion.span layoutId="onglet-bavardages" className="absolute inset-0 rounded-lg bg-ink" transition={{ type: "spring", stiffness: 450, damping: 35 }} />}
              <span className="relative">
                <span className="sm:hidden">{o.court}</span>
                <span className="hidden sm:inline">{o.label}</span>
              </span>
            </button>
          ))}
        </div>
        {eleves.length > 0 && (
          <div className="relative sm:ml-auto sm:min-w-64">
            <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <label className="sr-only" htmlFor="b-filtre">Rechercher un élève</label>
            <input
              id="b-filtre"
              type="search"
              className="field pl-9! pr-9!"
              placeholder="Rechercher un élève…"
              autoComplete="off"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setRecherche("")}
            />
            {recherche && (
              <button type="button" onClick={() => setRecherche("")} aria-label="Effacer la recherche" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink">
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {eleves.length > 0 && ordresCours.size === 0 && (
        <div role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>
            {classe?.nom} n'a aucune séance dans votre emploi du temps : ses jours de cours ne peuvent pas être affichés.{" "}
            <button type="button" className="font-semibold underline" onClick={() => goTo("seances")}>Ajouter ses séances</button>
            {" "}ou pointez un cours en choisissant sa date.
          </span>
        </div>
      )}

      {eleves.length === 0 ? (
        <EmptyState
          icon="student"
          title={`Aucun élève en ${classe?.nom ?? ""}`}
          text="Importez d'abord la liste des élèves de cette classe."
          action={<Button onClick={() => goTo("eleves")}>Aller aux élèves</Button>}
        />
      ) : trimestre && colonnes.length === 0 ? (
        <EmptyState
          icon="chat"
          title={`Aucun jour de cours au ${TRIMESTRES[trimestre]}`}
          text="Pointez un cours pour noter les élèves qui ont bavardé."
          action={<Button icon="check" onClick={() => setPointage(dateProposee)}>Pointer un cours</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <div ref={grilleRef} className="overflow-x-auto">
            <table className="w-full min-w-max border-separate border-spacing-0 text-[15px]">
              <thead>
                <tr>
                  <th className={`${th} ${colNom} z-20 border-b border-line px-3 text-left`}>ÉLÈVE</th>
                  <th className={`${th} border-b border-line bg-ground! text-center text-ink`}>TOTAL</th>
                  {trimestre
                    ? colonnes.map((d) => (
                        <th
                          key={d}
                          data-passe={d <= jour ? "" : undefined}
                          className={`${th} border-b border-line p-0 text-center ${d === jour ? "text-accent" : d > jour ? "opacity-60" : ""}`}
                        >
                          <button
                            type="button"
                            onClick={() => setPointage(d)}
                            title={`Pointer le cours du ${libelles.get(d).longue}`}
                            className="flex w-full flex-col items-center px-1.5 py-2 leading-tight hover:text-accent"
                          >
                            <span className="text-[11px] font-medium capitalize">{libelles.get(d).jour}</span>
                            <span className={`tabular-nums ${d === jour ? "text-accent" : "text-ink"}`}>{libelles.get(d).jourMois}</span>
                          </button>
                        </th>
                      ))
                    : [1, 2, 3].map((t) => (
                        <th key={t} className={`${th} border-b border-line px-3 text-center`}>{TRIMESTRES[t].toUpperCase()}</th>
                      ))}
                </tr>
              </thead>
              <tbody>
                {lignes.length === 0 && (
                  <tr>
                    <td colSpan={nbColonnes} className="border-b border-gray-100 px-3 py-6 text-center text-sm text-muted">
                      Aucun élève ne correspond à « {recherche.trim()} ».
                    </td>
                  </tr>
                )}
                {lignes.map(({ eleve: e, num }) => {
                  const c = stats.parEleve.get(e.id);
                  return (
                    <LigneEleve
                      key={e.id}
                      eleve={e}
                      num={num}
                      total={c?.[trimestre ?? 0] ?? 0}
                      t1={c?.[1] ?? 0}
                      t2={c?.[2] ?? 0}
                      t3={c?.[3] ?? 0}
                      colonnes={trimestre ? colonnes : null}
                      libelles={libelles}
                      pointes={stats.pointesEleve.get(e.id) ?? ""}
                      enCours={enCoursCle}
                      colNom={colNom}
                      onBasculer={onBasculer}
                    />
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className={`${colNom} px-3 py-2.5 text-sm`}>Élèves ayant bavardé</td>
                  <td className="bg-ground px-3 py-2.5 text-center text-sm tabular-nums">{totalClasse}</td>
                  {trimestre
                    ? colonnes.map((d) => (
                        <td key={d} className="px-2 py-2.5 text-center text-sm tabular-nums text-muted">
                          {stats.parDate.get(d) || ""}
                        </td>
                      ))
                    : [1, 2, 3].map((t) => (
                        <td key={t} className="px-3 py-2.5 text-center text-sm tabular-nums text-muted">
                          {stats.parTrimestre[t]}
                        </td>
                      ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {trimestre && colonnes.length > 0 && eleves.length > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-muted">
          <Icon name="edit" size={14} />
          Cochez une case pour pointer un élève ce jour-là, ou cliquez sur une date pour pointer tout le cours.
        </p>
      )}

      <Modal
        open={optionsOuvertes}
        onClose={() => setOptionsOuvertes(false)}
        title={`Feuille des bavardages · ${classe?.nom ?? ""} · ${trimestre ? TRIMESTRES[trimestre] : "Année"}`}
        size="sm"
      >
        {optionsOuvertes && (
          <OptionsImpression
            utilisateur={utilisateur}
            annuel={!trimestre}
            onCancel={() => setOptionsOuvertes(false)}
            onPrint={(options) => {
              setOptionsOuvertes(false);
              setImpression(options);
            }}
          />
        )}
      </Modal>

      {impression && (
        <FeuilleBavardages
          options={impression}
          classe={classe}
          trimestre={trimestre}
          eleves={eleves}
          colonnes={colonnes}
          aBavarde={aBavarde}
          totalDe={totalDe}
        />
      )}

      <Modal open={pointage !== null} onClose={() => setPointage(null)} title={`Bavardages · ${classe?.nom ?? ""}`}>
        {pointage !== null && classe && (
          <Pointage
            key={`${classeId}|${pointage}`}
            classe={classe}
            eleves={eleves}
            dateInitiale={pointage}
            joursRecents={joursRecents}
            ordresCours={ordresCours}
            cochesDe={cochesDe}
            onCancel={() => setPointage(null)}
            onSaved={(n, date) => {
              toast(n ? `${n} bavardage(s) enregistré(s) le ${fmtJourMois(date)}` : `Aucun bavardage le ${fmtJourMois(date)}`);
              const t = trimestreDe(date);
              if (t && onglet !== "annee") setOnglet(String(t));
              setPointage(null);
            }}
          />
        )}
      </Modal>
    </>
  );
}
