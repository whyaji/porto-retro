"use client";

import { useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { TbPlus, TbSearch, TbStar, TbStarFilled, TbTrash, TbX } from "react-icons/tb";
import { CATALOG, CATEGORIES, STYLES, type CatalogItem } from "@/lib/floor-plan/catalog/furniture";
import { colorOf, finish, WALL_PRESETS } from "@/lib/floor-plan/catalog/materials";
import { OPENING_TYPES } from "@/lib/floor-plan/catalog/openings";
import { currentPen } from "@/lib/floor-plan/editor/placement";
import { writeCustomItems, writeFavorites } from "@/lib/floor-plan/io/storage";
import { formatLength } from "@/lib/floor-plan/model/units";
import { useStudio, type WallPen } from "@/lib/floor-plan/store";
import { FinishFields } from "./FinishFields";
import { useTr } from "./i18n";
import { LandTab } from "./LandTab";
import { ItemSymbol, OpeningSymbol } from "./PlanSymbol";
import { isNarrow, useUi, type LibraryTab } from "./runtime";
import { pickOpening, tool } from "./session";
import { IconButton, LengthField, Segmented, SelectField } from "./ui";

const TABS: [LibraryTab, string][] = [["walls", "Walls"], ["doors", "Doors"], ["windows", "Windows"], ["objects", "Objects"], ["land", "Land"]];

export function Library() {
  const tr = useTr();
  const tab = useUi((s) => s.library);
  const set = useUi((s) => s.set);
  if (!tab) return null;
  return (
    <aside className="fp-side is-left" aria-label={tr("Library")}>
      <div className="fp-tabs">
        <div role="tablist">
          {TABS.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => set({ library: id })}>{tr(name)}</button>
          ))}
        </div>
        <IconButton icon={TbX} label={tr("Close the library")} onClick={() => set({ library: null })} />
      </div>
      <div className="fp-side-body" role="tabpanel">
        {tab === "walls" && <Walls />}
        {tab === "doors" && <Openings kind="door" />}
        {tab === "windows" && <Openings kind="window" />}
        {tab === "objects" && <Objects />}
        {tab === "land" && <LandTab onPick={closeIfNarrow} />}
      </div>
    </aside>
  );
}

/** Arms a tool on click, or as soon as the tile is dragged. */
function Tile({ name, detail, on, arm, children, tools }: {
  name: string; detail: string; on: boolean; arm(): void; children: ReactNode; tools?: ReactNode;
}) {
  const start = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const { clientX, clientY, currentTarget, pointerId } = e;
    // Touch keeps sending events to the tile unless it lets go
    if (currentTarget.hasPointerCapture(pointerId)) currentTarget.releasePointerCapture(pointerId);
    const move = (m: PointerEvent) => {
      if (Math.hypot(m.clientX - clientX, m.clientY - clientY) < 6) return;
      stop();
      arm();
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  return (
    <div className={`fp-tile${on ? " is-on" : ""}`}>
      <button type="button" onPointerDown={start} onDragStart={(e) => e.preventDefault()} onClick={arm} aria-pressed={on} title={`${name}, ${detail}`}>
        {children}
        <span>{name}</span>
        <small>{detail}</small>
      </button>
      {tools}
    </div>
  );
}

const closeIfNarrow = () => {
  if (isNarrow()) useUi.getState().set({ library: null });
};

/* ---------- Walls ---------- */

function Walls() {
  const tr = useTr();
  const settings = useStudio((s) => s.project.settings);
  const drawing = useStudio((s) => s.tool);
  const set = useStudio((s) => s.set);
  useStudio((s) => s.wallPen);
  const pen = currentPen(settings);
  const patch = (p: Partial<WallPen>) => set({ wallPen: { ...pen, ...p } });
  const mode = drawing === "wall" || drawing === "arc" || drawing === "room" ? drawing : null;

  return (
    <>
      <div className="fp-pad-box">
        <Segmented label={tr("Shape")} value={mode} onChange={tool} options={[["wall", tr("Straight")], ["arc", tr("Curved")], ["room", tr("Room")]]} />
      </div>
      <ul className="fp-list">
        {WALL_PRESETS.map((p) => (
          <li key={p.id}>
            <button
              type="button" aria-pressed={pen.presetId === p.id}
              onClick={() => {
                patch({ presetId: p.id, thickness: p.thickness, kind: p.kind, construction: p.construction, finish: finish(p.material) });
                if (!mode) tool("wall");
                closeIfNarrow();
              }}
            >
              <i style={{ height: Math.max(4, p.thickness / 14), background: colorOf(finish(p.material)) }} aria-hidden />
              <span>{tr(p.name)}<small>{p.kind === "exterior" ? tr("Exterior") : tr("Interior")}</small></span>
              <b>{formatLength(p.thickness, settings.units)}</b>
            </button>
          </li>
        ))}
      </ul>
      <div className="fp-form">
        <h3>{tr("Next wall")}</h3>
        <LengthField label={tr("Thickness")} value={pen.thickness} min={20} max={2000} onCommit={(thickness) => patch({ thickness, presetId: "custom" })} />
        <SelectField
          label={tr("Class")} value={pen.kind} onChange={(kind) => patch({ kind: kind as WallPen["kind"], presetId: "custom" })}
          options={[["exterior", tr("Exterior")], ["interior", tr("Interior")]]}
        />
        <SelectField
          label={tr("Drawn along")} value={pen.align} onChange={(align) => patch({ align: align as WallPen["align"] })}
          options={[["center", tr("Centre line")], ["left", tr("Left face")], ["right", tr("Right face")]]}
        />
        <FinishFields value={pen.finish} use="wall" onLive={(f) => patch({ finish: f, presetId: "custom" })} onDone={() => undefined} />
      </div>
    </>
  );
}

/* ---------- Doors and windows ---------- */

function Openings({ kind }: { kind: "door" | "window" }) {
  const tr = useTr();
  const units = useStudio((s) => s.project.settings.units);
  const active = useStudio((s) => (s.tool === "opening" ? s.openingStyle : null));
  return (
    <>
      <p className="fp-help">{tr("Pick a type, then click a wall. You can also drag it onto the wall.")}</p>
      <div className="fp-tiles">
        {OPENING_TYPES.filter((o) => o.kind === kind).map((o) => (
          <Tile
            key={o.id} name={tr(o.name)} detail={`${formatLength(o.width, units, false)} × ${formatLength(o.height, units)}`} on={active === o.id}
            arm={() => {
              pickOpening(kind, o.id);
              closeIfNarrow();
            }}
          >
            <OpeningSymbol style={o.id} />
          </Tile>
        ))}
      </div>
    </>
  );
}

/* ---------- Furniture and components ---------- */

function Objects() {
  const tr = useTr();
  const { units } = useStudio((s) => s.project.settings);
  const favorites = useStudio((s) => s.favorites);
  const custom = useStudio((s) => s.customItems);
  const style = useStudio((s) => s.furnitureStyle);
  const placing = useStudio((s) => (s.tool === "item" ? s.placing?.id ?? null : null));
  const set = useStudio((s) => s.set);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("living");

  const shown = useMemo(() => {
    const all = [...custom, ...CATALOG];
    const q = query.trim().toLowerCase();
    if (q) return all.filter((i) => `${i.name} ${tr(i.name)} ${tr(CATEGORIES.find((c) => c.id === i.category)?.name ?? "")}`.toLowerCase().includes(q));
    if (group === "favorites") return all.filter((i) => favorites.includes(i.id));
    if (group === "custom") return custom;
    return CATALOG.filter((i) => i.category === group);
  }, [custom, favorites, group, query, tr]);

  const arm = (item: CatalogItem) => {
    useStudio.getState().setTool("item", { placing: item, placingRot: 0 });
    closeIfNarrow();
  };
  const star = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id];
    set({ favorites: next });
    writeFavorites(next);
  };
  const forget = (id: string) => {
    const next = custom.filter((c) => c.id !== id);
    set({ customItems: next });
    writeCustomItems(next);
  };

  return (
    <>
      <div className="fp-pad-box">
        <label className="fp-search">
          <TbSearch aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Search objects")} aria-label={tr("Search objects")} />
        </label>
        <SelectField
          bare label={tr("Category")} value={group} onChange={(v) => { setGroup(v); setQuery(""); }}
          options={[
            ...CATEGORIES.map((c): [string, string] => [c.id, tr(c.name)]),
            { group: tr("Yours"), options: [["favorites", `${tr("Favorites")} (${favorites.length})`], ["custom", `${tr("My objects")} (${custom.length})`]] },
          ]}
        />
        <SelectField label={tr("Style")} value={style} onChange={(v) => set({ furnitureStyle: v })} options={STYLES.map(([id, name]) => [id, tr(name)])} />
      </div>
      {!shown.length && (
        <p className="fp-help">
          {query ? tr("Nothing matches “{query}”.", { query }) : group === "favorites" ? tr("Star an object to find it here.") : tr("Create an object with your own size, or save one from its properties.")}
        </p>
      )}
      <div className="fp-tiles">
        {shown.map((item) => {
          const own = Boolean(item.saved);
          const starred = favorites.includes(item.id);
          return (
            <Tile
              key={item.id} name={own ? item.name : tr(item.name)} detail={`${formatLength(item.w, units, false)} × ${formatLength(item.d, units)}`} on={placing === item.id} arm={() => arm(item)}
              tools={(
                <div className="fp-tile-tools">
                  <button type="button" className={starred ? "is-on" : ""} onClick={() => star(item.id)} aria-pressed={starred} aria-label={tr("Favorite: {name}", { name: tr(item.name) })}>
                    {starred ? <TbStarFilled aria-hidden /> : <TbStar aria-hidden />}
                  </button>
                  {own && <button type="button" onClick={() => forget(item.id)} aria-label={tr("Delete {name} from my objects", { name: item.name })}><TbTrash aria-hidden /></button>}
                </div>
              )}
            >
              <ItemSymbol item={item} style={style} />
            </Tile>
          );
        })}
      </div>
      <div className="fp-pad-box">
        <button type="button" className="fp-btn is-wide" onClick={() => set({ dialog: "custom-item" })}><TbPlus aria-hidden /><span>{tr("Create an object")}</span></button>
      </div>
    </>
  );
}
