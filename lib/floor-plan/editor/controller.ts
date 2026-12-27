import { drawGroups, drawPrims, type Camera } from "../drawing/canvas";
import { openingPrims } from "../drawing/openings";
import { buildPlan, dimPrims, itemPrims, planOptions, type PlanGroup } from "../drawing/plan";
import { paletteFor, type Palette } from "../drawing/prims";
import { rectangleOf, slideSide } from "../geometry/region";
import { axisOf, bodyAt } from "../geometry/walls";
import {
  add, along, angleOf, boxOf, clamp, dist, dot, isEmptyBox, mid, mul, nearestOnSeg, normDeg, perp, RAD, rotate, signedArea, sub, unit,
  type Box, type Pt,
} from "../geometry/vec";
import {
  dimGeometry, drawnFloor, elementPoints, itemCorners, itemSize, landOn, openingCorners, openingsOf, roomAt, roomFaces,
  selectionBox, shownFloor, siteLoops, wallCorners, wallsOf,
} from "../model/derive";
import { makeDim, makeLine, makeNote, makeWall, makeZone, uid } from "../model/factory";
import {
  bulgeThrough, cloneElements, editableIds, endMargin, insertCorner, moveElements, moveWallEnd, nameNewRooms, patchElements,
  putLand, removeCorner, rotateElements, splitWall, uncovered,
} from "../model/ops";
import type { Dim, DimAnchor, El, Item, Land, Opening, Wall, Zone } from "../model/schema";
import { editLength, formatArea, formatLength, parseLength } from "../model/units";
import { currentFloor, useStudio, useViewport, zoomAt } from "../store";
import { boxSelect, hitTest, wallGaps, withGroups } from "./hit";
import { currentPen, planItem, planOpening } from "./placement";
import { snapBox, snapPoint, type Snap } from "./snap";

export const RULER = 22;
const HANDLE = 5;
const DRAG_START = 4;

type HandleKind = "a" | "b" | "bulge" | "rotate" | "offset" | "o0" | "o1" | `c${number}` | `e${number}` | `v${number}` | `s${number}`;
interface Handle {
  kind: HandleKind;
  p: Pt;
  round?: boolean;
}

type Drag =
  | { k: "pan"; sx: number; sy: number; x: number; y: number }
  | { k: "pinch"; d: number; cx: number; cy: number }
  | { k: "press"; start: Pt; sx: number; sy: number; hit: El | null; add: boolean; copy: boolean }
  | { k: "move"; start: Pt; ids: string[] }
  | { k: "box"; start: Pt; now: Pt }
  | { k: "handle"; handle: HandleKind; id: string | null; centre: Pt; from: number }
  | { k: "guide"; axis: "x" | "y"; id: string | null; pos: number }
  | { k: "draw"; sx: number; sy: number };

interface Draft {
  pts: Pt[];
  refs: DimAnchor["ref"][];
}

export interface EditorEvents {
  onContextMenu(x: number, y: number): void;
  onEditText(): void;
}

/**
 * The plan canvas. It draws two layers, so moving the pointer only repaints the
 * light overlay, and turns pointer and key input into edits of the store.
 */
export class PlanEditor {
  private base: CanvasRenderingContext2D;
  private over: CanvasRenderingContext2D;
  private dpr = 1;
  private frame = 0;
  private dirtyBase = true;
  private groups: PlanGroup[] = [];
  private palette: Palette = paletteFor("#fbfcfb");
  private paper = "#fbfcfb";
  private font = "system-ui, sans-serif";
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: Drag | null = null;
  private draft: Draft = { pts: [], refs: [] };
  private cursor: Pt | null = null;
  private snap: Snap | null = null;
  private hover: string | null = null;
  private typed = "";
  private lines: [Pt, Pt][] = [];
  private measured: [Pt, Pt] | null = null;
  private spaceDown = false;
  private hinge: Opening["hinge"] = "left";
  private cleanup: (() => void)[] = [];

  constructor(
    private host: HTMLElement,
    private baseCanvas: HTMLCanvasElement,
    private overCanvas: HTMLCanvasElement,
    private tr: (s: string) => string,
    private events: EditorEvents,
  ) {
    this.base = baseCanvas.getContext("2d")!;
    this.over = overCanvas.getContext("2d")!;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      overCanvas.addEventListener(type, fn as EventListener, options);
      this.cleanup.push(() => overCanvas.removeEventListener(type, fn as EventListener));
    };
    on("pointerdown", this.onDown);
    on("pointermove", this.onMove);
    on("pointerup", this.onUp);
    on("pointercancel", this.onCancel);
    on("pointerleave", this.onLeave);
    on("dblclick", this.onDouble);
    on("wheel", this.onWheel, { passive: false });
    on("contextmenu", (e) => {
      e.preventDefault();
      if (this.draft.pts.length || useStudio.getState().tool !== "select") {
        this.cancel();
        return;
      }
      const hit = this.pick(this.world(e));
      const { selection, select } = useStudio.getState();
      if (hit && !selection.includes(hit.id)) select(withGroups(currentFloor(), [hit.id]));
      events.onContextMenu(e.clientX, e.clientY);
    });

    const resize = new ResizeObserver(() => this.resize());
    resize.observe(host);
    this.cleanup.push(() => resize.disconnect());
    this.cleanup.push(
      useStudio.subscribe((s, p) => {
        if (s.project !== p.project || s.floorId !== p.floorId) this.dirtyBase = true;
        if (s.project.settings.display.quality2d !== p.project.settings.display.quality2d) this.resize();
        if (s.tool !== p.tool || s.placing !== p.placing || s.floorId !== p.floorId) this.resetDraft();
        if (s.tool !== p.tool && s.tool !== "measure") this.measured = null;
        this.schedule();
      }),
      useViewport.subscribe((v, p) => {
        if (v.zoom !== p.zoom || v.x !== p.x || v.y !== p.y || v.width !== p.width || v.height !== p.height) {
          this.dirtyBase = true;
          this.schedule();
        }
      }),
    );
    this.resize();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.cleanup.forEach((fn) => fn());
  }

  setTheme(paper: string, font: string, tr: (s: string) => string) {
    this.paper = paper;
    this.font = font;
    this.tr = tr;
    this.refresh();
  }

  refresh() {
    this.dirtyBase = true;
    this.schedule();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    const quality = useStudio.getState().project.settings.display.quality2d;
    const cap = quality === "draft" ? 1 : quality === "standard" ? 2 : 3;
    this.dpr = Math.min(cap, window.devicePixelRatio || 1);
    for (const c of [this.baseCanvas, this.overCanvas]) {
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
    }
    const v = useViewport.getState();
    // Keep the same point centred when a panel opens or closes
    v.set({ width: w, height: h, x: v.x + (v.width - w) / v.zoom / 2, y: v.y + (v.height - h) / v.zoom / 2 });
    this.refresh();
  }

  /* ---------- Coordinates ---------- */

  private get cam(): Camera {
    const { zoom, x, y } = useViewport.getState();
    return { zoom, x, y };
  }
  private local(e: { clientX: number; clientY: number }) {
    const r = this.overCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private world(e: { clientX: number; clientY: number }): Pt {
    const { x, y } = this.local(e);
    const c = this.cam;
    return { x: c.x + x / c.zoom, y: c.y + y / c.zoom };
  }
  private screen(p: Pt): Pt {
    const c = this.cam;
    return { x: (p.x - c.x) * c.zoom, y: (p.y - c.y) * c.zoom };
  }
  private px(n: number) {
    return n / this.cam.zoom;
  }
  /** Outlines on the land to snap to, for the floor as it is or was. */
  private site(floor = currentFloor()) {
    return siteLoops(useStudio.getState().project, floor);
  }
  private get reach() {
    return this.px(11);
  }
  private get unit() {
    return useStudio.getState().project.settings.units;
  }
  private pick(p: Pt) {
    return hitTest(useStudio.getState().project, currentFloor(), p, this.px(8));
  }

  /* ---------- Pointer ---------- */

  private onDown = (e: PointerEvent) => {
    this.overCanvas.setPointerCapture(e.pointerId);
    const at = this.local(e);
    this.pointers.set(e.pointerId, at);
    if (this.pointers.size === 2) {
      this.abortDrag();
      this.resetDraft();
      const [m, n] = [...this.pointers.values()];
      this.drag = { k: "pinch", d: dist(m, n), cx: (m.x + n.x) / 2, cy: (m.y + n.y) / 2 };
      return;
    }
    const s = useStudio.getState();
    const p = this.world(e);
    const c = this.cam;
    if (e.button === 1 || this.spaceDown || (e.button === 0 && s.tool === "pan")) {
      e.preventDefault();
      this.drag = { k: "pan", sx: at.x, sy: at.y, x: c.x, y: c.y };
      this.updateCursor();
      return;
    }
    if (e.button !== 0) return;

    const { canvas } = s.project.settings;
    if (canvas.rulers && canvas.guides && (at.x < RULER || at.y < RULER) && !(at.x < RULER && at.y < RULER)) {
      this.drag = { k: "guide", axis: at.x < RULER ? "x" : "y", id: null, pos: at.x < RULER ? p.x : p.y };
      return;
    }

    this.track(e);
    if (s.tool === "select") this.selectDown(e, p);
    else this.toolDown(e, at);
    this.schedule();
  };

  private selectDown(e: PointerEvent, p: Pt) {
    const s = useStudio.getState();
    const handle = this.handleAt(p);
    if (handle) {
      const floor = currentFloor();
      const ids = editableIds(s.project, floor, s.selection);
      const box = selectionBox(floor, ids);
      const single = ids.length === 1 ? floor.elements.find((x) => x.id === ids[0]) : undefined;
      const centre = single?.type === "item" || single?.type === "note" ? { x: single.x, y: single.y } : { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
      s.startDrag();
      this.drag = { k: "handle", handle: handle.kind, id: single?.id ?? null, centre, from: angleOf(sub(p, centre)) };
      return;
    }
    const guide = this.guideAt(p);
    const hit = this.pick(p);
    if (!hit && guide) {
      s.startDrag();
      this.drag = { k: "guide", axis: guide.axis, id: guide.id, pos: guide.pos };
      return;
    }
    const at = this.local(e);
    this.drag = { k: "press", start: p, sx: at.x, sy: at.y, hit, add: e.shiftKey || e.ctrlKey || e.metaKey, copy: e.altKey };
  }

  private onMove = (e: PointerEvent) => {
    const at = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, at);
    const d = this.drag;
    if (d?.k === "pinch" && this.pointers.size === 2) {
      const [m, n] = [...this.pointers.values()];
      const now = dist(m, n);
      const [cx, cy] = [(m.x + n.x) / 2, (m.y + n.y) / 2];
      const v = useViewport.getState();
      v.set({ x: v.x - (cx - d.cx) / v.zoom, y: v.y - (cy - d.cy) / v.zoom });
      zoomAt(now / Math.max(1, d.d), cx, cy);
      this.drag = { k: "pinch", d: now, cx, cy };
      return;
    }
    if (d?.k === "pan") {
      const v = useViewport.getState();
      v.set({ x: d.x - (at.x - d.sx) / v.zoom, y: d.y - (at.y - d.sy) / v.zoom });
      return;
    }
    this.track(e);
    const p = this.world(e);

    if (d?.k === "press") {
      if (Math.hypot(at.x - d.sx, at.y - d.sy) < DRAG_START) return;
      this.beginMove(d);
    }
    const active = this.drag;
    if (active?.k === "move") this.dragMove(active, p, e);
    else if (active?.k === "handle") this.dragHandle(active, p, e);
    else if (active?.k === "box") this.drag = { ...active, now: p };
    else if (active?.k === "guide") this.dragGuide(active, p);
    else if (!active) this.updateHover(p);
    this.schedule();
  };

  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    if (d?.k === "pinch") {
      if (this.pointers.size === 0) this.drag = null;
      return;
    }
    this.drag = null;
    const s = useStudio.getState();
    const at = this.local(e);

    // An object dragged in from the catalog is dropped with the button up
    if (!d) {
      if (e.button === 0 && s.tool === "item" && s.placing) this.placeItem(e.shiftKey);
      if (e.button === 0 && s.tool === "opening") this.placeOpening(e.shiftKey);
      return;
    }
    if (d.k === "press") {
      const floor = currentFloor();
      if (d.hit) {
        const ids = withGroups(floor, [d.hit.id]);
        if (d.add) s.select(s.selection.includes(d.hit.id) ? s.selection.filter((i) => !ids.includes(i)) : [...s.selection, ...ids]);
        else s.select(ids);
      } else if (!d.add) {
        s.select([], roomAt(shownFloor(s.project, floor), d.start)?.room.id ?? null);
      }
    } else if (d.k === "box") {
      const box = boxOf([d.start, d.now]);
      const ids = withGroups(currentFloor(), boxSelect(s.project, currentFloor(), box, d.now.x < d.start.x));
      s.select(e.shiftKey ? [...new Set([...s.selection, ...ids])] : ids);
    } else if (d.k === "move" || d.k === "handle") {
      s.endDrag();
      this.lines = [];
    } else if (d.k === "guide") {
      this.dropGuide(d, at);
    } else if (d.k === "draw") {
      const far = Math.hypot(at.x - d.sx, at.y - d.sy) > 12;
      if (s.tool === "item" || s.tool === "opening") {
        if (s.tool === "item") this.placeItem(e.shiftKey);
        else this.placeOpening(e.shiftKey);
      } else if (far && this.draft.pts.length === 1 && ["wall", "room", "line", "measure", "dimension", "land", "zone"].includes(s.tool)) {
        // Press, drag, and release draws one segment
        this.addPoint();
        if (s.tool === "wall" || s.tool === "line") this.finish();
      }
    }
    this.updateHover(this.world(e));
    this.updateCursor();
    this.schedule();
  };

  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.abortDrag();
    this.schedule();
  };

  private onLeave = () => {
    if (this.drag) return;
    this.cursor = null;
    this.snap = null;
    this.hover = null;
    useViewport.getState().set({ cursor: null });
    this.schedule();
  };

  private onDouble = (e: MouseEvent) => {
    const s = useStudio.getState();
    if (["wall", "line", "land", "zone"].includes(s.tool)) {
      this.finish();
      return;
    }
    if (s.tool !== "select" || s.selection.length !== 1) return;
    const el = currentFloor().elements.find((x) => x.id === s.selection[0]);
    if (el?.type === "note") this.events.onEditText();
    if ((el?.type === "land" || el?.type === "zone") && editableIds(s.project, currentFloor(), [el.id]).length) this.editCorner(el, this.world(e));
  };

  /** Double click on a corner removes it. On a side it adds one. */
  private editCorner(el: Land | Zone, p: Pt) {
    const s = useStudio.getState();
    const corner = el.pts.findIndex((q) => dist(q, p) < this.reach);
    if (corner >= 0) {
      if (el.pts.length <= 3) s.toast(this.tr("An area needs at least three corners"));
      else s.edit((f) => patchElements(f, [el.id], (x) => (x.type === "land" || x.type === "zone" ? removeCorner(x, corner) : x)));
      return;
    }
    const sides = el.pts.map((a, i) => ({ i, ...nearestOnSeg(p, a, el.pts[(i + 1) % el.pts.length]) })).sort((a, b) => a.d - b.d);
    if (sides[0].d > this.reach) return;
    s.edit((f) => patchElements(f, [el.id], (x) => (x.type === "land" || x.type === "zone" ? insertCorner(x, sides[0].i, sides[0].p) : x)));
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const step = e.deltaMode === 1 ? 30 : 1;
    // Browsers report a trackpad pinch as ctrl+wheel in small steps. A mouse notch is about 100, so it is capped.
    if (e.ctrlKey || e.metaKey) {
      const at = this.local(e);
      const delta = Math.max(-20, Math.min(20, e.deltaY * step));
      zoomAt(Math.exp(-delta * 0.01), at.x, at.y);
      return;
    }
    // Shift turns an ordinary mouse wheel sideways; some browsers already swap the axes themselves
    const sideways = e.shiftKey && !e.deltaX;
    const v = useViewport.getState();
    v.set({ x: v.x + ((sideways ? e.deltaY : e.deltaX) * step) / v.zoom, y: v.y + ((sideways ? 0 : e.deltaY) * step) / v.zoom });
  };

  private abortDrag() {
    const d = this.drag;
    if (d?.k === "move" || d?.k === "handle" || (d?.k === "guide" && d.id)) useStudio.getState().cancelDrag();
    this.drag = null;
    this.lines = [];
  }

  /** Works out the snapped cursor for the active tool. */
  private track(e: PointerEvent) {
    const raw = this.world(e);
    this.cursor = raw;
    const s = useStudio.getState();
    const drawing = !["select", "pan", "item", "opening"].includes(s.tool);
    if (drawing) {
      const { pts } = this.draft;
      const area = s.tool === "land" || s.tool === "zone";
      const aligned = s.tool === "wall" || s.tool === "line" || (s.tool === "arc" && pts.length === 1) || (area && s.areaShape === "free");
      this.snap = snapPoint(raw, {
        floor: currentFloor(), settings: s.project.settings, reach: this.reach, site: this.site(),
        from: aligned ? pts[pts.length - 1] : null, ortho: e.shiftKey && aligned,
        objects: s.tool === "dimension" || s.tool === "measure" || s.tool === "line",
      });
      if (s.tool === "arc" && pts.length === 2) this.snap = { p: raw, kind: "none", ref: null, lines: [] };
      this.lines = this.snap.lines;
    }
    useViewport.getState().set({ cursor: this.snap?.p ?? raw });
  }

  private updateHover(p: Pt) {
    const s = useStudio.getState();
    const next = s.tool === "select" || s.tool === "split" ? this.pick(p)?.id ?? null : null;
    this.hover = next;
    this.updateCursor(p);
  }

  private updateCursor(p?: Pt) {
    const { tool } = useStudio.getState();
    let cursor = "crosshair";
    if (this.drag?.k === "pan") cursor = "grabbing";
    else if (tool === "pan" || this.spaceDown) cursor = "grab";
    else if (tool === "item" || tool === "opening") cursor = "copy";
    else if (tool === "select") {
      const handle = p ? this.handleAt(p) : null;
      const guide = p && !this.hover ? this.guideAt(p) : null;
      const over = currentFloor().elements.find((el) => el.id === this.hover);
      const still = over && (over.type === "zone" || over.type === "land") && !useStudio.getState().selection.includes(over.id);
      cursor = handle ? (handle.kind === "rotate" ? "grab" : "pointer") : over ? (still ? "pointer" : "move") : guide ? (guide.axis === "x" ? "col-resize" : "row-resize") : "default";
    }
    this.overCanvas.style.cursor = cursor;
  }

  /* ---------- Drawing tools ---------- */

  private toolDown(e: PointerEvent, at: Pt) {
    const s = useStudio.getState();
    this.drag = { k: "draw", sx: at.x, sy: at.y };
    if (s.tool === "item" || s.tool === "opening") return;
    if (s.tool === "note") {
      const p = this.snap?.p ?? this.world(e);
      const note = makeNote(p, this.tr("Note"));
      s.edit((f) => ({ ...f, elements: [...f.elements, note] }));
      s.setTool("select");
      s.select([note.id]);
      this.drag = null;
      requestAnimationFrame(() => this.events.onEditText());
      return;
    }
    if (s.tool === "split") {
      const p = this.world(e);
      const hit = this.pick(p);
      if (hit?.type === "wall") {
        const step = s.project.settings.snap.enabled && s.project.settings.snap.grid ? s.project.settings.gridSize : 1;
        s.edit((f) => splitWall(f, hit.id, Math.round(axisOf(hit).locate(p).s / step) * step));
      } else s.toast(this.tr("Click a wall to split it"));
      this.drag = null;
      return;
    }
    if (s.tool === "measure" && this.measured) this.measured = null;
    this.addPoint();
  }

  /** Takes the snapped cursor, or a typed size, as the next point. */
  private addPoint(exact?: Pt) {
    const s = useStudio.getState();
    const p = exact ?? this.snap?.p;
    if (!p) return;
    const { pts, refs } = this.draft;
    const last = pts[pts.length - 1];
    if (last && dist(last, p) < 5) return;
    this.typed = "";
    const ref = exact ? null : this.snap?.ref ?? null;

    if (!last) {
      this.draft = { pts: [p], refs: [ref] };
      return;
    }
    switch (s.tool) {
      case "wall": {
        this.commitWalls([[last, p]]);
        // Closing the outline ends the chain
        const closed = pts.length > 1 && dist(p, pts[0]) < 2;
        this.draft = closed ? { pts: [], refs: [] } : { pts: [...pts, p], refs: [...refs, ref] };
        return;
      }
      case "arc":
        if (pts.length === 1) {
          this.draft = { pts: [last, p], refs: [] };
          return;
        }
        this.commitWalls([[pts[0], pts[1]]], bulgeThrough(pts[0], pts[1], p));
        this.resetDraft();
        return;
      case "room": {
        if (Math.abs(p.x - last.x) < 200 || Math.abs(p.y - last.y) < 200) return;
        const [a, c] = [last, p];
        const b = { x: c.x, y: a.y };
        const d = { x: a.x, y: c.y };
        this.commitWalls([[a, b], [b, c], [d, c], [a, d]], 0, [a, b, c, d]);
        this.resetDraft();
        return;
      }
      case "land":
      case "zone": {
        if (s.areaShape === "rect") {
          if (Math.abs(p.x - last.x) < 100 || Math.abs(p.y - last.y) < 100) return;
          const b = boxOf([last, p]);
          this.commitArea([{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }]);
          return;
        }
        if (pts.length > 2 && dist(p, pts[0]) < this.reach) this.commitArea(pts);
        else this.draft = { pts: [...pts, p], refs: [] };
        return;
      }
      case "line":
        if (pts.length > 2 && dist(p, pts[0]) < this.reach) {
          this.commitLine(pts, true);
          return;
        }
        this.draft = { pts: [...pts, p], refs: [] };
        return;
      case "measure":
        this.measured = [last, p];
        this.resetDraft();
        return;
      case "dimension":
        if (pts.length === 1) {
          this.draft = { pts: [last, p], refs: [...refs, ref] };
          return;
        }
        this.commitDimension(this.cursor ?? p);
    }
  }

  private commitArea(pts: Pt[]) {
    const s = useStudio.getState();
    this.resetDraft();
    if (Math.abs(signedArea(pts)) < 10_000) {
      s.toast(this.tr("That area is too small"));
      return;
    }
    if (s.tool === "land") {
      s.commit((p) => putLand(p, pts));
      const home = useStudio.getState().project.floors.find(landOn);
      if (!home) return;
      if (home.id !== s.floorId) s.openFloor(home.id);
      s.setTool("select");
      s.select([landOn(home)!.id]);
      return;
    }
    const zone = makeZone(pts, s.zoneCategory);
    s.edit((f) => ({ ...f, elements: [...f.elements, zone] }));
    s.setTool("select");
    s.select([zone.id]);
  }

  /** `outline` is the room being drawn. The rooms it creates take the chosen category. */
  private commitWalls(segments: [Pt, Pt][], bulge = 0, outline?: Pt[]) {
    const s = useStudio.getState();
    const { presetId: _preset, ...pen } = currentPen(s.project.settings);
    void _preset;
    const floor = currentFloor();
    const parts = bulge ? segments : segments.flatMap(([a, b]) => uncovered(floor, a, b));
    if (!parts.length) {
      s.toast(this.tr("A wall is already there"));
      return;
    }
    const walls = parts.map(([a, b]) => makeWall(a, b, { ...pen, bulge, height: floor.ceilingHeight }));
    s.edit((f) => {
      const next = { ...f, elements: [...f.elements, ...walls] };
      return outline && s.roomCategory !== "custom" ? nameNewRooms(f, next, outline, s.roomCategory) : next;
    });
  }

  private commitLine(pts: Pt[], closed: boolean) {
    const el = makeLine(pts, closed);
    const s = useStudio.getState();
    s.edit((f) => ({ ...f, elements: [...f.elements, el] }));
    this.resetDraft();
    s.setTool("select");
    s.select([el.id]);
  }

  private draftDimension(at: Pt): Dim | null {
    const { pts, refs } = this.draft;
    if (pts.length < 2) return null;
    const mode = useStudio.getState().dimMode;
    const [a, b] = pts;
    const dim = makeDim({ ...a, ref: refs[0] ?? null }, { ...b, ref: refs[1] ?? null }, 0, mode);
    const g = dimGeometry(dim);
    const step = 50;
    return { ...dim, offset: Math.round(dot(sub(at, a), g.n) / step) * step };
  }

  private commitDimension(at: Pt) {
    const dim = this.draftDimension(at);
    if (dim) useStudio.getState().edit((f) => ({ ...f, elements: [...f.elements, dim] }));
    this.resetDraft();
  }

  private placeItem(again: boolean) {
    const s = useStudio.getState();
    if (!s.placing || !this.cursor) return;
    const { item } = planItem(s.project, currentFloor(), s.placing, this.cursor, this.reach, s.placingRot, s.furnitureStyle);
    s.edit((f) => ({ ...f, elements: [...f.elements, item] }));
    if (again) return;
    s.setTool("select", { placing: null, placingRot: 0 });
    s.select([item.id]);
  }

  private placeOpening(again: boolean) {
    const s = useStudio.getState();
    if (!this.cursor) return;
    const plan = planOpening(s.project, currentFloor(), s.openingStyle, this.cursor, this.px(26), this.hinge);
    if (!plan) {
      s.toast(this.tr("Point at a wall to place this"));
      return;
    }
    if (plan.problem) {
      s.toast(this.tr(plan.problem), "error");
      return;
    }
    s.edit((f) => ({ ...f, elements: [...f.elements, ...plan.openings] }));
    if (again) return;
    s.setTool("select");
    s.select(plan.openings.map((o) => o.id));
  }

  private resetDraft() {
    this.draft = { pts: [], refs: [] };
    this.typed = "";
    this.lines = [];
    this.snap = null;
  }

  /** Ends the current chain and keeps what is drawn so far. */
  private finish() {
    const { tool } = useStudio.getState();
    const { pts } = this.draft;
    if (tool === "line" && pts.length > 1) this.commitLine(pts, false);
    if ((tool === "land" || tool === "zone") && pts.length > 2) this.commitArea(pts);
    this.resetDraft();
    this.schedule();
  }

  /** Steps back once: the draft, then the tool, then the selection. */
  cancel() {
    const s = useStudio.getState();
    if (this.drag) this.abortDrag();
    else if (this.draft.pts.length || this.measured) {
      this.resetDraft();
      this.measured = null;
    } else if (s.tool !== "select") s.setTool("select", { placing: null, placingRot: 0 });
    else s.select([]);
    this.schedule();
  }

  /** Handles keys that belong to the active tool. Returns true when used. */
  key(e: KeyboardEvent): boolean {
    const s = useStudio.getState();
    if (e.type === "keyup") {
      if (e.code === "Space") {
        this.spaceDown = false;
        this.updateCursor();
      }
      return false;
    }
    if (e.code === "Space") {
      this.spaceDown = true;
      this.updateCursor();
      return true;
    }
    if (e.key === "Escape") {
      this.cancel();
      return true;
    }
    if (e.ctrlKey || e.metaKey) return false;
    if (s.tool === "item" && e.key.toLowerCase() === "r") {
      s.set({ placingRot: normDeg(s.placingRot + (e.shiftKey ? 15 : 90)) });
      this.schedule();
      return true;
    }
    if (s.tool === "opening" && ["f", "r"].includes(e.key.toLowerCase())) {
      this.hinge = this.hinge === "left" ? "right" : "left";
      this.schedule();
      return true;
    }
    if (!this.draft.pts.length) return false;
    if (e.key === "Enter") {
      if (this.typed) this.applyTyped();
      else this.finish();
      return true;
    }
    if (e.key === "Backspace") {
      if (this.typed) this.typed = this.typed.slice(0, -1);
      else if (s.tool === "wall" && this.draft.pts.length > 1) {
        s.undo();
        this.draft = { pts: this.draft.pts.slice(0, -1), refs: [] };
      } else if (this.draft.pts.length > 1) this.draft = { pts: this.draft.pts.slice(0, -1), refs: this.draft.refs.slice(0, -1) };
      this.schedule();
      return true;
    }
    const typing = ["wall", "room", "line", "arc", "land", "zone"].includes(s.tool) && (/^[\d.,'"x@-]$/.test(e.key) || (this.typed && /^[mcift]$/.test(e.key)));
    if (typing) {
      this.typed += e.key;
      this.schedule();
      return true;
    }
    return false;
  }

  /**
   * Exact input while drawing: "3500" is a length along the current direction,
   * "3500@45" sets the angle too, and "3500x2400" is an offset or room size.
   */
  private applyTyped() {
    const { pts } = this.draft;
    const from = pts[pts.length - 1];
    const toward = this.snap?.p ?? this.cursor ?? add(from, { x: 1, y: 0 });
    const [first, second] = this.typed.split(/[x@]/);
    const l = parseLength(first, this.unit);
    const { tool, areaShape } = useStudio.getState();
    const sized = tool === "room" || ((tool === "land" || tool === "zone") && areaShape === "rect");
    let p: Pt | null = null;
    if (this.typed.includes("x")) {
      const h = parseLength(second ?? "", this.unit);
      if (l !== null && h !== null) p = { x: from.x + l * (toward.x < from.x ? -1 : 1), y: from.y + h * (toward.y < from.y ? -1 : 1) };
    } else if (sized) {
      // A rectangle needs both sizes
    } else if (this.typed.includes("@")) {
      const deg = Number(second);
      if (l !== null && Number.isFinite(deg)) p = along(from, { x: Math.cos(deg * RAD), y: -Math.sin(deg * RAD) }, l);
    } else if (l !== null) {
      p = along(from, dist(from, toward) < 1 ? { x: 1, y: 0 } : unit(sub(toward, from)), l);
    }
    if (!p) {
      useStudio.getState().toast(
        this.tr("Enter a length such as {length} or a size such as {size}")
          .replace("{length}", editLength(3500, this.unit)).replace("{size}", `${editLength(3500, this.unit)}x${editLength(2400, this.unit)}`), "error");
      this.typed = "";
    } else this.addPoint(p);
    this.schedule();
  }

  /* ---------- Moving and reshaping ---------- */

  private beginMove(d: Extract<Drag, { k: "press" }>) {
    const s = useStudio.getState();
    const floor = currentFloor();
    if (!d.hit) {
      this.drag = { k: "box", start: d.start, now: d.start };
      return;
    }
    if (!s.selection.includes(d.hit.id)) {
      // Large areas lie under everything, so only a selected one moves with the pointer
      if (d.hit.type === "zone" || d.hit.type === "land") {
        this.drag = { k: "box", start: d.start, now: d.start };
        return;
      }
      s.select(withGroups(floor, [d.hit.id]));
    }
    let ids = editableIds(s.project, floor, useStudio.getState().selection);
    if (!ids.length) {
      this.drag = null;
      s.toast(this.tr("This object is locked"));
      return;
    }
    if (d.copy && d.hit.type !== "land") {
      const chosen = new Set(ids);
      const copies = cloneElements(floor.elements.filter((e) => chosen.has(e.id)), { x: 0, y: 0 }, floor);
      s.startDrag();
      // The copy and the move that follows are one undo step
      s.preview((f) => ({ ...f, elements: [...f.elements, ...copies] }));
      ids = copies.map((e) => e.id);
      useStudio.setState({ selection: ids });
      this.copies = copies;
    } else {
      this.copies = null;
      s.startDrag();
    }
    this.drag = { k: "move", start: d.start, ids };
  }
  private copies: El[] | null = null;

  private dragMove(d: Extract<Drag, { k: "move" }>, p: Pt, e: PointerEvent) {
    const s = useStudio.getState();
    const { base, project } = s;
    if (!base) return;
    const baseFloor = base.floors.find((f) => f.id === s.floorId)!;
    const floor = this.copies ? { ...baseFloor, elements: [...baseFloor.elements, ...this.copies] } : baseFloor;
    const moving = floor.elements.filter((x) => d.ids.includes(x.id));
    const { settings } = project;
    let delta = sub(p, d.start);
    if (e.shiftKey) delta = Math.abs(delta.x) > Math.abs(delta.y) ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
    this.lines = [];
    const apply = (fn: (f: typeof floor) => typeof floor) =>
      s.preview((f) => fn(this.copies ? { ...f, elements: [...f.elements, ...this.copies] } : f));

    const only = moving.length === 1 ? moving[0] : null;
    if (only?.type === "opening") {
      this.dragOpening(only, p, d.start, apply);
      return;
    }
    if (only?.type === "wall") {
      const axis = sub(only.b, only.a);
      const joined = wallsOf(floor).some((w) => w.id !== only.id && [w.a, w.b].some((q) => dist(q, only.a) < 2 || dist(q, only.b) < 2));
      if (joined && !e.altKey) {
        // Connected walls slide sideways, so their neighbours stay straight
        const n = unit(perp(axis));
        delta = mul(n, this.snapSlide(floor, only, n, dot(delta, n)));
      } else if (settings.snap.enabled) {
        const s1 = snapPoint(add(only.a, delta), { floor, settings, reach: this.reach, skip: new Set(d.ids), site: this.site(floor) });
        delta = sub(s1.p, only.a);
        this.lines = s1.lines;
      }
      apply((f) => moveElements(f, d.ids, delta));
      return;
    }
    const walls = moving.filter((x): x is Wall => x.type === "wall");
    if (walls.length) {
      if (settings.snap.enabled && settings.snap.grid) {
        const g = settings.gridSize;
        delta = { x: Math.round(delta.x / g) * g, y: Math.round(delta.y / g) * g };
      }
    } else {
      const corners = moving.flatMap((x) => elementPoints(floor, x));
      if (corners.length) {
        const snapped = snapBox(corners, delta, { floor, settings, reach: this.reach, skip: new Set(d.ids), site: this.site(floor) });
        delta = snapped.delta;
        this.lines = snapped.lines;
      }
    }
    apply((f) => moveElements(f, d.ids, delta));
  }

  /** Sideways travel of a wall, stopping level with other walls and the grid. */
  private snapSlide(floor: ReturnType<typeof currentFloor>, wall: Wall, n: Pt, travel: number): number {
    const { snap, gridSize } = useStudio.getState().project.settings;
    if (!snap.enabled) return travel;
    if (snap.walls) {
      let best = travel;
      let gap = this.reach;
      for (const w of wallsOf(floor)) {
        if (w.id === wall.id) continue;
        for (const q of [w.a, w.b]) {
          if (dist(q, wall.a) < 2 || dist(q, wall.b) < 2) continue;
          const at = dot(sub(q, wall.a), n);
          if (Math.abs(at - travel) < gap) {
            gap = Math.abs(at - travel);
            best = at;
            this.lines = [[q, along(q, perp(n), dot(sub(wall.a, q), perp(n)))]];
          }
        }
      }
      // Its line can also stop on the boundary, a setback line, or an outdoor area
      for (const { pts } of this.site(floor)) {
        pts.forEach((q, i) => {
          const r = pts[(i + 1) % pts.length];
          if (Math.abs(dot(unit(sub(r, q)), n)) > 0.01) return;
          const at = dot(sub(q, wall.a), n);
          if (Math.abs(at - travel) < gap) {
            gap = Math.abs(at - travel);
            best = at;
            this.lines = [[q, r]];
          }
        });
      }
      if (best !== travel) return best;
    }
    if (!snap.grid) return travel;
    const start = dot(wall.a, n);
    const straight = Math.abs(n.x) > 0.999 || Math.abs(n.y) > 0.999;
    return straight ? Math.round((start + travel) / gridSize) * gridSize - start : Math.round(travel / gridSize) * gridSize;
  }

  private dragOpening(o: Opening, p: Pt, start: Pt, apply: (fn: (f: ReturnType<typeof currentFloor>) => ReturnType<typeof currentFloor>) => void) {
    const { settings } = useStudio.getState().project;
    apply((f) => {
      const walls = wallsOf(f);
      const own = walls.find((w) => w.id === o.wallId);
      if (!own) return f;
      let target = own;
      let gap = axisOf(own).locate(p).d;
      if (gap > own.thickness / 2 + this.px(30)) {
        for (const w of walls) {
          const d = axisOf(w).locate(p).d;
          if (d < gap && d < w.thickness / 2 + this.px(20) && axisOf(w).length > o.width) {
            gap = d;
            target = w;
          }
        }
      }
      const grab = target === own ? axisOf(own).locate(start).s - o.t : 0;
      let t = axisOf(target).locate(p).s - grab;
      const length = axisOf(target).length;
      if (settings.snap.enabled) {
        const step = settings.gridSize;
        if (Math.abs(t - length / 2) < this.reach) t = length / 2;
        else if (settings.snap.grid) t = Math.round((t - o.width / 2) / step) * step + o.width / 2;
      }
      const margin = endMargin(o, target);
      t = clamp(t, margin + o.width / 2, Math.max(margin + o.width / 2, length - margin - o.width / 2));
      return patchElements(f, [o.id], (x) => (x.type === "opening" ? { ...x, wallId: target.id, t } : x));
    });
  }

  private dragHandle(d: Extract<Drag, { k: "handle" }>, p: Pt, e: PointerEvent) {
    const s = useStudio.getState();
    const base = s.base?.floors.find((f) => f.id === s.floorId);
    if (!base) return;
    const { settings } = s.project;
    const { snap, gridSize } = settings;
    this.lines = [];

    if (d.handle === "rotate") {
      let turn = angleOf(sub(p, d.centre)) - d.from;
      const el = d.id ? base.elements.find((x) => x.id === d.id) : undefined;
      const start = el && "rot" in el ? el.rot : 0;
      if (snap.enabled && !e.altKey) turn = Math.round((start + turn) / 15) * 15 - start;
      else turn = Math.round(turn);
      const ids = editableIds(s.project, base, s.selection);
      s.preview((f) => rotateElements(f, ids, turn, d.centre));
      return;
    }

    const el = base.elements.find((x) => x.id === d.id);
    if (!el) return;
    if (el.type === "wall") {
      if (d.handle === "bulge") {
        let bulge = bulgeThrough(el.a, el.b, p);
        if (snap.enabled) bulge = Math.abs(bulge) < this.px(8) ? 0 : Math.round(bulge / 25) * 25;
        s.preview((f) => patchElements(f, [el.id], (x) => ({ ...x, bulge }) as El));
        return;
      }
      const end = d.handle as "a" | "b";
      const moving = wallsOf(base).filter((w) => dist(w.a, el[end]) < 2 || dist(w.b, el[end]) < 2);
      const hit = snapPoint(p, {
        floor: base, settings, reach: this.reach, from: el[end === "a" ? "b" : "a"],
        ortho: e.shiftKey, skip: new Set(moving.map((w) => w.id)), site: this.site(base),
      });
      this.lines = hit.lines;
      s.preview((f) => moveWallEnd(f, el.id, end, hit.p, e.altKey));
      return;
    }
    if (el.type === "opening") {
      const wall = wallsOf(base).find((w) => w.id === el.wallId);
      if (!wall) return;
      const at = axisOf(wall).locate(p).s;
      const fixed = d.handle === "o0" ? el.t + el.width / 2 : el.t - el.width / 2;
      let width = Math.abs(at - fixed);
      if (snap.enabled) width = Math.round(width / 50) * 50;
      const margin = endMargin(el, wall);
      const room = d.handle === "o0" ? fixed - margin : axisOf(wall).length - margin - fixed;
      width = clamp(width, 200, Math.max(200, room));
      const t = d.handle === "o0" ? fixed - width / 2 : fixed + width / 2;
      s.preview((f) => patchElements(f, [el.id], (x) => ({ ...x, width, t }) as El));
      return;
    }
    if (el.type === "item") {
      s.preview((f) => patchElements(f, [el.id], () => this.resizeItem(el, d.handle, p, snap.enabled && !e.altKey ? Math.min(gridSize, 50) : 1, e.shiftKey)));
      return;
    }
    if (el.type === "dim") {
      if (d.handle === "offset") {
        const g = dimGeometry(el);
        const offset = Math.round(dot(sub(p, el.a), g.n) / 50) * 50;
        s.preview((f) => patchElements(f, [el.id], (x) => ({ ...x, offset }) as El));
        return;
      }
      const hit = snapPoint(p, { floor: base, settings, reach: this.reach, objects: true, skip: new Set([el.id]), site: this.site(base) });
      s.preview((f) => patchElements(f, [el.id], (x) => ({ ...x, [d.handle]: { ...hit.p, ref: hit.ref } }) as El));
      return;
    }
    if (el.type === "line") {
      const i = Number(d.handle.slice(1));
      const hit = snapPoint(p, { floor: base, settings, reach: this.reach, objects: true, site: this.site(base) });
      this.lines = hit.lines;
      s.preview((f) => patchElements(f, [el.id], (x) => (x.type === "line" ? { ...x, pts: x.pts.map((q, k) => (k === i ? hit.p : q)) } : x)));
      return;
    }
    if (el.type === "zone" || el.type === "land") {
      const i = Number(d.handle.slice(1));
      const n = el.pts.length;
      const input = { floor: base, settings, reach: this.reach, skip: new Set([el.id]), site: this.site(base) };
      let pts: Pt[];
      if (d.handle[0] === "s") {
        const [a, b] = [el.pts[i], el.pts[(i + 1) % n]];
        const out = unit(perp(sub(b, a)));
        const straight = Math.abs(out.x) > 0.999 || Math.abs(out.y) > 0.999;
        // Snapping the pointer moves a slanted side unevenly, so that uses plain steps
        const to = straight ? snapPoint(p, input) : null;
        this.lines = to?.lines ?? [];
        const travel = dot(sub(to?.p ?? p, a), out);
        pts = slideSide(el.pts, i, straight || !snap.enabled ? travel : Math.round(travel / 50) * 50);
      } else {
        const hit = snapPoint(p, { ...input, from: e.shiftKey ? el.pts[(i - 1 + n) % n] : null, ortho: e.shiftKey });
        this.lines = hit.lines;
        // A rectangle keeps its shape unless Alt is held
        const square = !e.altKey && rectangleOf(el.pts);
        if (square) {
          const far = el.pts[(i + 2) % n];
          const [u, v] = [unit(sub(el.pts[(i + 1) % n], el.pts[i])), unit(sub(el.pts[(i - 1 + n) % n], el.pts[i]))];
          const w = dot(sub(far, hit.p), u);
          const h = dot(sub(far, hit.p), v);
          if (Math.abs(w) < 50 || Math.abs(h) < 50) return;
          const at = [hit.p, along(hit.p, u, w), far, along(hit.p, v, h)];
          pts = el.pts.map((_, k) => at[(k - i + n) % n]);
        } else pts = el.pts.map((q, k) => (k === i ? hit.p : q));
      }
      if (Math.abs(signedArea(pts)) < 10_000 || signedArea(pts) * signedArea(el.pts) < 0) return;
      s.preview((f) => patchElements(f, [el.id], (x) => ({ ...x, pts }) as El));
    }
  }

  /** Resizes from a corner or side. The opposite one stays where it is. */
  private resizeItem(item: Item, handle: string, p: Pt, step: number, uniform: boolean): Item {
    const size = itemSize(item);
    const i = Number(handle[1]);
    const local = rotate(sub(p, item), -item.rot);
    // Side of the footprint the handle is on: corners run clockwise from the back left
    const sx = handle[0] === "c" ? (i === 0 || i === 3 ? -1 : 1) : i === 1 ? 1 : i === 3 ? -1 : 0;
    const sy = handle[0] === "c" ? (i < 2 ? -1 : 1) : i === 0 ? -1 : i === 2 ? 1 : 0;
    const fit = (v: number) => Math.max(20, Math.round(v / step) * step);
    let w = sx ? fit(local.x * sx + size.w / 2) : size.w;
    let h = sy ? fit(local.y * sy + size.d / 2) : size.d;
    if (uniform) {
      const k = sx && sy ? Math.max(w / size.w, h / size.d) : sx ? w / size.w : h / size.d;
      w = size.w * k;
      h = size.d * k;
    }
    const shift = rotate({ x: (sx * (w - size.w)) / 2, y: (sy * (h - size.d)) / 2 }, item.rot);
    return { ...item, x: item.x + shift.x, y: item.y + shift.y, w: w / item.scale, d: h / item.scale };
  }

  /* ---------- Guides ---------- */

  private guideAt(p: Pt) {
    const { project } = useStudio.getState();
    if (!project.settings.canvas.guides) return null;
    return currentFloor().guides.find((g) => Math.abs(p[g.axis] - g.pos) < this.px(4)) ?? null;
  }

  private dragGuide(d: Extract<Drag, { k: "guide" }>, p: Pt) {
    const { settings } = useStudio.getState().project;
    const raw = p[d.axis];
    const pos = settings.snap.enabled && settings.snap.grid ? Math.round(raw / settings.gridSize) * settings.gridSize : raw;
    this.drag = { ...d, pos };
    if (d.id) useStudio.getState().preview((f) => ({ ...f, guides: f.guides.map((g) => (g.id === d.id ? { ...g, pos } : g)) }));
  }

  /** A guide dropped back on the ruler is removed. */
  private dropGuide(d: Extract<Drag, { k: "guide" }>, at: Pt) {
    const s = useStudio.getState();
    const off = (d.axis === "x" ? at.x : at.y) < RULER;
    if (d.id) {
      if (off) s.preview((f) => ({ ...f, guides: f.guides.filter((g) => g.id !== d.id) }));
      s.endDrag();
    } else if (!off) s.edit((f) => ({ ...f, guides: [...f.guides, { id: uid(), axis: d.axis, pos: d.pos }] }));
  }

  /* ---------- Handles ---------- */

  private handles(): Handle[] {
    const s = useStudio.getState();
    if (s.tool !== "select" || !s.selection.length) return [];
    const floor = drawnFloor(s.project, currentFloor());
    const ids = editableIds(s.project, floor, s.selection);
    if (!ids.length) return [];
    if (ids.length > 1) {
      const b = selectionBox(floor, ids);
      if (isEmptyBox(b)) return [];
      return [{ kind: "rotate", p: { x: (b.x0 + b.x1) / 2, y: b.y0 - this.px(34) }, round: true }];
    }
    const el = floor.elements.find((e) => e.id === ids[0]);
    if (!el) return [];
    switch (el.type) {
      case "wall": {
        const axis = axisOf(el);
        const out: Handle[] = [{ kind: "a", p: el.a, round: true }, { kind: "b", p: el.b, round: true }];
        if (axis.length * this.cam.zoom > 60) out.push({ kind: "bulge", p: axis.at(axis.length / 2).p });
        return out;
      }
      case "opening": {
        const wall = wallsOf(floor).find((w) => w.id === el.wallId);
        if (!wall) return [];
        return [{ kind: "o0", p: bodyAt(wall, el.t - el.width / 2).p }, { kind: "o1", p: bodyAt(wall, el.t + el.width / 2).p }];
      }
      case "item": {
        const c = itemCorners(el);
        const { w, d } = itemSize(el);
        const top = mid(c[0], c[1]);
        const out: Handle[] = [{ kind: "rotate", p: along(top, unit(sub(top, el)), this.px(26)), round: true }];
        if (Math.min(w, d) * this.cam.zoom > 14) out.push(...c.map((p, i): Handle => ({ kind: `c${i}`, p })));
        if (w * this.cam.zoom > 46) out.push({ kind: "e0", p: top }, { kind: "e2", p: mid(c[2], c[3]) });
        if (d * this.cam.zoom > 46) out.push({ kind: "e1", p: mid(c[1], c[2]) }, { kind: "e3", p: mid(c[3], c[0]) });
        return out;
      }
      case "dim": {
        const g = dimGeometry(el);
        return [{ kind: "a", p: el.a, round: true }, { kind: "b", p: el.b, round: true }, { kind: "offset", p: mid(g.p, g.q) }];
      }
      case "line": return el.pts.map((p, i): Handle => ({ kind: `v${i}`, p, round: true }));
      case "zone":
      case "land": {
        const n = el.pts.length;
        const corners = el.pts.map((p, i): Handle => ({ kind: `v${i}`, p, round: true }));
        const sides = el.pts.flatMap((p, i): Handle[] => {
          const q = el.pts[(i + 1) % n];
          return dist(p, q) * this.cam.zoom > 46 ? [{ kind: `s${i}`, p: mid(p, q) }] : [];
        });
        return [...corners, ...sides];
      }
      case "note": {
        const c = elementPoints(floor, el);
        const top = mid(c[0], c[1]);
        return [{ kind: "rotate", p: along(top, unit(sub(top, el)), this.px(22)), round: true }];
      }
    }
  }

  private handleAt(p: Pt): Handle | null {
    const reach = this.px(HANDLE + 5);
    return this.handles().find((h) => dist(h.p, p) <= reach) ?? null;
  }

  /* ---------- Painting ---------- */

  private schedule = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.paint);
  };

  private paint = () => {
    this.frame = 0;
    if (this.dirtyBase) {
      this.dirtyBase = false;
      this.paintBase();
    }
    this.paintOverlay();
  };

  private paintBase() {
    const { project } = useStudio.getState();
    const { settings } = project;
    const { width, height } = useViewport.getState();
    const ctx = this.base;
    const cam = this.cam;
    const background = settings.canvas.background ?? this.paper;
    if (this.palette.paper !== background) this.palette = paletteFor(background);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    if (settings.canvas.grid) this.paintGrid(ctx, width, height, settings.gridSize);

    const floor = currentFloor();
    this.groups = buildPlan(project, floor, planOptions(project, this.tr));
    const view: Box = { x0: cam.x, y0: cam.y, x1: cam.x + width / cam.zoom, y1: cam.y + height / cam.zoom };
    drawGroups(ctx, this.groups, cam, view, { palette: this.palette });
    if (settings.canvas.rulers) this.paintRulers(ctx, width, height);
  }

  private paintGrid(ctx: CanvasRenderingContext2D, w: number, h: number, size: number) {
    const cam = this.cam;
    const levels = [size, size * 5, size * 10, size * 50, size * 100].filter((g) => g * cam.zoom >= 9).slice(0, 2);
    levels.forEach((g, i) => {
      ctx.strokeStyle = this.palette.faint;
      ctx.globalAlpha = i ? 0.5 : 0.24;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.ceil(cam.x / g) * g; (x - cam.x) * cam.zoom < w; x += g) {
        const sx = Math.round((x - cam.x) * cam.zoom) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
      }
      for (let y = Math.ceil(cam.y / g) * g; (y - cam.y) * cam.zoom < h; y += g) {
        const sy = Math.round((y - cam.y) * cam.zoom) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
      }
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  private paintRulers(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const cam = this.cam;
    const steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    const major = steps.find((s) => s * cam.zoom >= 62) ?? 100000;
    const minor = major / 5;
    ctx.fillStyle = this.palette.paper;
    ctx.fillRect(0, 0, w, RULER);
    ctx.fillRect(0, 0, RULER, h);
    ctx.strokeStyle = this.palette.faint;
    ctx.fillStyle = this.palette.soft;
    ctx.lineWidth = 1;
    ctx.font = `500 9.5px ${this.font}`;
    ctx.beginPath();
    ctx.moveTo(0, RULER - 0.5);
    ctx.lineTo(w, RULER - 0.5);
    ctx.moveTo(RULER - 0.5, 0);
    ctx.lineTo(RULER - 0.5, h);
    const text = (v: number) => formatLength(v, this.unit, false);
    for (let v = Math.floor(cam.x / minor) * minor; (v - cam.x) * cam.zoom < w; v += minor) {
      const x = Math.round((v - cam.x) * cam.zoom) + 0.5;
      if (x < RULER) continue;
      const big = Math.abs(v / major - Math.round(v / major)) < 1e-6;
      ctx.moveTo(x, RULER);
      ctx.lineTo(x, big ? 4 : RULER - 5);
      if (big) {
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text(v), x + 3, 9);
      }
    }
    for (let v = Math.floor(cam.y / minor) * minor; (v - cam.y) * cam.zoom < h; v += minor) {
      const y = Math.round((v - cam.y) * cam.zoom) + 0.5;
      if (y < RULER) continue;
      const big = Math.abs(v / major - Math.round(v / major)) < 1e-6;
      ctx.moveTo(RULER, y);
      ctx.lineTo(big ? 4 : RULER - 5, y);
      if (big) {
        ctx.save();
        ctx.translate(9, y - 3);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text(v), 0, 0);
        ctx.restore();
      }
    }
    ctx.stroke();
    ctx.fillStyle = this.palette.paper;
    ctx.fillRect(0, 0, RULER - 1, RULER - 1);
  }

  private paintOverlay() {
    const s = useStudio.getState();
    const { width, height } = useViewport.getState();
    const ctx = this.over;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const floor = drawnFloor(s.project, currentFloor());
    const { accent } = this.palette;

    if (s.project.settings.canvas.guides) {
      for (const g of floor.guides) this.paintGuide(g.axis, g.pos, 0.75);
    }
    if (this.drag?.k === "guide" && !this.drag.id) this.paintGuide(this.drag.axis, this.drag.pos, 1);

    if (this.hover && !s.selection.includes(this.hover) && !this.drag) {
      const el = floor.elements.find((e) => e.id === this.hover);
      if (el) this.outline(elementPoints(floor, el), el.type !== "line" && el.type !== "dim", accent, 1.5, 0.55);
    }
    const room = s.roomId ? roomFaces(shownFloor(s.project, currentFloor())).find((r) => r.room.id === s.roomId) : null;
    if (room) {
      ctx.globalAlpha = 0.09;
      this.trace([room.face.poly, ...room.face.holes], true);
      ctx.fillStyle = accent;
      ctx.fill("evenodd");
      ctx.globalAlpha = 1;
      this.outline(room.face.poly, true, accent, 2);
    }
    this.paintSelection(floor);

    for (const [a, b] of this.lines) this.stroke([a, b], accent, 1, [4, 4]);
    if (this.drag?.k === "box") {
      const box = boxOf([this.drag.start, this.drag.now]);
      const partial = this.drag.now.x < this.drag.start.x;
      const pts = [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }];
      this.trace([pts], true);
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.08;
      ctx.fill();
      ctx.globalAlpha = 1;
      this.stroke([...pts, pts[0]], accent, 1, partial ? [5, 4] : undefined);
    }
    this.paintTool(floor);
    if (this.measured) this.measureLine(this.measured[0], this.measured[1]);

    if (this.cursor && s.project.settings.canvas.rulers) {
      const c = this.screen(this.cursor);
      ctx.fillStyle = accent;
      ctx.fillRect(c.x - 0.5, 0, 1, RULER - 1);
      ctx.fillRect(0, c.y - 0.5, RULER - 1, 1);
    }
  }

  private paintSelection(floor: ReturnType<typeof currentFloor>) {
    const s = useStudio.getState();
    if (!s.selection.length) return;
    const { accent } = this.palette;
    const els = floor.elements.filter((e) => s.selection.includes(e.id));
    for (const el of els) this.outline(elementPoints(floor, el), el.type !== "line" && el.type !== "dim", accent, 1.75);

    if (els.length > 1) {
      const b = selectionBox(floor, s.selection);
      if (!isEmptyBox(b)) {
        const pts = [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
        this.stroke([...pts, pts[0]], accent, 1, [3, 3]);
        this.stroke([mid(pts[0], pts[1]), { x: (b.x0 + b.x1) / 2, y: b.y0 - this.px(34) }], accent, 1);
      }
    } else if (els.length === 1) this.paintFacts(floor, els[0]);

    const ctx = this.over;
    for (const h of this.handles()) {
      const p = this.screen(h.p);
      ctx.beginPath();
      if (h.round) ctx.arc(p.x, p.y, HANDLE, 0, Math.PI * 2);
      else ctx.rect(p.x - HANDLE + 0.5, p.y - HANDLE + 0.5, HANDLE * 2 - 1, HANDLE * 2 - 1);
      ctx.fillStyle = h.kind === "rotate" ? accent : this.palette.paper;
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  /** Live sizes and distances of the one selected object. */
  private paintFacts(floor: ReturnType<typeof currentFloor>, el: El) {
    const rotating = this.drag?.k === "handle" && this.drag.handle === "rotate";
    // The land already shows its sizes on the drawing
    if (el.type === "land" && el.showSizes) return;
    if (el.type === "zone" || el.type === "land") {
      const turn = Math.sign(signedArea(el.pts)) || 1;
      el.pts.forEach((a, i) => {
        const b = el.pts[(i + 1) % el.pts.length];
        const l = dist(a, b);
        if (l * this.cam.zoom < 40) return;
        this.tag(along(mid(a, b), unit(perp(sub(b, a))), -turn * this.px(20)), formatLength(l, this.unit));
      });
      return;
    }
    if (el.type === "wall") {
      const axis = axisOf(el);
      const { p, d } = bodyAt(el, axis.length / 2);
      const side = along(p, perp(d), -(el.thickness / 2 + this.px(18)));
      const deg = Math.round(normDeg(-angleOf(sub(el.b, el.a))) * 10) / 10;
      this.tag(side, `${formatLength(axis.length, this.unit)}  ${deg}°`);
      return;
    }
    if (el.type === "item") {
      if (rotating) {
        this.tag(el, `${Math.round(el.rot)}°`);
        return;
      }
      const c = itemCorners(el);
      const { w, d } = itemSize(el);
      for (const [a, b] of wallGaps(floor, c)) this.gap(a, b);
      const under = mid(c[2], c[3]);
      const right = mid(c[1], c[2]);
      this.tag(along(under, unit(sub(under, el)), this.px(16)), formatLength(w, this.unit));
      this.tag(along(right, unit(sub(right, el)), this.px(26)), formatLength(d, this.unit));
      return;
    }
    if (el.type === "opening") {
      const wall = wallsOf(floor).find((w) => w.id === el.wallId);
      if (!wall) return;
      const [s0, s1] = [el.t - el.width / 2, el.t + el.width / 2];
      const others = openingsOf(floor).filter((o) => o.wallId === wall.id && o.id !== el.id);
      const before = Math.max(0, ...others.map((o) => o.t + o.width / 2).filter((v) => v <= s0 + 1));
      const after = Math.min(axisOf(wall).length, ...others.map((o) => o.t - o.width / 2).filter((v) => v >= s1 - 1));
      const at = (v: number) => {
        const { p, d } = bodyAt(wall, v);
        return along(p, perp(d), -(wall.thickness / 2 + this.px(14)) * el.side);
      };
      if (s0 - before > 20) this.gap(at(before), at(s0));
      if (after - s1 > 20) this.gap(at(s1), at(after));
      this.tag(at(el.t), formatLength(el.width, this.unit));
    }
  }

  private paintTool(floor: ReturnType<typeof currentFloor>) {
    const s = useStudio.getState();
    const { accent } = this.palette;
    const ctx = this.over;
    const cam = this.cam;
    const { project } = s;

    if (s.tool === "item" && s.placing && this.cursor) {
      const { item, lines } = planItem(project, currentFloor(), s.placing, this.cursor, this.reach, s.placingRot, s.furnitureStyle);
      ctx.globalAlpha = 1;
      drawPrims(ctx, itemPrims(item), cam, { palette: this.palette });
      for (const [a, b] of lines) this.stroke([a, b], accent, 1, [4, 4]);
      for (const [a, b] of wallGaps(floor, itemCorners(item))) this.gap(a, b);
      this.outline(itemCorners(item), true, accent, 1.5);
      return;
    }
    if (s.tool === "opening" && this.cursor) {
      const plan = planOpening(project, currentFloor(), s.openingStyle, this.cursor, this.px(26), this.hinge);
      if (!plan) {
        const c = this.screen(this.cursor);
        this.tagAt({ x: c.x, y: c.y + 24 }, this.tr("Point at a wall"));
        return;
      }
      for (const o of plan.openings) {
        const wall = wallsOf(floor).find((w) => w.id === o.wallId);
        if (!wall) continue;
        const corners = openingCorners(wall, o);
        this.trace([corners], true);
        ctx.fillStyle = this.palette.paper;
        ctx.fill();
        drawPrims(ctx, openingPrims(wall, o), cam, { palette: this.palette });
        const color = plan.problem ? "#d92d20" : accent;
        this.outline(corners, true, color, 1.75);
        if (plan.problem) this.tag(o === plan.openings[0] ? mid(corners[0], corners[2]) : corners[0], this.tr(plan.problem), color);
        else {
          const at = (v: number) => {
            const { p, d } = bodyAt(wall, v);
            return along(p, perp(d), -(wall.thickness / 2 + this.px(14)) * o.side);
          };
          if (o.t - o.width / 2 > 20) this.gap(at(0), at(o.t - o.width / 2));
          if (axisOf(wall).length - o.t - o.width / 2 > 20) this.gap(at(o.t + o.width / 2), at(axisOf(wall).length));
        }
      }
      return;
    }
    if (s.tool === "split" && this.cursor && this.hover) {
      const wall = wallsOf(floor).find((w) => w.id === this.hover);
      if (wall) {
        const { p, d } = bodyAt(wall, axisOf(wall).locate(this.cursor).s);
        const n = mul(perp(d), wall.thickness / 2 + this.px(8));
        this.stroke([add(p, n), sub(p, n)], accent, 2.5);
      }
      return;
    }

    const p = this.snap?.p;
    if (!p || ["select", "pan"].includes(s.tool)) return;
    const { pts } = this.draft;
    const last = pts[pts.length - 1];

    if (last) {
      const pen = currentPen(project.settings);
      const ghost = (a: Pt, b: Pt, bulge = 0) => {
        if (dist(a, b) < 1) return;
        const wall = makeWall(a, b, project.settings.canvas.layout ? { thickness: 90, bulge } : { thickness: pen.thickness, align: pen.align, bulge });
        this.trace([wallCorners(wall)], true);
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.22;
        ctx.fill();
        ctx.globalAlpha = 1;
        this.outline(wallCorners(wall), true, accent, 1.25);
      };
      const length = (a: Pt, b: Pt) => {
        const deg = Math.round(normDeg(-angleOf(sub(b, a))) * 10) / 10;
        const at = along(mid(a, b), unit(perp(sub(b, a))), -(pen.thickness / 2 + this.px(20)));
        this.tag(at, this.typed ? `${this.typed}▏` : `${formatLength(dist(a, b), this.unit)}  ${deg}°`);
      };
      if (s.tool === "wall") {
        ghost(last, p);
        length(last, p);
      } else if (s.tool === "arc") {
        if (pts.length === 1) {
          ghost(last, p);
          length(last, p);
        } else {
          const bulge = bulgeThrough(pts[0], pts[1], p);
          ghost(pts[0], pts[1], bulge);
          this.tag(p, `R ${formatLength(Math.abs(bulge) < 1 ? 0 : dist(pts[0], pts[1]) ** 2 / (8 * Math.abs(bulge)) + Math.abs(bulge) / 2, this.unit)}`);
        }
      } else if (s.tool === "room") {
        const b = boxOf([last, p]);
        const c = [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
        c.forEach((q, i) => ghost(q, c[(i + 1) % 4]));
        const w = b.x1 - b.x0;
        const h = b.y1 - b.y0;
        const t = pen.align === "center" && !project.settings.canvas.layout ? pen.thickness : 0;
        this.tag({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, this.typed ? `${this.typed}▏` : `${formatLength(w, this.unit, false)} × ${formatLength(h, this.unit)}   ${formatArea(Math.max(0, w - t) * Math.max(0, h - t), this.unit)}`);
      } else if (s.tool === "land" || s.tool === "zone") {
        const rect = s.areaShape === "rect";
        const b = boxOf([last, p]);
        const shape = rect ? [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }] : [...pts, p];
        this.trace([shape], true);
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.14;
        ctx.fill();
        ctx.globalAlpha = 1;
        const area = formatArea(Math.abs(signedArea(shape)), this.unit);
        if (rect) {
          this.outline(shape, true, accent, 1.75);
          const size = `${formatLength(b.x1 - b.x0, this.unit, false)} × ${formatLength(b.y1 - b.y0, this.unit)}`;
          this.tag({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, this.typed ? `${this.typed}▏` : `${size}   ${area}`);
        } else {
          this.stroke([...pts, p], accent, 1.75);
          if (pts.length > 1) {
            this.stroke([p, pts[0]], accent, 1, [4, 4]);
            const c = this.screen(p);
            this.tagAt({ x: c.x, y: c.y + 26 }, area);
          }
          length(last, p);
        }
      } else if (s.tool === "line") {
        this.stroke([...pts, p], accent, 1.5);
        length(last, p);
      } else if (s.tool === "measure") this.measureLine(last, p);
      else if (s.tool === "dimension") {
        if (pts.length === 1) this.stroke([last, p], accent, 1, [4, 4]);
        else {
          const dim = this.draftDimension(this.cursor ?? p);
          if (dim) drawPrims(ctx, dimPrims(dim, this.unit), cam, { palette: { ...this.palette, dim: accent } });
        }
      }
    }
    this.marker(p, this.snap?.kind ?? "none");
  }

  /* ---------- Overlay helpers, in screen pixels ---------- */

  private trace(loops: Pt[][], closed: boolean) {
    const ctx = this.over;
    ctx.beginPath();
    for (const loop of loops) {
      loop.forEach((q, i) => {
        const p = this.screen(q);
        if (i) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      });
      if (closed) ctx.closePath();
    }
  }
  private outline(pts: Pt[], closed: boolean, color: string, lw: number, alpha = 1) {
    if (pts.length < 2) return;
    this.trace([pts], closed);
    const ctx = this.over;
    ctx.setLineDash([]);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  private stroke(pts: Pt[], color: string, lw: number, dash?: number[]) {
    this.trace([pts], false);
    const ctx = this.over;
    ctx.setLineDash(dash ?? []);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  private tag(p: Pt, text: string, color?: string) {
    this.tagAt(this.screen(p), text, color);
  }
  private tagAt(p: Pt, text: string, color = this.palette.accent) {
    const ctx = this.over;
    ctx.font = `600 11px ${this.font}`;
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(p.x - w / 2, p.y - 9.5, w, 19, 4);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, p.x, p.y + 0.5);
  }
  /** A thin distance line with its length. */
  private gap(a: Pt, b: Pt) {
    const l = dist(a, b);
    this.stroke([a, b], this.palette.accent, 1);
    if (l * this.cam.zoom < 26) return;
    const p = this.screen(mid(a, b));
    const ctx = this.over;
    const text = formatLength(l, this.unit, false);
    ctx.font = `500 10.5px ${this.font}`;
    const w = ctx.measureText(text).width + 6;
    ctx.fillStyle = this.palette.paper;
    ctx.fillRect(p.x - w / 2, p.y - 7, w, 14);
    ctx.fillStyle = this.palette.accent;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, p.x, p.y + 0.5);
  }
  private measureLine(a: Pt, b: Pt) {
    this.stroke([a, b], this.palette.accent, 1.75);
    this.marker(a, "corner");
    this.marker(b, "corner");
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    const detail = dx > 1 && dy > 1 ? `   Δx ${formatLength(dx, this.unit, false)}  Δy ${formatLength(dy, this.unit, false)}` : "";
    this.tag(mid(a, b), formatLength(dist(a, b), this.unit) + detail);
  }
  private marker(at: Pt, kind: Snap["kind"]) {
    const p = this.screen(at);
    const ctx = this.over;
    ctx.strokeStyle = this.palette.accent;
    ctx.fillStyle = this.palette.accent;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    if (kind === "corner" || kind === "object") ctx.rect(p.x - 5, p.y - 5, 10, 10);
    else if (kind === "middle") {
      ctx.moveTo(p.x, p.y - 6);
      ctx.lineTo(p.x + 6, p.y + 5);
      ctx.lineTo(p.x - 6, p.y + 5);
      ctx.closePath();
    } else if (kind === "wall") {
      ctx.moveTo(p.x - 5, p.y - 5);
      ctx.lineTo(p.x + 5, p.y + 5);
      ctx.moveTo(p.x + 5, p.y - 5);
      ctx.lineTo(p.x - 5, p.y + 5);
    } else {
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.stroke();
  }
  private paintGuide(axis: "x" | "y", pos: number, alpha: number) {
    const { width, height } = useViewport.getState();
    const ctx = this.over;
    const v = axis === "x" ? (pos - this.cam.x) * this.cam.zoom : (pos - this.cam.y) * this.cam.zoom;
    ctx.strokeStyle = "#0e8f8a";
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (axis === "x") {
      ctx.moveTo(v, 0);
      ctx.lineTo(v, height);
    } else {
      ctx.moveTo(0, v);
      ctx.lineTo(width, v);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

