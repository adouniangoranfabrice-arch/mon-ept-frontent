import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Thème clair / sombre.
 * Préférence : "clair", "sombre" ou "systeme" (suit le réglage du téléphone / de l'ordinateur).
 * Le thème est appliqué par la classe .dark sur <html> ; index.html l'applique aussi avant
 * le premier affichage pour éviter un flash blanc (même clé de stockage : garder les deux identiques).
 */
export const CLE_THEME = "edt-theme";
export const PREFERENCES = ["clair", "sombre", "systeme"];
const COULEUR_BARRE = { clair: "#16181d", sombre: "#0a0b0e" }; // <meta name="theme-color">

const requete = window.matchMedia("(prefers-color-scheme: dark)");
const ecouteurs = new Set();

const lirePreference = () => {
  const p = localStorage.getItem(CLE_THEME);
  return PREFERENCES.includes(p) ? p : "systeme";
};
const resoudre = (p) => (p === "systeme" ? (requete.matches ? "sombre" : "clair") : p);

function appliquer() {
  const theme = resoudre(lirePreference());
  document.documentElement.classList.toggle("dark", theme === "sombre");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COULEUR_BARRE[theme]);
}

const prevenir = () => {
  appliquer();
  ecouteurs.forEach((f) => f());
};
// Réglage du système modifié, ou thème changé dans un autre onglet
requete.addEventListener("change", prevenir);
window.addEventListener("storage", (e) => e.key === CLE_THEME && prevenir());
appliquer();

const abonner = (f) => {
  ecouteurs.add(f);
  return () => ecouteurs.delete(f);
};

/** { preference, theme ("clair" | "sombre"), choisir(preference), basculer() } */
export function useTheme() {
  const preference = useSyncExternalStore(abonner, lirePreference);
  const theme = useSyncExternalStore(abonner, () => resoudre(lirePreference()));
  useEffect(appliquer, [preference]);

  const choisir = useCallback((p) => {
    localStorage.setItem(CLE_THEME, p);
    prevenir();
  }, []);
  // Bouton unique : passe directement au thème opposé à celui affiché
  const basculer = useCallback(() => choisir(resoudre(lirePreference()) === "sombre" ? "clair" : "sombre"), [choisir]);

  return { preference, theme, choisir, basculer };
}
