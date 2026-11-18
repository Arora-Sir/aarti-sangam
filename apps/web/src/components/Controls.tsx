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
export function ViewControls({ prefs, update, onAudio, audioMissing, onHold, held, script = true }: Props & { onAudio?: () => void; audioMissing?: () => void; onHold?: () => void; held?: boolean; script?: boolean }) {
  return (
    <div className="flex flex-1 gap-1.5 sm:flex-none sm:gap-2">
      <IconButton className="flex-1 sm:flex-none" label={`Theme: ${THEME_LABEL[prefs.theme]}. Tap to change`} onClick={() => update({ theme: next(THEMES, prefs.theme) })}>
        <Icon name={prefs.theme === "white" ? "sunSolid" : prefs.theme === "light" ? "sun" : prefs.theme === "dark" ? "moon" : "contrast"} />
      </IconButton>
      {script && (
        <IconButton className="flex-1 sm:flex-none" label="Change script" onClick={() => update({ script: next(SCRIPTS, prefs.script) })}>
          <span className="text-base">{SCRIPT_LABEL[prefs.script]}</span>
        </IconButton>
      )}
      {onHold && (
        // NOTE: Shown to a guest only while the host allows it. It pauses or resumes the audio on this phone and never touches the room.
        <IconButton className="flex-1 sm:flex-none" label={held ? "Resume audio on this device" : "Pause audio on this device"} active={held} onClick={onHold}>
          <Icon name={held ? "play" : "pause"} />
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
