"use client";

import { useMemo, useState } from "react";
import { TbAlertTriangle, TbDownload } from "react-icons/tb";
import { useI18n } from "@/context/i18n-context";
import { planOptions, type PlanOptions } from "@/lib/floor-plan/drawing/plan";
import { floorToDxf } from "@/lib/floor-plan/io/dxf";
import { download, fileName, sheetsToPdf, sheetToImage, sheetToSvg } from "@/lib/floor-plan/io/render";
import { composeSheet, SCALES, type PaperId, type SheetOptions } from "@/lib/floor-plan/io/sheet";
import { useStudio } from "@/lib/floor-plan/store";
import { useExportCompass } from "../Compass";
import { useTr } from "../i18n";
import { Modal, NumberField, Section, Segmented, SelectField, Toggle } from "../ui";
import { InfoFields } from "./Settings";

type Format = "pdf" | "png" | "jpeg" | "svg" | "dxf" | "json" | "glb" | "gltf";
const FORMATS: [Format, string, string][] = [
  ["pdf", "PDF", "Print-ready sheets, one page per floor"], ["png", "PNG", "Image without loss"], ["jpeg", "JPEG", "Small image file"], ["svg", "SVG", "Vector drawing for design apps"],
  ["dxf", "DXF", "For AutoCAD and other CAD programs"], ["json", "JSON", "The whole project, to open here again"], ["glb", "GLB", "3D model in one file"], ["gltf", "GLTF", "3D model as text"],
];
const PLAN: [keyof PlanOptions, string][] = [
  ["dimensions", "Dimensions"], ["roomLabels", "Room names and areas"], ["layout", "Layout mode"], ["land", "Land and outdoor areas"], ["furniture", "Furniture"], ["annotations", "Notes and lines"], ["roomColors", "Room colors"], ["hatches", "Floor patterns"], ["objectLabels", "Object names"], ["wallLabels", "Wall lengths"],
];

export function ExportDialog({ onClose }: { onClose(): void }) {
  const tr = useTr();
  const { locale } = useI18n();
  const project = useStudio((s) => s.project);
  // Drawings use a copy with its own compass and rotation. The other formats export the project as it is
  const { project: drawing, fields: compassFields } = useExportCompass(project);
  const current = useStudio((s) => s.floorId);
  const toast = useStudio((s) => s.toast);
  const [format, setFormat] = useState<Format>("pdf");
  const [floors, setFloors] = useState<string[]>([current]);
  const [paper, setPaper] = useState<PaperId>("A3");
  const [size, setSize] = useState({ w: 297, h: 420 });
  const [landscape, setLandscape] = useState(true);
  const [scale, setScale] = useState<string>("fit");
  const [frame, setFrame] = useState({ titleBlock: true, schedule: true, mono: false });
  const [plan, setPlan] = useState(() => ({ ...planOptions(project, tr), landEverywhere: false }));
  const [dpi, setDpi] = useState("150");
  const [busy, setBusy] = useState(false);

  const sheets = format === "pdf" || format === "png" || format === "jpeg" || format === "svg";
  const flat = sheets || format === "dxf";
  const chosen = (flat ? drawing : project).floors.filter((f) => floors.includes(f.id));
  const options: SheetOptions = useMemo(() => ({
    paper, customW: size.w, customH: size.h, landscape, scale: scale === "fit" ? null : Number(scale), ...frame, plan: { ...plan, tr }, locale,
  }), [paper, size, landscape, scale, frame, plan, tr, locale]);
  const first = chosen[0];
  const preview = useMemo(() => (first && sheets ? composeSheet(drawing, first, options) : null), [drawing, first, options, sheets]);
  const tooBig = useMemo(
    () => scale !== "fit" && sheets && drawing.floors.some((f) => floors.includes(f.id) && composeSheet(drawing, f, { ...options, scale: null }).scale > Number(scale)),
    [drawing, floors, options, scale, sheets],
  );

  const run = async () => {
    setBusy(true);
    try {
      const make = () => chosen.map((f) => composeSheet(drawing, f, options));
      const name = (part: string, ext: string) => `${fileName(project.name, part)}.${ext}`;
      // Browsers drop downloads that start at the same moment
      const each = async (files: [Blob | string, string, string][]) => {
        for (const [data, file, type] of files) {
          download(data, file, type);
          await new Promise((r) => setTimeout(r, 250));
        }
      };
      if (format === "pdf") download(await sheetsToPdf(make(), project.name), name("", "pdf"));
      else if (format === "png" || format === "jpeg") {
        const type = `image/${format}` as const;
        const files: [Blob, string, string][] = [];
        for (const s of make()) files.push([await sheetToImage(s, Number(dpi), type), name(s.name, format === "jpeg" ? "jpg" : "png"), type]);
        await each(files);
      } else if (format === "svg") await each(make().map((s) => [sheetToSvg(s), name(s.name, "svg"), "image/svg+xml"]));
      else if (format === "dxf") await each(chosen.map((f) => [floorToDxf(drawing, f, options.plan), name(f.name, "dxf"), "application/dxf"]));
      else if (format === "json") download(JSON.stringify(project), name("", "json"), "application/json");
      else {
        const { exportModel } = await import("@/lib/floor-plan/three/export");
        download(await exportModel(project, chosen, format === "glb"), name("", format));
      }
      toast("Export finished", "success");
      onClose();
    } catch {
      toast("The export failed. Try a smaller page or a lower resolution.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={tr("Export")} onClose={onClose} wide
      footer={(
        <>
          {tooBig && <p className="fp-warn"><TbAlertTriangle aria-hidden />{tr("At this scale the plan is larger than the page and will be cut off.")}</p>}
          <button type="button" className="fp-btn is-primary" onClick={() => void run()} disabled={busy || (format !== "json" && !chosen.length)}>
            <TbDownload aria-hidden /><span>{busy ? tr("Working…") : tr("Download {format}", { format: format.toUpperCase() })}</span>
          </button>
        </>
      )}
    >
      <div className="fp-export">
        <div className="fp-formats" role="group" aria-label={tr("Format")}>
          {FORMATS.map(([id, name, detail]) => (
            <button key={id} type="button" aria-pressed={format === id} onClick={() => setFormat(id)}><b>{name}</b><small>{tr(detail)}</small></button>
          ))}
        </div>
        <div className="fp-form">
          {format !== "json" && project.floors.length > 1 && (
            <>
              <h3>{tr("Floors")}</h3>
              {[...project.floors].reverse().map((f) => (
                <Toggle key={f.id} label={f.name} value={floors.includes(f.id)} onChange={(on) => setFloors(on ? [...floors, f.id] : floors.filter((x) => x !== f.id))} />
              ))}
            </>
          )}
          {format === "json" && <p className="fp-help">{tr("Holds every floor, setting, and layer. Everything stays editable when you import it.")}</p>}
          {(format === "glb" || format === "gltf") && <p className="fp-help">{tr("Units are metres. Walls are full height, and the model uses your layers, finishes, and furniture settings.")}</p>}
          {format === "dxf" && <p className="fp-help">{tr("Drawn at 1:1 in millimetres on standard A-WALL, A-DOOR, and similar layers. Wall centre lines are included, so the file can be imported here again.")}</p>}
          {sheets && (
            <>
              <h3>{tr("Page")}</h3>
              <SelectField label={tr("Paper")} value={paper} onChange={(v) => setPaper(v as PaperId)} options={[["A4", "A4"], ["A3", "A3"], ["A2", "A2"], ["custom", tr("Custom")]]} />
              {paper === "custom" && (
                <>
                  <NumberField label={tr("Short side")} value={size.w} min={80} max={1500} digits={0} suffix="mm" onCommit={(w) => setSize({ ...size, w })} />
                  <NumberField label={tr("Long side")} value={size.h} min={80} max={2000} digits={0} suffix="mm" onCommit={(h) => setSize({ ...size, h })} />
                </>
              )}
              <Segmented label={tr("Orientation")} value={landscape ? "l" : "p"} onChange={(v) => setLandscape(v === "l")} options={[["l", tr("Landscape")], ["p", tr("Portrait")]]} />
              <SelectField label={tr("Scale")} value={scale} onChange={setScale} options={[["fit", tr("Fit to the page")], ...SCALES.map((s): [string, string] => [String(s), `1:${s}`])]} />
              {(format === "png" || format === "jpeg") && (
                <SelectField label={tr("Resolution")} value={dpi} onChange={setDpi} options={[["96", tr("Screen, 96 dpi")], ["150", tr("Standard, 150 dpi")], ["300", tr("Print, 300 dpi")]]} />
              )}
              <Toggle label={tr("Title block")} value={frame.titleBlock} onChange={(titleBlock) => setFrame({ ...frame, titleBlock })} />
              <Toggle label={tr("Room schedule")} value={frame.schedule} onChange={(schedule) => setFrame({ ...frame, schedule })} />
              <Toggle label={tr("Black and white")} value={frame.mono} onChange={(mono) => setFrame({ ...frame, mono })} />
              {frame.titleBlock && <Section title={tr("Project information")} open={false}><InfoFields /></Section>}
            </>
          )}
          {flat && (
            <Section title={tr("Compass and rotation")}>
              <p className="fp-help">{tr("Only for this export. Your plan stays as it is.")}</p>
              {compassFields}
            </Section>
          )}
          {flat && (
            <Section title={tr("Drawing content")} open={sheets}>
              {PLAN.filter(([key]) => sheets || (key !== "roomColors" && key !== "hatches")).map(([key, name]) => (
                <Toggle key={key} label={tr(name)} value={Boolean(plan[key])} onChange={(on) => setPlan({ ...plan, [key]: on })} />
              ))}
            </Section>
          )}
        </div>
        {preview && (
          <figure className="fp-preview">
            <div style={{ aspectRatio: `${preview.w} / ${preview.h}` }} dangerouslySetInnerHTML={{ __html: sheetToSvg(preview) }} />
            <figcaption>{preview.name}, {preview.w} × {preview.h} mm, 1:{preview.scale}</figcaption>
          </figure>
        )}
      </div>
    </Modal>
  );
}
