import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SIZES, type Prefs, type Script, type Theme } from "../lib/prefs";
import { Icon, IconButton } from "./ui";

interface Props {
  prefs: Prefs;
  update: (p: Partial<Prefs>) => void;
}

const THEMES: Theme[] = ["white", "light", "dark", "black"];
const SCRIPTS: Script[] = ["both", "hi", "roman"];
const SCRIPT_LABEL: Record<Script, string> = { both: "अ+A", hi: "अ", roman: "A" };
const THEME_LABEL: Record<Theme, string> = { white: "White", light: "Light", dark: "Dark", black: "Black" };

const next = <T,>(list: T[], v: T): T => list[(list.indexOf(v) + 1) % list.length] as T;

/** Bottom-left corner. Text size and weight, adjustable at any moment without leaving the lyrics. */
export function TextControls({ prefs, update }: Props) {
  return (
    <div className="flex flex-[3] gap-1.5 sm:order-1 sm:flex-none sm:gap-2">
      <IconButton className="flex-1 sm:flex-none" label="Smaller text" onClick={() => update({ size: Math.max(0, prefs.size - 1) })}>
        <span className="text-sm">A</span>
        <span className="text-xs">-</span>
      </IconButton>
      <IconButton className="flex-1 sm:flex-none" label="Larger text" onClick={() => update({ size: Math.min(SIZES.length - 1, prefs.size + 1) })}>
        <span className="text-xl">A</span>
        <span className="text-xs">+</span>
      </IconButton>
      <IconButton className="flex-1 sm:flex-none" label={prefs.bold ? "Turn bold off" : "Turn bold on"} active={prefs.bold} onClick={() => update({ bold: !prefs.bold })}>
        <span className="text-lg font-extrabold">B</span>
      </IconButton>
    </div>
  );
}

/** Bottom-right corner. Theme, script and the audio switch, the same for the host, helpers and guests. */
export function ViewControls({ prefs, update, onAudio, audioMissing, script = true }: Props & { onAudio?: () => void; audioMissing?: () => void; script?: boolean }) {
  // NOTE: One button cycles four themes, so its name and position are shown briefly after each tap.
  const [named, setNamed] = useState(0);
  useEffect(() => {
    if (!named) return;
    const timer = setTimeout(() => setNamed(0), 1600);
    return () => clearTimeout(timer);
  }, [named]);

  return (
    <div className="flex flex-1 gap-1.5 sm:flex-none sm:gap-2">
      <IconButton className="flex-1 sm:flex-none" label={`Theme: ${THEME_LABEL[prefs.theme]}. Tap to change`} onClick={() => {
        update({ theme: next(THEMES, prefs.theme) });
        setNamed((n) => n + 1);
      }}>
        <Icon name={prefs.theme === "white" ? "sunSolid" : prefs.theme === "light" ? "sun" : prefs.theme === "dark" ? "moon" : "contrast"} />
      </IconButton>
      {named > 0 && createPortal(
        <div role="status" className="pointer-events-none fixed inset-x-0 top-1/3 z-50 flex justify-center">
          <span className="rounded-2xl border border-line bg-surface px-4 py-2 text-base font-semibold text-fg shadow-lg">
            {THEME_LABEL[prefs.theme]} theme, {THEMES.indexOf(prefs.theme) + 1} of {THEMES.length}
          </span>
        </div>,
        document.body,
      )}
      {script && (
        <IconButton className="flex-1 sm:flex-none" label="Change script" onClick={() => update({ script: next(SCRIPTS, prefs.script) })}>
          <span className="text-base">{SCRIPT_LABEL[prefs.script]}</span>
        </IconButton>
      )}
      {!onAudio && audioMissing && (
        // NOTE: A deployment with no audio shows the same button faded, and tapping it opens the sheet to add a file from this device.
        <IconButton className="flex-1 opacity-40 sm:flex-none" label="No audio yet. Tap to add a file from this device" onClick={audioMissing}>
          <Icon name="volumeOff" />
        </IconButton>
      )}
      {onAudio && (
        <IconButton className="flex-1 sm:flex-none" label={prefs.audio ? "Audio on this device is on. Tap to mute" : "Audio on this device is off. Tap to play"} active={prefs.audio} onClick={onAudio}>
          <Icon name={prefs.audio ? "volume" : "volumeOff"} />
        </IconButton>
      )}
    </div>
  );
}
