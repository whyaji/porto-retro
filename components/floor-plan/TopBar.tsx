"use client";

import Link from "next/link";
import {
  TbArrowBackUp, TbArrowForwardUp, TbArrowLeft, TbDots, TbFileExport, TbFileImport, TbFolder, TbKeyboard, TbLanguage, TbLayoutSidebar, TbLayoutSidebarRight,
  TbMoon, TbSettings, TbSun,
} from "react-icons/tb";
import { useI18n } from "@/context/i18n-context";
import { useStudio, type SaveState } from "@/lib/floor-plan/store";
import { useTr } from "./i18n";
import { isNarrow, setTheme, useUi } from "./runtime";
import { saveNow } from "./session";
import { IconButton, Popover, Segmented } from "./ui";

const SAVE: Record<SaveState, string> = { saved: "Saved", saving: "Saving…", dirty: "Not saved yet", error: "Could not save" };

export function TopBar() {
  const tr = useTr();
  const { locale, toggleLocale } = useI18n();
  const name = useStudio((s) => s.project.name);
  const canUndo = useStudio((s) => s.past.length > 0);
  const canRedo = useStudio((s) => s.future.length > 0);
  const view = useStudio((s) => s.view);
  const save = useStudio((s) => s.save);
  const { theme, library, panel, set: setUi } = useUi();
  const { undo, redo, set, commit } = useStudio.getState();

  const dark = theme === "dark";
  const more: [typeof TbFolder, string, () => void][] = [
    [TbFolder, tr("Projects"), () => set({ dialog: "projects" })],
    [TbFileImport, tr("Import"), () => set({ dialog: "import" })],
    [TbSettings, tr("Settings"), () => set({ dialog: "settings" })],
    [TbKeyboard, tr("Keyboard shortcuts"), () => set({ dialog: "shortcuts" })],
    [dark ? TbSun : TbMoon, dark ? tr("Light theme") : tr("Dark theme"), () => setTheme(dark ? "light" : "dark")],
    [TbLanguage, locale === "en" ? "Bahasa Indonesia" : "English", toggleLocale],
  ];

  return (
    <header className="fp-top">
      <div className="fp-top-left">
        <Link href="/" className="fp-btn" aria-label={tr("Back to the website")} data-tip={tr("Back to the website")}><TbArrowLeft aria-hidden /></Link>
        <input
          key={name} className="fp-name" aria-label={tr("Project name")} defaultValue={name} spellCheck={false} style={{ width: `${Math.min(26, Math.max(8, name.length + 2))}ch` }}
          onBlur={(e) => {
            const next = e.target.value.trim();
            if (next && next !== name) commit((p) => ({ ...p, name: next }));
            else e.target.value = name;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
        />
        <button type="button" className={`fp-save is-${save}`} aria-label={tr(SAVE[save])} onClick={() => void saveNow()} data-tip={tr("Save now")} data-keys="Ctrl+S"><i aria-hidden /><span role="status">{tr(SAVE[save])}</span></button>
      </div>
      <div className="fp-top-mid">
        <IconButton icon={TbArrowBackUp} label={tr("Undo")} keys="Ctrl+Z" onClick={undo} disabled={!canUndo} />
        <IconButton icon={TbArrowForwardUp} label={tr("Redo")} keys="Ctrl+Shift+Z" onClick={redo} disabled={!canRedo} />
        <Segmented label={tr("View")} value={view} onChange={(v) => set({ view: v })} options={[["2d", tr("Plan")], ["split", tr("Split")], ["3d", "3D"]]} />
      </div>
      <div className="fp-top-right">
        <div className="fp-wide-only">{more.map(([icon, label, run]) => <IconButton key={label} icon={icon} label={label} onClick={run} />)}</div>
        <div className="fp-library-toggle"><IconButton icon={TbLayoutSidebar} label={tr("Library")} active={library !== null} onClick={() => setUi({ library: library ? null : "walls", ...(isNarrow() ? { panel: null } : {}) })} /></div>
        <IconButton icon={TbLayoutSidebarRight} label={tr("Properties and layers")} active={panel !== null} onClick={() => setUi({ panel: panel ? null : "properties", ...(isNarrow() ? { library: null } : {}) })} />
        <div className="fp-narrow-only">
          <Popover label={tr("More")} trigger={<TbDots aria-hidden />} width={230}>
            {(close) => more.map(([Icon, label, run]) => (
              <button key={label} type="button" className="fp-item" onClick={() => { close(); run(); }}><Icon aria-hidden />{label}</button>
            ))}
          </Popover>
        </div>
        <button type="button" className="fp-btn is-primary" aria-label={tr("Export")} onClick={() => set({ dialog: "export" })}><TbFileExport aria-hidden /><span>{tr("Export")}</span></button>
      </div>
    </header>
  );
}
