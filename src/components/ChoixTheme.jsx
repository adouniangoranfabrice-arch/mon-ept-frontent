import { useTheme } from "../store/theme.js";
import Icon from "./Icon.jsx";

const OPTIONS = [
  { id: "clair", label: "Clair", icon: "sun" },
  { id: "sombre", label: "Sombre", icon: "moon" },
  { id: "systeme", label: "Système", icon: "monitor" },
];

/** Choix du thème en trois boutons. variant "sombre" : sur le menu latéral ; "clair" : dans une fenêtre. */
export function ChoixTheme({ variant = "clair", className = "" }) {
  const { preference, choisir } = useTheme();
  const sombre = variant === "sombre";
  return (
    <div
      role="radiogroup"
      aria-label="Thème"
      className={`grid grid-cols-3 gap-1 rounded-xl p-1 ${sombre ? "bg-white/5" : "bg-ground ring-1 ring-line"} ${className}`}
    >
      {OPTIONS.map((o) => {
        const actif = preference === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={actif}
            onClick={() => choisir(o.id)}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              sombre
                ? actif ? "bg-white/15 text-white" : "text-white/55 hover:text-white"
                : actif ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            <Icon name={o.icon} size={14} />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Un seul bouton : passe du clair au sombre et inversement. */
export function BoutonTheme({ className = "" }) {
  const { theme, basculer } = useTheme();
  const versSombre = theme === "clair";
  const label = versSombre ? "Passer au thème sombre" : "Passer au thème clair";
  return (
    <button
      type="button"
      onClick={basculer}
      aria-label={label}
      title={label}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-lg transition ${className}`}
    >
      <Icon name={versSombre ? "moon" : "sun"} size={18} />
    </button>
  );
}
