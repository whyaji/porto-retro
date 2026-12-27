"use client";

import { useRef, useState } from "react";
import { TbFileUpload } from "react-icons/tb";
import { dxfToElements, guessRole, readDxf, type DxfFile, type LayerRole } from "@/lib/floor-plan/io/dxf";
import { parseProject, readProject } from "@/lib/floor-plan/io/storage";
import { uid } from "@/lib/floor-plan/model/factory";
import { mapFloor } from "@/lib/floor-plan/model/ops";
import { roomGraph } from "@/lib/floor-plan/model/derive";
import { useStudio } from "@/lib/floor-plan/store";
import { useTr } from "../i18n";
import { fitPlan } from "../runtime";
import { blankProject, openProject } from "../session";
import { LengthField, Modal, Segmented, SelectField } from "../ui";

const UNITS: [string, string][] = [["1", "Millimeters (mm)"], ["10", "Centimeters (cm)"], ["1000", "Meters (m)"], ["25.4", "Inches (in)"], ["304.8", "Feet (ft)"]];
const LIMIT = 40 * 1024 * 1024;

export function ImportDialog({ onClose }: { onClose(): void }) {
  const tr = useTr();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [dxf, setDxf] = useState<{ name: string; file: DxfFile } | null>(null);

  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setDxf(null);
    if (file.size > LIMIT) return setError(tr("This file is larger than 40 MB."));
    setBusy(true);
    try {
      const text = await file.text();
      if (/\.dxf$/i.test(file.name)) {
        const parsed = await readDxf(text);
        if (parsed.shapes.length) setDxf({ name: file.name.replace(/\.dxf$/i, ""), file: parsed });
        else setError(tr("This DXF has no lines, arcs, or text that can be imported."));
      } else {
        const project = parseProject(JSON.parse(text));
        const taken = await readProject(project.id).catch(() => null);
        await openProject(taken ? { ...project, id: uid(), name: tr("{name} (imported)", { name: project.name }) } : project);
        useStudio.getState().toast("Project imported", "success");
      }
    } catch {
      setError(/\.dxf$/i.test(file.name)
        ? tr("This DXF could not be read. Save it as an ASCII DXF and try again.")
        : tr("This is not a project file from this app. Use a JSON export or a DXF drawing."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <Modal title={tr("Import")} onClose={onClose}>
      <button
        type="button" className={`fp-drop${over ? " is-over" : ""}`} disabled={busy} onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]); }}
      >
        <TbFileUpload aria-hidden />
        <b>{busy ? tr("Reading the file…") : tr("Choose a file or drop it here")}</b>
        <small>{tr("JSON project from this app, or a DXF drawing")}</small>
      </button>
      <input ref={input} type="file" accept=".json,.dxf,application/json" hidden onChange={(e) => void read(e.target.files?.[0])} />
      {error && <p className="fp-warn" role="alert">{error}</p>}
      {dxf && <DxfOptions key={dxf.name} name={dxf.name} file={dxf.file} onDone={onClose} />}
    </Modal>
  );
}

function DxfOptions({ name, file, onDone }: { name: string; file: DxfFile; onDone(): void }) {
  const tr = useTr();
  const settings = useStudio((s) => s.project.settings);
  const [unit, setUnit] = useState(String(file.unit));
  const [target, setTarget] = useState<"new" | "floor">("new");
  const [thickness, setThickness] = useState(settings.defaults.exteriorThickness);
  const [roles, setRoles] = useState<Record<string, LayerRole>>(() => {
    const names = file.layers.map((l) => l.name);
    return Object.fromEntries(names.map((n) => [n, guessRole(n, names)]));
  });

  const run = async () => {
    const s = useStudio.getState();
    const els = dxfToElements({ ...file, unit: Number(unit) }, roles, thickness, settings.ceilingHeight);
    if (!els.length) return s.toast("The chosen layers hold nothing to import", "error");
    if (target === "new") {
      const blank = blankProject(tr);
      await openProject(mapFloor({ ...blank, name }, blank.floors[0].id, (f) => ({ ...f, elements: els })));
    } else {
      s.edit((f) => ({ ...f, elements: [...f.elements, ...els] }));
      requestAnimationFrame(fitPlan);
    }
    const now = useStudio.getState();
    const floor = now.project.floors.find((f) => f.id === now.floorId)!;
    now.toast(tr("Imported {n} objects, {r} rooms found", { n: els.length, r: roomGraph(floor).faces.length }), "success");
    onDone();
  };

  return (
    <div className="fp-form">
      <SelectField label={tr("Drawing units")} value={unit} onChange={setUnit} options={UNITS.some(([v]) => v === unit) ? UNITS.map(([v, n]) => [v, tr(n)]) : [[unit, unit], ...UNITS.map(([v, n]): [string, string] => [v, tr(n)])]} />
      {!file.unitKnown && <p className="fp-help">{tr("The file does not name its units. This is a guess from the size of the drawing.")}</p>}
      <LengthField label={tr("Wall thickness")} value={thickness} min={20} max={2000} onCommit={setThickness} />
      <Segmented label={tr("Import into")} value={target} onChange={setTarget} options={[["new", tr("New project")], ["floor", tr("Open floor")]]} />
      <h3>{tr("Layers in the drawing")}</h3>
      <div className="fp-scroll">
        {file.layers.map((l) => (
          <SelectField
            key={l.name} label={`${l.name} (${l.count})`} value={roles[l.name]} onChange={(v) => setRoles({ ...roles, [l.name]: v as LayerRole })}
            options={[["centre", tr("Wall centre lines")], ["pairs", tr("Walls drawn as two lines")], ["lines", tr("Plain lines and text")], ["skip", tr("Do not import")]]}
          />
        ))}
      </div>
      <p className="fp-help">{tr("Walls become editable walls. A CAD drawing does not say which lines are doors, so gaps between wall lines are closed and you place the doors and windows again.")}</p>
      <button type="button" className="fp-btn is-primary is-wide" onClick={() => void run()}><span>{tr("Import the drawing")}</span></button>
    </div>
  );
}
