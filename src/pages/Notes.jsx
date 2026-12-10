import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useStore } from "../store/StoreContext.jsx";
import { useAuth } from "../store/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { Button, Card, ConfirmDialog, EmptyState, ErrorBox, Field, IconButton, Modal, PageHeader } from "../components/ui.jsx";
import Icon from "../components/Icon.jsx";
import {
  ANNEE_SCOLAIRE, PERIODES, TRIMESTRES, cleNom, fmtNote, fmtPeriode, lireNote, moyenne, moyenneSimple, parNiveau, rangs, trimestreDe,
} from "../utils.js";

const ONGLETS = [
  { id: "1", label: "1er trimestre", court: "T1" },
  { id: "2", label: "2e trimestre", court: "T2" },
  { id: "3", label: "3e trimestre", court: "T3" },
  { id: "annee", label: "Année", court: "Année" },
];

/** Date du jour au format AAAA-MM-JJ (heure locale) */
const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmtDate = (d) => (d ? new Date(d + "T00:00").toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) : "");
const fmtRang = (r) => (r == null ? "—" : r === 1 ? "1er" : `${r}e`);
// Couleur d'une moyenne sur 20
const tonMoyenne = (m) => (m == null ? "text-muted" : m < 10 ? "text-red-600" : m >= 14 ? "text-emerald-700" : "");

/* ---------- Créer / modifier une évaluation ---------- */
function EvaluationForm({ initial, onCancel, onSaved }) {
  const { save } = useStore();
  // Nouvelle évaluation : date du jour si elle tombe dans le trimestre choisi, sinon à remplir
  const [form, setForm] = useState(() => {
    const date = initial?.trimestre === trimestreDe(aujourdhui()) ? aujourdhui() : "";
    return { libelle: "", date, bareme: 20, coefficient: 1, ...initial };
  });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // Date et trimestre restent cohérents : une date choisit son trimestre ; un autre trimestre efface la date
  const setDate = (e) => {
    const date = e.target.value;
    setForm((f) => ({ ...f, date, trimestre: trimestreDe(date) ?? f.trimestre }));
  };
  const setTrimestre = (e) => {
    const trimestre = Number(e.target.value);
    setForm((f) => ({ ...f, trimestre, date: trimestreDe(f.date) === trimestre ? f.date : "" }));
  };
  const [debut, fin] = PERIODES[form.trimestre] ?? [];

  const submit = async (e) => {
    e.preventDefault();
    const res = await save("evaluations", {
      ...form,
      trimestre: Number(form.trimestre),
      bareme: lireNote(form.bareme),
      coefficient: lireNote(form.coefficient),
    });
    if (!res.ok) return setError(res.error);
    onSaved(res);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Libellé" htmlFor="v-lib">
        <input id="v-lib" className="field" value={form.libelle} onChange={set("libelle")} placeholder="Ex. Interrogation 1, Devoir 1…" required />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Trimestre" htmlFor="v-tri">
          <select id="v-tri" className="field" value={form.trimestre} onChange={setTrimestre}>
            {Object.entries(TRIMESTRES).map(([n, l]) => (
              <option key={n} value={n}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="Date" htmlFor="v-date">
          <input id="v-date" type="date" className="field" value={form.date} onChange={setDate} min={debut ?? undefined} max={fin ?? undefined} />
        </Field>
        {PERIODES[form.trimestre] && (
          <p className="col-span-2 -mt-2 text-sm text-muted">
            {TRIMESTRES[form.trimestre]} : {fmtPeriode(form.trimestre).toLowerCase()}
          </p>
        )}
        <Field label="Barème (noté sur)" htmlFor="v-bar">
          <input id="v-bar" className="field" inputMode="decimal" value={form.bareme} onChange={set("bareme")} required />
        </Field>
        <Field label="Coefficient" htmlFor="v-coef">
          <input id="v-coef" className="field" inputMode="decimal" value={form.coefficient} onChange={set("coefficient")} required />
        </Field>
      </div>
      <ErrorBox message={error} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>Annuler</Button>
        <Button type="submit" icon="check">{form.id ? "Enregistrer" : "Créer l'évaluation"}</Button>
      </div>
    </form>
  );
}

/* ---------- Saisie des notes d'une évaluation ---------- */
function SaisieNotes({ evaluation, eleves, notes, focusEleve, onCancel, onSaved }) {
  const { enregistrerNotes } = useStore();
  const [valeurs, setValeurs] = useState(() =>
    Object.fromEntries(eleves.map((e) => [e.id, notes[e.id] != null ? String(notes[e.id]).replace(".", ",") : ""]))
  );
  const [error, setError] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const refs = useRef({});

  useEffect(() => {
    const id = focusEleve ?? eleves[0]?.id;
    const t = setTimeout(() => refs.current[id]?.select(), 120);
    return () => clearTimeout(t);
  }, [focusEleve, eleves]);

  const erreurDe = (texte) => {
    const v = lireNote(texte);
    if (v === null) return null;
    if (Number.isNaN(v)) return "Nombre invalide";
    if (v > evaluation.bareme) return `Max ${fmtNote(evaluation.bareme)}`;
    return null;
  };
  const erreurs = eleves.filter((e) => erreurDe(valeurs[e.id]));
  const saisies = eleves.filter((e) => lireNote(valeurs[e.id]) != null).length;

  const suivant = (i) => (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      const prochain = eleves[i + 1];
      if (prochain) refs.current[prochain.id]?.select();
    }
  };

  const enregistrer = async () => {
    setEnCours(true);
    const r = await enregistrerNotes(
      evaluation.id,
      eleves.map((e) => ({ eleve_id: e.id, valeur: lireNote(valeurs[e.id]) }))
    );
    setEnCours(false);
    if (!r.ok) return setError(r.error);
    onSaved(r.notes.length);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Notes sur <strong className="text-ink">{fmtNote(evaluation.bareme)}</strong> · coefficient {fmtNote(evaluation.coefficient)} · laissez vide
        un élève absent ou non noté. <kbd className="rounded border border-line px-1 text-xs">Entrée</kbd> passe à l'élève suivant.
      </p>
      <ol className="max-h-[55vh] overflow-y-auto rounded-xl border border-line">
        {eleves.map((e, i) => {
          const err = erreurDe(valeurs[e.id]);
          return (
            <li key={e.id} className="flex items-center gap-3 border-b border-gray-100 px-3 py-1.5 last:border-0">
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted">{i + 1}</span>
              <label htmlFor={`n-${e.id}`} className="min-w-0 flex-1 truncate text-[15px]">{e.nom_prenoms}</label>
              {err && <span className="shrink-0 text-xs text-red-600">{err}</span>}
              <input
                id={`n-${e.id}`}
                ref={(el) => (refs.current[e.id] = el)}
                inputMode="decimal"
                autoComplete="off"
                value={valeurs[e.id]}
                onChange={(ev) => setValeurs((v) => ({ ...v, [e.id]: ev.target.value }))}
                onKeyDown={suivant(i)}
                onFocus={(ev) => ev.target.select()}
                className={`h-10 w-20 shrink-0 rounded-lg border bg-surface px-2 text-center text-base tabular-nums outline-none transition focus:ring-4 sm:text-[15px] ${
                  err ? "border-red-400 focus:ring-red-100" : "border-line focus:border-accent focus:ring-accent/15"
                }`}
              />
            </li>
          );
        })}
      </ol>
      <ErrorBox message={error} />
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-sm text-muted">{saisies} / {eleves.length} note(s) saisie(s)</span>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>Annuler</Button>
          <Button icon="check" disabled={erreurs.length > 0 || enCours} onClick={enregistrer}>Enregistrer les notes</Button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Feuille de notes imprimable ---------- */
const CLE_OPTIONS_IMPRESSION = "feuille-notes-options";
const NB_COLONNES_MIN = 10; // colonnes « Interrogations et devoirs » minimum, comme sur la feuille papier
const ELEVES_PAR_PAGE = 48;
// Intitulés abrégés pour les colonnes étroites : « Interrogation 1 » → « Interro 1 », « Devoir 2 » → « Dev. 2 »
const libelleCourt = (l) => l.replace(/interrogation/i, "Interro").replace(/^devoir/i, "Dev.");
// « 6e 1 » → « 6ème 1 » ; « 2nde A » et « Tle D » restent tels quels
const nomClasseLong = (nom = "") => nom.replace(/^(\d)e\b/i, "$1ème");

function lireOptionsImpression(utilisateur) {
  let enregistre = {};
  try {
    enregistre = JSON.parse(localStorage.getItem(CLE_OPTIONS_IMPRESSION)) ?? {};
  } catch { /* options absentes ou illisibles */ }
  return {
    etablissement: "COLLEGE PRIVE OBETON YOPOUGON",
    matiere: "",
    coefficient: "",
    professeur: utilisateur?.nom ?? "",
    avecNotes: true,
    ...enregistre,
    // Ces questions sont reposées à chaque impression
    avecMoyCoef: true,
    avecRang: true,
  };
}

function OptionsImpression({ utilisateur, onCancel, onPrint }) {
  const [form, setForm] = useState(() => lireOptionsImpression(utilisateur));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const coefInvalide = form.coefficient !== "" && Number.isNaN(lireNote(form.coefficient));

  const submit = (e) => {
    e.preventDefault();
    localStorage.setItem(CLE_OPTIONS_IMPRESSION, JSON.stringify(form));
    onPrint(form);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Établissement" htmlFor="p-eta">
        <input id="p-eta" className="field" value={form.etablissement} onChange={set("etablissement")} />
      </Field>
      <div className="grid grid-cols-[1fr_7rem] gap-4">
        <Field label="Matière" htmlFor="p-mat">
          <input id="p-mat" className="field" value={form.matiere} onChange={set("matiere")} placeholder="Ex. Informatique" />
        </Field>
        <Field label="Coef" htmlFor="p-coef">
          <input id="p-coef" className="field" inputMode="decimal" value={form.coefficient} onChange={set("coefficient")} placeholder="Ex. 2" />
        </Field>
      </div>
      <Field label="Professeur" htmlFor="p-prof">
        <input id="p-prof" className="field" value={form.professeur} onChange={set("professeur")} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-semibold">Contenu</legend>
        {[
          [true, "Avec les notes saisies", "Notes, moyennes et rangs du trimestre"],
          [false, "Feuille vierge", "Uniquement la liste des élèves, à remplir à la main"],
        ].map(([valeur, titre, texte]) => (
          <label key={titre} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${form.avecNotes === valeur ? "border-accent bg-accent/5" : "border-line"}`}>
            <input type="radio" name="p-contenu" className="mt-1 accent-accent" checked={form.avecNotes === valeur} onChange={() => setForm((f) => ({ ...f, avecNotes: valeur }))} />
            <span>
              <span className="block text-[15px] font-semibold">{titre}</span>
              <span className="block text-sm text-muted">{texte}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {form.avecNotes &&
        [
          ["avecMoyCoef", "Insérer la MOY x Cl. ?"],
          ["avecRang", "Insérer le rang ?"],
        ].map(([cle, question]) => (
          <fieldset key={cle}>
            <legend className="mb-1.5 text-sm font-semibold">{question}</legend>
            <div className="grid grid-cols-2 gap-2">
              {[[true, "Oui"], [false, "Non"]].map(([valeur, titre]) => (
                <label key={titre} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${form[cle] === valeur ? "border-accent bg-accent/5" : "border-line"}`}>
                  <input type="radio" name={`p-${cle}`} className="accent-accent" checked={form[cle] === valeur} onChange={() => setForm((f) => ({ ...f, [cle]: valeur }))} />
                  <span className="text-[15px] font-semibold">{titre}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      {coefInvalide &&<ErrorBox message="Le coefficient doit être un nombre." />}
      <p className="text-sm text-muted">
        Pour obtenir un PDF, choisissez « Enregistrer au format PDF » comme imprimante.
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onCancel}>Annuler</Button>
        <Button type="submit" icon="printer" disabled={coefInvalide}>Imprimer</Button>
      </div>
    </form>
  );
}

function FeuilleDeNotes({ options, classe, trimestre, eleves, evaluations, noteDe, lignes, rang }) {
  const { avecNotes } = options;
  const avecRang = avecNotes && options.avecRang !== false;
  const avecMoyCoef = avecNotes && options.avecMoyCoef !== false;
  const coef = lireNote(options.coefficient);
  const colonnes = avecNotes ? evaluations : [];
  const nbColonnes = Math.max(colonnes.length, NB_COLONNES_MIN);
  const vides = Array.from({ length: nbColonnes - colonnes.length });
  const moyenneDe = Object.fromEntries(lignes.map((l) => [l.eleve.id, l.moyenne]));
  // 48 élèves par page ; les pages suivantes ne reprennent que le tableau
  const pages = [];
  for (let i = 0; i < eleves.length; i += ELEVES_PAR_PAGE) pages.push(eleves.slice(i, i + ELEVES_PAR_PAGE));
  // Beaucoup d'évaluations : colonnes plus étroites, chiffres plus petits pour que chaque note reste lisible
  const taille = nbColonnes > 14 ? "fn-tres-serre" : nbColonnes > 10 ? "fn-serre" : "";
  // Largeurs (mm) : matricule, nom, puis MOY, MOY x Cl., rang — réduites quand les évaluations sont nombreuses
  const largeurs = nbColonnes > 10 ? [16, 50, 10, 13, 9] : [18.5, 55, 11, 16, 11];

  const tableau = (groupe, debut) => (
    <table className={taille}>
      <colgroup>
        {[7, ...largeurs.slice(0, 2)].map((l, i) => <col key={i} style={{ width: `${l}mm` }} />)}
        {Array.from({ length: nbColonnes }).map((_, i) => <col key={`e${i}`} />)}
        {largeurs.slice(2).map((l, i) => <col key={`f${i}`} style={{ width: `${l}mm` }} />)}
      </colgroup>
      <thead>
        <tr>
          <th rowSpan={2}>N°</th>
          <th rowSpan={2}>MATRICULE</th>
          <th rowSpan={2}>NOM ET PRENOMS</th>
          <th colSpan={nbColonnes}>INTERROGATIONS ET DEVOIRS</th>
          <th rowSpan={2}>MOY</th>
          <th rowSpan={2}>MOY x Cl.</th>
          <th rowSpan={2}>RANG</th>
        </tr>
        <tr>
          {colonnes.map((v) => (
            <th key={v.id} className="fn-eval">{libelleCourt(v.libelle)}<br />/{fmtNote(v.bareme)}</th>
          ))}
          {vides.map((_, i) => <th key={i} className="fn-eval" />)}
        </tr>
      </thead>
      <tbody>
        {groupe.map((e, i) => {
          const m = avecNotes ? moyenneDe[e.id] : null;
          return (
            <tr key={e.id}>
              <td className="fn-num">{debut + i + 1}</td>
              <td className="fn-c">{e.matricule ?? ""}</td>
              <td className="fn-nom">{e.nom_prenoms}</td>
              {colonnes.map((v) => {
                const n = noteDe(v.id, e.id);
                return <td key={v.id} className="fn-note">{n == null ? "" : fmtNote(n)}</td>;
              })}
              {vides.map((_, j) => <td key={j} />)}
              <td className="fn-c fn-moy">{m == null ? "" : fmtNote(m)}</td>
              <td className="fn-c">{m == null || !avecMoyCoef || coef == null || Number.isNaN(coef) ? "" : fmtNote(Math.round(m * coef * 100) / 100)}</td>
              <td className="fn-c">{m == null || !avecRang ? "" : fmtRang(rang[e.id])}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return createPortal(
    <div className="feuille-impression">
      <div className="fn-entete">
        <div className="fn-ecole">
          <div>{options.etablissement}</div>
          <div>Classe : {nomClasseLong(classe?.nom)}</div>
          <div>Effectif : {eleves.length}</div>
        </div>
        <dl className="fn-infos">
          <dt>Année scolaire</dt><dd>{ANNEE_SCOLAIRE}</dd>
          <dt>Trimestre</dt><dd>{TRIMESTRES[trimestre]}</dd>
          <dt>Matière</dt><dd>{options.matiere}</dd>
          <dt>Coef</dt><dd>{options.coefficient}</dd>
          <dt>Prof</dt><dd>{options.professeur}</dd>
        </dl>
      </div>

      <h1 className="fn-titre">FEUILLE DE NOTES</h1>

      {pages.map((groupe, p) => (
        <div key={p} className={p > 0 ? "fn-page-suivante" : undefined}>
          {tableau(groupe, p * ELEVES_PAR_PAGE)}
        </div>
      ))}

      {/* Nom de la classe en bas à droite, répété sur chaque page */}
      <div className="fn-pied">{nomClasseLong(classe?.nom)}</div>
    </div>,
    document.body
  );
}

/* ---------- Version mobile : un cadre par élève, avec Précédent / Suivant ---------- */
function FicheEleve({ ligne, position, nbAffiches, effectif, trimestre, evaluations, noteDe, rang, moyenneClasse, onSaisir, onPrecedent, onSuivant }) {
  const { eleve: e, moyenne: m, parTrimestre, num } = ligne;
  const ligneNote = "flex min-h-12 w-full items-center justify-between gap-3 border-b border-gray-100 px-4 py-2 text-left last:border-0";
  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        {/* En-tête : numéro et nom de l'élève */}
        <div className="flex items-start gap-3 border-b border-line px-4 py-3">
          <span className="mt-0.5 inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-ground px-1.5 text-xs font-semibold tabular-nums text-muted">
            {num}
          </span>
          <h2 className="min-w-0 flex-1 text-base font-semibold leading-snug">{e.nom_prenoms}</h2>
        </div>

        {/* Notes du trimestre (touchez une note pour la saisir) ou moyennes des trimestres */}
        <div>
          {trimestre
            ? evaluations.map((v) => {
                const n = noteDe(v.id, e.id);
                return (
                  <button key={v.id} type="button" onClick={() => onSaisir(v, e.id)} className={`${ligneNote} active:bg-accent/10`} aria-label={`Note de ${e.nom_prenoms} en ${v.libelle}`}>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">{v.libelle}</span>
                      <span className="block text-xs text-muted">
                        /{fmtNote(v.bareme)}
                        {v.coefficient !== 1 && ` · coef ${fmtNote(v.coefficient)}`}
                        {v.date && ` · ${fmtDate(v.date)}`}
                      </span>
                    </span>
                    <span className={`shrink-0 text-lg font-semibold tabular-nums ${n == null ? "text-gray-300" : n / v.bareme < 0.5 ? "text-red-600" : ""}`}>
                      {fmtNote(n)}
                    </span>
                  </button>
                );
              })
            : parTrimestre.map((mt, t) => (
                <div key={t} className={ligneNote}>
                  <span className="text-[15px] font-medium">{TRIMESTRES[t + 1]}</span>
                  <span className={`text-lg font-semibold tabular-nums ${tonMoyenne(mt)}`}>{fmtNote(mt)}</span>
                </div>
              ))}
        </div>

        {/* Moyenne et rang */}
        <div className="grid grid-cols-2 border-t border-line bg-ground/60">
          <div className="border-r border-line px-4 py-3 text-center">
            <div className="text-xs font-semibold text-muted">{trimestre ? "MOYENNE /20" : "MOY. ANNUELLE"}</div>
            <div className={`text-2xl font-bold tabular-nums ${tonMoyenne(m)}`}>{fmtNote(m)}</div>
          </div>
          <div className="px-4 py-3 text-center">
            <div className="text-xs font-semibold text-muted">RANG</div>
            <div className="text-2xl font-bold tabular-nums">
              {fmtRang(rang[e.id])}
              {rang[e.id] != null && <span className="text-sm font-medium text-muted"> / {effectif}</span>}
            </div>
          </div>
        </div>
        <p className="border-t border-line px-4 py-2 text-center text-xs text-muted">
          Moyenne de la classe : <span className={`font-semibold ${tonMoyenne(moyenneClasse)}`}>{fmtNote(moyenneClasse)}</span>
        </p>
      </Card>

      {/* Navigation entre les élèves */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Button variant="secondary" icon="chevron-left" disabled={position === 0} onClick={onPrecedent}>
          Précédent
        </Button>
        <span className="px-1 text-sm tabular-nums text-muted">
          {position + 1} / {nbAffiches}
        </span>
        <Button variant="secondary" disabled={position >= nbAffiches - 1} onClick={onSuivant}>
          Suivant
          <Icon name="chevron-right" size={16} />
        </Button>
      </div>
    </div>
  );
}

/* ---------- Page ---------- */
export default function Notes({ goTo }) {
  const { data, remove } = useStore();
  const toast = useToast();
  const classes = useMemo(() => [...data.classes].sort(parNiveau), [data.classes]);
  const [classeId, setClasseId] = useState(
    () => classes.find((c) => data.eleves.some((e) => e.classe_id === c.id))?.id ?? classes[0]?.id ?? ""
  );
  // Ouvre sur le trimestre en cours (pendant les vacances : le suivant ; après l'année : le 3e)
  const [onglet, setOnglet] = useState(() => {
    const jour = aujourdhui();
    const t = trimestreDe(jour) ?? [1, 2, 3].find((n) => PERIODES[n][0] && jour < PERIODES[n][0]) ?? 3;
    return String(t);
  });
  const [state, setState] = useState({ mode: null, item: null, focus: null });
  const [recherche, setRecherche] = useState("");
  const [position, setPosition] = useState(0); // élève affiché sur mobile (parmi les élèves affichés)
  const { utilisateur } = useAuth();
  // Options de la feuille en cours d'impression (null = rien à imprimer)
  const [impression, setImpression] = useState(null);
  useEffect(() => {
    if (!impression) return;
    const titre = document.title;
    // Nom proposé pour le PDF : feuille_note_1er_trimestre_6e_1
    const morceau = (t = "") => t.trim().replace(/[\s/\\:*?"<>|]+/g, "_");
    document.title = `feuille_note_${morceau(TRIMESTRES[onglet])}_${morceau(classes.find((c) => c.id === classeId)?.nom)}`;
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
  const close = () => setState({ mode: null, item: null, focus: null });

  const classe = classes.find((c) => c.id === classeId);
  const eleves = useMemo(
    () =>
      data.eleves
        .filter((e) => e.classe_id === classeId)
        .sort((a, b) => cleNom(a.nom_prenoms).localeCompare(cleNom(b.nom_prenoms), "fr")),
    [data.eleves, classeId]
  );
  const evaluationsDe = (t) =>
    data.evaluations
      .filter((v) => v.classe_id === classeId && v.trimestre === t)
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.libelle.localeCompare(b.libelle, "fr"));

  // Notes indexées : « evaluation|eleve » → valeur
  const noteDe = useMemo(() => {
    const m = new Map();
    data.notes.forEach((n) => m.set(`${n.evaluation_id}|${n.eleve_id}`, n.valeur));
    return (evaluationId, eleveId) => m.get(`${evaluationId}|${eleveId}`);
  }, [data.notes]);

  const moyenneTrimestre = (eleveId, t) =>
    moyenne(
      evaluationsDe(t)
        .map((evaluation) => ({ valeur: noteDe(evaluation.id, eleveId), evaluation }))
        .filter((x) => x.valeur != null)
    );

  const it = state.item;

  if (classes.length === 0) {
    return (
      <>
        <PageHeader title="Notes" />
        <EmptyState icon="grade" title="Créez d'abord une classe" text="Les notes sont saisies par classe et par trimestre." action={<Button onClick={() => goTo("classes")}>Gérer les classes</Button>} />
      </>
    );
  }

  const trimestre = onglet === "annee" ? null : Number(onglet);
  const evaluations = trimestre ? evaluationsDe(trimestre) : [];

  // Moyennes et rangs de l'onglet courant
  const lignes = eleves.map((e) => {
    if (trimestre) return { eleve: e, moyenne: moyenneTrimestre(e.id, trimestre) };
    const parTrimestre = [1, 2, 3].map((t) => moyenneTrimestre(e.id, t));
    return { eleve: e, parTrimestre, moyenne: moyenneSimple(parTrimestre) };
  });
  const rang = rangs(lignes.map((l) => ({ id: l.eleve.id, valeur: l.moyenne })));
  const moyenneClasse = moyenneSimple(lignes.map((l) => l.moyenne));
  // Recherche : masque des lignes sans changer rangs, numéros ni moyennes de la classe
  const q = cleNom(recherche);
  const lignesAffichees = lignes.map((l, i) => ({ ...l, num: i + 1 })).filter((l) => !q || cleNom(l.eleve.nom_prenoms).includes(q));
  const nbColonnes = 3 + (trimestre ? evaluations.length : 3);
  // Mobile : position ramenée dans la liste (après une recherche ou un changement de classe)
  const positionFiche = Math.max(0, Math.min(position, lignesAffichees.length - 1));
  // La page ne défile pas : les boutons restent sous le doigt d'un élève à l'autre
  const allerA = (p) => setPosition(p);

  const ouvrirSaisie = (evaluation, focus = null) => setState({ mode: "saisie", item: evaluation, focus });
  const notesDe = (evaluation) => Object.fromEntries(eleves.map((e) => [e.id, noteDe(evaluation.id, e.id)]));
  const nbNotes = (evaluation) => data.notes.filter((n) => n.evaluation_id === evaluation?.id).length;

  const th = "sticky top-0 bg-surface px-3 py-2 text-left text-xs font-semibold text-muted";
  const colNom = "sticky left-0 z-10 bg-surface";

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            Notes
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
          trimestre && (
            <>
              <Button variant="secondary" icon="printer" disabled={eleves.length === 0} onClick={() => setState({ mode: "imprimer", item: null })}>
                Imprimer feuille de notes
              </Button>
              <Button icon="plus" disabled={!classe} onClick={() => setState({ mode: "evaluation", item: { classe_id: classeId, trimestre } })}>
                Nouvelle évaluation
              </Button>
            </>
          )
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="sr-only" htmlFor="n-classe">Classe</label>
        <select
          id="n-classe"
          className="field sm:w-auto! sm:min-w-44"
          value={classeId}
          onChange={(e) => {
            setClasseId(e.target.value);
            setPosition(0);
          }}
        >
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
              {onglet === o.id && <motion.span layoutId="onglet-notes" className="absolute inset-0 rounded-lg bg-ink" transition={{ type: "spring", stiffness: 450, damping: 35 }} />}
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
            <label className="sr-only" htmlFor="n-recherche">Rechercher un élève</label>
            <input
              id="n-recherche"
              type="search"
              className="field pl-9! pr-9!"
              placeholder="Rechercher un élève…"
              autoComplete="off"
              value={recherche}
              onChange={(e) => {
                setRecherche(e.target.value);
                setPosition(0);
              }}
              onKeyDown={(e) => e.key === "Escape" && setRecherche("")}
            />
            {recherche && (
              <button
                type="button"
                onClick={() => setRecherche("")}
                aria-label="Effacer la recherche"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
              >
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {eleves.length === 0 ? (
        <EmptyState
          icon="student"
          title={`Aucun élève en ${classe?.nom ?? ""}`}
          text="Importez d'abord la liste des élèves de cette classe."
          action={<Button onClick={() => goTo("eleves")}>Aller aux élèves</Button>}
        />
      ) : trimestre && evaluations.length === 0 ? (
        <EmptyState
          icon="grade"
          title={`Aucune évaluation au ${TRIMESTRES[trimestre]}`}
          text="Créez une évaluation (interrogation, devoir…), puis saisissez les notes de la classe."
          action={<Button icon="plus" onClick={() => setState({ mode: "evaluation", item: { classe_id: classeId, trimestre } })}>Créer une évaluation</Button>}
        />
      ) : (
        <>
        {/* Mobile : un élève à la fois */}
        <div className="sm:hidden">
          {lignesAffichees.length === 0 ? (
            <Card className="px-4 py-6 text-center text-sm text-muted">Aucun élève ne correspond à « {recherche.trim()} ».</Card>
          ) : (
            <FicheEleve
              ligne={lignesAffichees[positionFiche]}
              position={positionFiche}
              nbAffiches={lignesAffichees.length}
              effectif={eleves.length}
              trimestre={trimestre}
              evaluations={evaluations}
              noteDe={noteDe}
              rang={rang}
              moyenneClasse={moyenneClasse}
              onSaisir={ouvrirSaisie}
              onPrecedent={() => allerA(positionFiche - 1)}
              onSuivant={() => allerA(positionFiche + 1)}
            />
          )}
        </div>

        {/* Tablette et ordinateur : le tableau complet */}
        <Card className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-max border-separate border-spacing-0 text-[15px]">
            <thead>
              <tr>
                <th className={`${th} ${colNom} z-20 border-b border-line`}>ÉLÈVE</th>
                {trimestre
                  ? evaluations.map((v) => (
                      <th key={v.id} className={`${th} border-b border-line text-center`}>
                        <button type="button" onClick={() => ouvrirSaisie(v)} className="rounded px-1 font-semibold text-ink hover:text-accent" title="Saisir les notes">
                          {v.libelle}
                        </button>
                        <div className="font-normal normal-case">
                          /{fmtNote(v.bareme)}
                          {v.coefficient !== 1 && ` · coef ${fmtNote(v.coefficient)}`}
                          {v.date && ` · ${fmtDate(v.date)}`}
                        </div>
                        <div className="mt-0.5 flex justify-center">
                          <IconButton label={`Modifier ${v.libelle}`} icon="edit" onClick={() => setState({ mode: "evaluation", item: v })} />
                          <IconButton label={`Supprimer ${v.libelle}`} icon="trash" tone="danger" onClick={() => setState({ mode: "supprimer", item: v })} />
                        </div>
                      </th>
                    ))
                  : [1, 2, 3].map((t) => (
                      <th key={t} className={`${th} border-b border-line text-center`}>{TRIMESTRES[t].toUpperCase()}</th>
                    ))}
                <th className={`${th} border-b border-line bg-ground! text-center text-ink`}>{trimestre ? "MOYENNE /20" : "MOY. ANNUELLE"}</th>
                <th className={`${th} border-b border-line bg-ground! text-center`}>RANG</th>
              </tr>
            </thead>
            <tbody>
              {lignesAffichees.length === 0 && (
                <tr>
                  <td colSpan={nbColonnes} className="border-b border-gray-100 px-3 py-6 text-center text-sm text-muted">
                    Aucun élève ne correspond à « {recherche.trim()} ».
                  </td>
                </tr>
              )}
              {lignesAffichees.map(({ eleve: e, moyenne: m, parTrimestre, num }) => (
                <tr key={e.id} className="group">
                  <td className={`${colNom} border-b border-gray-100 px-3 py-2 group-hover:bg-ground`}>
                    <span className="mr-2 inline-block w-5 text-right text-xs tabular-nums text-muted">{num}</span>
                    {e.nom_prenoms}
                  </td>
                  {trimestre
                    ? evaluations.map((v) => {
                        const n = noteDe(v.id, e.id);
                        return (
                          <td key={v.id} className="border-b border-gray-100 p-0 text-center group-hover:bg-ground/60">
                            <button
                              type="button"
                              onClick={() => ouvrirSaisie(v, e.id)}
                              className={`h-full w-full px-3 py-2 tabular-nums hover:bg-accent/10 ${n == null ? "text-gray-300" : n / v.bareme < 0.5 ? "text-red-600" : ""}`}
                              aria-label={`Note de ${e.nom_prenoms} en ${v.libelle}`}
                            >
                              {fmtNote(n)}
                            </button>
                          </td>
                        );
                      })
                    : parTrimestre.map((mt, t) => (
                        <td key={t} className={`border-b border-gray-100 px-3 py-2 text-center tabular-nums group-hover:bg-ground/60 ${tonMoyenne(mt)}`}>{fmtNote(mt)}</td>
                      ))}
                  <td className={`border-b border-gray-100 bg-ground/60 px-3 py-2 text-center font-semibold tabular-nums ${tonMoyenne(m)}`}>{fmtNote(m)}</td>
                  <td className="border-b border-gray-100 bg-ground/60 px-3 py-2 text-center tabular-nums text-muted">{fmtRang(rang[e.id])}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className={`${colNom} px-3 py-2.5 text-sm`}>Moyenne de la classe</td>
                {trimestre
                  ? evaluations.map((v) => (
                      <td key={v.id} className="px-3 py-2.5 text-center text-sm tabular-nums">
                        {fmtNote(moyenneSimple(eleves.map((e) => noteDe(v.id, e.id))))}
                      </td>
                    ))
                  : [1, 2, 3].map((t) => (
                      <td key={t} className="px-3 py-2.5 text-center text-sm tabular-nums">
                        {fmtNote(moyenneSimple(lignes.map((l) => l.parTrimestre[t - 1])))}
                      </td>
                    ))}
                <td className={`bg-ground px-3 py-2.5 text-center tabular-nums ${tonMoyenne(moyenneClasse)}`}>{fmtNote(moyenneClasse)}</td>
                <td className="bg-ground" />
              </tr>
            </tfoot>
          </table>
        </Card>
        </>
      )}

      {trimestre && evaluations.length > 0 && eleves.length > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-muted">
          <Icon name="edit" size={14} />
          Cliquez sur une note ou sur le nom d'une évaluation pour saisir les notes.
        </p>
      )}

      <Modal open={state.mode === "evaluation"} onClose={close} title={it?.id ? "Modifier l'évaluation" : "Nouvelle évaluation"} size="sm">
        {state.mode === "evaluation" && (
          <EvaluationForm
            key={it?.id ?? "new"}
            initial={it}
            onCancel={close}
            onSaved={(r) => {
              toast(r.isNew ? "Évaluation créée" : "Évaluation modifiée");
              if (r.isNew) {
                setOnglet(String(r.item.trimestre));
                ouvrirSaisie(r.item); // enchaîne directement sur la saisie des notes
              } else close();
            }}
          />
        )}
      </Modal>

      <Modal open={state.mode === "saisie"} onClose={close} title={it ? `${it.libelle} · ${classe?.nom ?? ""}` : "Notes"}>
        {state.mode === "saisie" && it && (
          <SaisieNotes
            key={it.id}
            evaluation={it}
            eleves={eleves}
            notes={notesDe(it)}
            focusEleve={state.focus}
            onCancel={close}
            onSaved={(n) => { toast(`${n} note(s) enregistrée(s)`); close(); }}
          />
        )}
      </Modal>

      <Modal open={state.mode === "imprimer"} onClose={close} title={`Feuille de notes · ${classe?.nom ?? ""} · ${TRIMESTRES[trimestre] ?? ""}`} size="sm">
        {state.mode === "imprimer" && (
          <OptionsImpression
            utilisateur={utilisateur}
            onCancel={close}
            onPrint={(options) => { close(); setImpression(options); }}
          />
        )}
      </Modal>

      {impression && trimestre && (
        <FeuilleDeNotes
          options={impression}
          classe={classe}
          trimestre={trimestre}
          eleves={eleves}
          evaluations={evaluations}
          noteDe={noteDe}
          lignes={lignes}
          rang={rang}
        />
      )}

      <ConfirmDialog
        open={state.mode === "supprimer"}
        title="Supprimer l'évaluation ?"
        message={`« ${it?.libelle} »${nbNotes(it) ? ` et ses ${nbNotes(it)} note(s)` : ""} seront supprimées.`}
        onCancel={close}
        onConfirm={async () => {
          const r = await remove("evaluations", it.id);
          toast(r.ok ? "Évaluation supprimée" : r.error, r.ok ? "success" : "error");
          close();
        }}
      />
    </>
  );
}
