"use client";

import { useMemo, useState } from "react";
import { TbAlertTriangle, TbChevronDown, TbChevronRight, TbChevronUp, TbCircleCheck, TbCircleX, TbEye, TbEyeOff, TbInfoCircle, TbLock, TbLockOpen, TbPlus, TbTrash, TbX } from "react-icons/tb";
import { catalogItem } from "@/lib/floor-plan/catalog/furniture";
import { openingType } from "@/lib/floor-plan/catalog/openings";
import { zoneType } from "@/lib/floor-plan/catalog/zones";
import { checkFloor, checkSite } from "@/lib/floor-plan/model/checks";
import { uid } from "@/lib/floor-plan/model/factory";
import { moveInList, patchElements } from "@/lib/floor-plan/model/ops";
import type { El, Layer } from "@/lib/floor-plan/model/schema";
import { useFloor, useStudio } from "@/lib/floor-plan/store";
import { Areas } from "./Areas";
import { useTr, type Tr } from "./i18n";
import { Inspector } from "./Inspector";
import { lookAt, useUi, type PanelTab } from "./runtime";
import { IconButton } from "./ui";

const TABS: [PanelTab, string][] = [["properties", "Properties"], ["layers", "Layers"], ["areas", "Areas"], ["checks", "Checks"]];

export function Panels() {
  const tr = useTr();
  const panel = useUi((s) => s.panel);
  const set = useUi((s) => s.set);
  const floor = useFloor();
  const project = useStudio((s) => s.project);
  const local = useMemo(() => checkFloor(floor), [floor]);
  const issues = useMemo(() => [...checkSite(project, floor), ...local], [floor, local, project]);
  const urgent = issues.filter((i) => i.level !== "note").length;
  if (!panel) return null;
  return (
    <aside className="fp-side is-right" aria-label={tr("Properties and layers")}>
      <div className="fp-tabs">
        <div role="tablist">
          {TABS.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={panel === id} onClick={() => set({ panel: id })}>
              {tr(name)}{id === "checks" && urgent > 0 && <em>{urgent}</em>}
            </button>
          ))}
        </div>
        <IconButton icon={TbX} label={tr("Close the panel")} onClick={() => set({ panel: null })} />
      </div>
      <div className="fp-side-body" role="tabpanel">
        {panel === "properties" && <Inspector />}
        {panel === "layers" && <Layers />}
        {panel === "areas" && <Areas />}
        {panel === "checks" && <Checks issues={issues} />}
      </div>
    </aside>
  );
}

/* ---------- Layers ---------- */

const label = (e: El, tr: Tr): string => e.name || tr(
  e.type === "item" ? catalogItem(e.catalogId)?.name ?? "Custom object"
  : e.type === "opening" ? openingType(e.style).name
  : e.type === "wall" ? (e.kind === "exterior" ? "Exterior wall" : "Interior wall")
  : e.type === "dim" ? "Dimension" : e.type === "line" ? "Line" : e.type === "zone" ? zoneType(e.category).name : e.type === "land" ? "Land" : e.text.split("\n")[0].slice(0, 40),
);

function Layers() {
  const tr = useTr();
  const layers = useStudio((s) => s.project.layers);
  const commit = useStudio((s) => s.commit);
  const floor = useFloor();
  const [open, setOpen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const move = (from: number, by: number) => commit((p) => ({ ...p, layers: moveInList(p.layers, from, from + by) }));
  const add = () => {
    const id = uid();
    commit((p) => ({ ...p, layers: [...p.layers, { id, name: tr("New layer"), visible: true, locked: false, color: "#0e8f8a", custom: true }] }));
    setRenaming(id);
  };
  const remove = (layer: Layer) => {
    const used = useStudio.getState().project.floors.some((f) => f.elements.some((e) => e.layerId === layer.id));
    if (used) return useStudio.getState().toast("Move the objects to another layer first", "error");
    commit((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== layer.id) }));
  };
  const rename = (layer: Layer, name: string) => {
    setRenaming(null);
    // A renamed built-in layer keeps the given name in every language
    if (name.trim() && name.trim() !== (layer.custom ? layer.name : tr(layer.name))) {
      commit((p) => ({ ...p, layers: p.layers.map((l) => (l.id === layer.id ? { ...l, name: name.trim(), custom: true } : l)) }));
    }
  };

  return (
    <>
      <p className="fp-help">{tr("The top layer is drawn last. Double-click a name to change it.")}</p>
      <ul className="fp-layers">
        {layers.map((layer, i) => ({ layer, i })).reverse().map(({ layer, i }) => {
          const els = floor.elements.filter((e) => e.layerId === layer.id);
          const name = layer.custom ? layer.name : tr(layer.name);
          const expanded = open === layer.id;
          return (
            <li key={layer.id} className={layer.visible ? "" : "is-off"}>
              <div>
                <button type="button" className="fp-btn is-small" onClick={() => setOpen(expanded ? null : layer.id)} aria-expanded={expanded} aria-label={tr("Objects on {name}", { name })} disabled={!els.length}>
                  {expanded ? <TbChevronDown aria-hidden /> : <TbChevronRight aria-hidden />}
                </button>
                <i style={{ background: layer.color }} aria-hidden />
                {renaming === layer.id ? (
                  <input
                    className="fp-text" autoFocus defaultValue={name} aria-label={tr("Layer name")} onFocus={(e) => e.currentTarget.select()}
                    onBlur={(e) => rename(layer, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <button type="button" className="fp-layer-name" onDoubleClick={() => setRenaming(layer.id)} onClick={() => useStudio.getState().select(els.filter((e) => !e.hidden).map((e) => e.id))} disabled={!els.length && renaming !== null} title={tr("Select its objects")}>
                    {name}<small>{els.length || ""}</small>
                  </button>
                )}
                <span className="fp-layer-move">
                  <button type="button" onClick={() => move(i, 1)} disabled={i === layers.length - 1} aria-label={tr("Move {name} up", { name })}><TbChevronUp aria-hidden /></button>
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tr("Move {name} down", { name })}><TbChevronDown aria-hidden /></button>
                </span>
                {!["site", "structural", "furniture", "plumbing", "electrical", "interior-walls", "exterior-walls", "windows", "doors", "annotations", "dimensions"].includes(layer.id) && (
                  <button type="button" className="fp-btn is-small" onClick={() => remove(layer)} aria-label={tr("Delete {name}", { name })}><TbTrash aria-hidden /></button>
                )}
                <button type="button" className="fp-btn is-small" aria-pressed={layer.locked} onClick={() => useStudio.getState().setLayer(layer.id, { locked: !layer.locked })} aria-label={layer.locked ? tr("Unlock {name}", { name }) : tr("Lock {name}", { name })}>
                  {layer.locked ? <TbLock aria-hidden /> : <TbLockOpen aria-hidden />}
                </button>
                <button type="button" className="fp-btn is-small" aria-pressed={!layer.visible} onClick={() => useStudio.getState().setLayer(layer.id, { visible: !layer.visible })} aria-label={layer.visible ? tr("Hide {name}", { name }) : tr("Show {name}", { name })}>
                  {layer.visible ? <TbEye aria-hidden /> : <TbEyeOff aria-hidden />}
                </button>
              </div>
              {expanded && <LayerObjects els={els} />}
            </li>
          );
        })}
      </ul>
      <div className="fp-pad-box"><button type="button" className="fp-btn is-wide" onClick={add}><TbPlus aria-hidden /><span>{tr("Add a layer")}</span></button></div>
    </>
  );
}

function LayerObjects({ els }: { els: El[] }) {
  const tr = useTr();
  const selection = useStudio((s) => s.selection);
  const flag = (e: El, p: Partial<Pick<El, "hidden" | "locked">>) => useStudio.getState().edit((f) => patchElements(f, [e.id], (x) => ({ ...x, ...p })));
  return (
    <ul>
      {els.map((e) => (
        <li key={e.id} className={`${selection.includes(e.id) ? "is-on" : ""}${e.hidden ? " is-off" : ""}`}>
          <button
            type="button" className="fp-layer-name"
            onClick={(ev) => {
              const s = useStudio.getState();
              s.select(ev.shiftKey || ev.ctrlKey || ev.metaKey ? (selection.includes(e.id) ? selection.filter((i) => i !== e.id) : [...selection, e.id]) : [e.id]);
            }}
          >{label(e, tr)}</button>
          <button type="button" className="fp-btn is-small" aria-pressed={e.locked} aria-label={e.locked ? tr("Unlock") : tr("Lock")} onClick={() => flag(e, { locked: !e.locked })}>{e.locked ? <TbLock aria-hidden /> : <TbLockOpen aria-hidden />}</button>
          <button type="button" className="fp-btn is-small" aria-pressed={e.hidden} aria-label={e.hidden ? tr("Show") : tr("Hide")} onClick={() => flag(e, { hidden: !e.hidden })}>{e.hidden ? <TbEyeOff aria-hidden /> : <TbEye aria-hidden />}</button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Checks ---------- */

const LEVEL = { error: TbCircleX, warning: TbAlertTriangle, note: TbInfoCircle };

function Checks({ issues }: { issues: ReturnType<typeof checkFloor> }) {
  const tr = useTr();
  if (!issues.length) return <div className="fp-empty is-good"><TbCircleCheck aria-hidden /><p>{tr("No problems on this floor.")}</p></div>;
  const rank = { error: 0, warning: 1, note: 2 };
  return (
    <>
      <p className="fp-help">{tr("Click an entry to find it on the plan. These are drafting checks, not a building permit review.")}</p>
      <ul className="fp-checks">
        {[...issues].sort((a, b) => rank[a.level] - rank[b.level]).map((i) => {
          const Icon = LEVEL[i.level];
          return (
            <li key={i.id}>
              <button type="button" className={`is-${i.level}`} onClick={() => { useStudio.getState().select(i.ids); lookAt(i.at); }}>
                <Icon aria-hidden /><span>{tr(i.text)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
