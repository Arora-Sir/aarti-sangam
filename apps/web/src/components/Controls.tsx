import { SIZES, type Prefs, type Script, type Theme } from "../lib/prefs";
import { Icon, IconButton } from "./ui";

interface Props {
  prefs: Prefs;
  update: (p: Partial<Prefs>) => void;
}

const THEMES: Theme[] = ["light", "dark", "black"];
const SCRIPTS: Script[] = ["both", "hi", "roman"];
const SCRIPT_LABEL: Record<Script, string> = { both: "अ+A", hi: "अ", roman: "A" };
const THEME_LABEL: Record<Theme, string> = { light: "Light", dark: "Dark", black: "Black" };

const next = <T,>(list: T[], v: T): T => list[(list.indexOf(v) + 1) % list.length] as T;

/** Bottom-left corner. Text size and weight, adjustable at any moment without leaving the lyrics. */
export function TextControls({ prefs, update }: Props) {
  return (
    <div className="flex gap-2">
      <IconButton label="Smaller text" onClick={() => update({ size: Math.max(0, prefs.size - 1) })}>
        <span className="text-sm">A</span>
        <span className="text-xs">-</span>
      </IconButton>
      <IconButton label="Larger text" onClick={() => update({ size: Math.min(SIZES.length - 1, prefs.size + 1) })}>
        <span className="text-xl">A</span>
        <span className="text-xs">+</span>
      </IconButton>
      <IconButton label={prefs.bold ? "Turn bold off" : "Turn bold on"} active={prefs.bold} onClick={() => update({ bold: !prefs.bold })}>
        <span className="text-lg font-extrabold">B</span>
      </IconButton>
    </div>
  );
}

/** Bottom-right corner. Theme and script switches. */
export function ViewControls({ prefs, update }: Props) {
  return (
    <div className="flex gap-2">
      <IconButton label={`Theme: ${THEME_LABEL[prefs.theme]}. Tap to change`} onClick={() => update({ theme: next(THEMES, prefs.theme) })}>
        <Icon name={prefs.theme === "light" ? "sun" : prefs.theme === "dark" ? "moon" : "contrast"} />
      </IconButton>
      <IconButton label="Change script" onClick={() => update({ script: next(SCRIPTS, prefs.script) })}>
        <span className="text-base">{SCRIPT_LABEL[prefs.script]}</span>
      </IconButton>
    </div>
  );
}
