"use client";

import { useCallback, useEffect, useState } from "react";
import { TbBuildingCottage, TbCopy, TbExternalLink, TbFileImport, TbFilePlus, TbHistory, TbHome2, TbMap2, TbTrash } from "react-icons/tb";
import { useI18n } from "@/context/i18n-context";
import { deleteProject, listBackups, listProjects, readBackup, readProject, type Backup, type ProjectInfo } from "@/lib/floor-plan/io/storage";
import { uid } from "@/lib/floor-plan/model/factory";
import { putLand } from "@/lib/floor-plan/model/ops";
import type { Project } from "@/lib/floor-plan/model/schema";
import { sampleHouse, sampleStudio } from "@/lib/floor-plan/model/samples";
import { useStudio } from "@/lib/floor-plan/store";
import { useTr } from "../i18n";
import { projectUrl } from "../address";
import { openLibrary, blankProject, closeProject, openProject } from "../session";
import { isNarrow } from "../runtime";
import { Modal } from "../ui";

const copyOf = (project: Project, name: string): Project => ({ ...project, id: uid(), name, createdAt: Date.now(), updatedAt: Date.now() });

export function ProjectsDialog({ onClose }: { onClose(): void }) {
  const tr = useTr();
  const { locale } = useI18n();
  const { id: current } = useStudio((s) => s.project);
  const [list, setList] = useState<ProjectInfo[] | null>(null);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const { toast, set, commit } = useStudio.getState();

  const refresh = useCallback(() => {
    void listProjects().catch(() => []).then(setList);
    void listBackups(current).catch(() => []).then(setBackups);
  }, [current]);
  useEffect(refresh, [refresh]);

  const when = (t: number) => new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(t);

  const open = async (id: string) => {
    if (id === current) return onClose();
    const found = await readProject(id).catch(() => null);
    if (!found) return toast("This project could not be read", "error");
    await openProject(found.project);
    if (found.recovered) toast("The last save was damaged. An older backup was opened.", "error");
  };
  const copy = async (id: string) => {
    const found = await readProject(id).catch(() => null);
    if (!found) return toast("This project could not be read", "error");
    await openProject(copyOf(found.project, tr("{name} copy", { name: found.project.name })));
  };
  const remove = async (id: string) => {
    setAsking(null);
    await deleteProject(id).catch(() => toast("This project could not be deleted", "error"));
    // Nothing is open any more, so start fresh without saving the deleted plan again
    if (id === current) closeProject(tr);
    refresh();
  };
  const restore = async (key: string) => {
    const old = await readBackup(key).catch(() => null);
    if (!old) return toast("This backup could not be read", "error");
    commit(() => old);
    set({ dialog: null });
    toast("Backup restored. Undo returns to the newer version.", "success");
  };

  const fromLand = async () => {
    const blank = blankProject(tr);
    const start = putLand(blank, [{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 15_000 }, { x: 0, y: 15_000 }]);
    await openProject({ ...start, settings: { ...start.settings, units: "m", canvas: { ...start.settings.canvas, layout: true } } });
    const s = useStudio.getState();
    s.select([s.project.floors[0].elements[0].id]);
    if (!isNarrow()) openLibrary("land");
  };

  const starts = [
    [TbFilePlus, tr("Blank plan"), tr("One empty floor"), () => openProject(blankProject(tr))],
    [TbMap2, tr("Start from land"), tr("10 × 15 m, ready to divide"), fromLand],
    [TbHome2, tr("Two-storey house"), tr("Sample with furniture and stairs"), () => openProject(sampleHouse(tr))],
    [TbBuildingCottage, tr("Studio apartment"), tr("Small one-floor sample"), () => openProject(sampleStudio(tr))],
    [TbFileImport, tr("Import a file"), tr("JSON project or DXF drawing"), () => set({ dialog: "import" })],
  ] as const;

  return (
    <Modal title={list?.length === 0 ? tr("Start a floor plan") : tr("Projects")} onClose={onClose} wide>
      <div className="fp-starts">
        {starts.map(([Icon, name, detail, run]) => (
          <button key={name} type="button" onClick={() => void run()}><Icon aria-hidden /><b>{name}</b><small>{detail}</small></button>
        ))}
      </div>
      {Boolean(list?.length) && <h3>{tr("Saved in this browser")}</h3>}
      <ul className="fp-projects">
        {list?.map((p) => (
          <li key={p.id} className={p.id === current ? "is-on" : ""}>
            {/* A real link, so Ctrl+click and the middle button open it in a new tab */}
            <a
              href={projectUrl(p.id)} className="fp-item"
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                void open(p.id);
              }}
            >
              <b>{p.name}</b><small>{when(p.updatedAt)}, {tr(p.floors === 1 ? "{n} floor" : "{n} floors", { n: p.floors })}{p.id === current ? `, ${tr("open now")}` : ""}</small>
            </a>
            {asking === p.id ? (
              <>
                <button type="button" className="fp-btn is-danger" autoFocus onClick={() => void remove(p.id)}><span>{tr("Delete for good")}</span></button>
                <button type="button" className="fp-btn" onClick={() => setAsking(null)}><span>{tr("Keep")}</span></button>
              </>
            ) : (
              <>
                <a href={projectUrl(p.id)} target="_blank" className="fp-btn" aria-label={tr("Open {name} in a new tab", { name: p.name })}><TbExternalLink aria-hidden /></a>
                <button type="button" className="fp-btn" onClick={() => void copy(p.id)} aria-label={tr("Duplicate {name}", { name: p.name })}><TbCopy aria-hidden /></button>
                <button type="button" className="fp-btn" onClick={() => setAsking(p.id)} aria-label={tr("Delete {name}", { name: p.name })}><TbTrash aria-hidden /></button>
              </>
            )}
          </li>
        ))}
      </ul>
      {backups.length > 0 && (
        <details className="fp-section">
          <summary><TbHistory aria-hidden /><span>{tr("Earlier versions of the open project")}</span></summary>
          <ul className="fp-projects">
            {backups.map((b) => (
              <li key={b.key}>
                <span className="fp-item">{when(b.savedAt)}</span>
                <button type="button" className="fp-btn" onClick={() => void restore(b.key)}><span>{tr("Restore")}</span></button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="fp-help">{tr("Your work saves by itself and stays on this device. Export a JSON file to back it up or move it to another computer.")}</p>
    </Modal>
  );
}
