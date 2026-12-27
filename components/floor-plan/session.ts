"use client";

import { useEffect } from "react";
import { makeProject } from "@/lib/floor-plan/model/factory";
import type { Project } from "@/lib/floor-plan/model/schema";
import { readCustomItems, readFavorites, restoreSession, saveDraft, saveProject } from "@/lib/floor-plan/io/storage";
import { useStudio } from "@/lib/floor-plan/store";
import { cut, flipSelection, hideSelection, nudge, rotateSelection, runCommand, toggleLock } from "./commands";
import { toggleLayout } from "./editing";
import type { Tr } from "./i18n";
import { fitPlan, fitSelection, live, useUi, zoomBy } from "./runtime";

const SAVE_AFTER = 800;
let timer = 0;
let warned = false;

export async function saveNow() {
  window.clearTimeout(timer);
  const { project, set, toast } = useStudio.getState();
  set({ save: "saving" });
  try {
    await saveProject(project);
    warned = false;
    // An edit made during the save has already queued the next one
    if (useStudio.getState().project === project) set({ save: "saved" });
  } catch {
    set({ save: "error" });
    if (!warned) toast("This browser could not store the project. Export a JSON file to keep your work.", "error");
    warned = true;
  }
}

/** Opens the last project, then keeps saving every change. */
export function useSession() {
  useEffect(() => {
    let dead = false;
    const s = useStudio.getState();
    s.set({ favorites: readFavorites(), customItems: readCustomItems() });
    restoreSession().catch(() => null).then((found) => {
      if (dead) return;
      if (found) {
        s.load(found.project);
        if (found.recovered) s.toast("Recovered your latest changes", "success");
      }
      s.set({ ready: true, ...(found ? {} : { dialog: "projects" }) });
      requestAnimationFrame(fitPlan);
    });

    const queue = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (useStudio.getState().base ? queue() : void saveNow()), SAVE_AFTER);
    };
    const stop = useStudio.subscribe((now, before) => {
      if (!now.ready || !before.ready || now.project === before.project) return;
      if (now.save !== "dirty") now.set({ save: "dirty" });
      queue();
    });
    const leave = () => {
      const { save, project, ready, base } = useStudio.getState();
      if (ready && save !== "saved") saveDraft(base ?? project);
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      dead = true;
      stop();
      leave();
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
}

/** Opens a project after storing the current one. */
export async function openProject(project: Project) {
  const s = useStudio.getState();
  if (s.save !== "saved") await saveNow();
  s.load(project);
  s.set({ dialog: null });
  requestAnimationFrame(fitPlan);
  await saveNow();
}

export const blankProject = (tr: Tr) => makeProject(tr("Untitled plan"), tr("Ground floor"));

/* ---------- Keyboard ---------- */

const TOOL_KEYS: Record<string, () => void> = {
  v: () => tool("select"), h: () => tool("pan"), w: () => tool("wall"), c: () => tool("arc"), b: () => tool("room"),
  k: () => tool("split"), m: () => tool("dimension"), j: () => tool("measure"), t: () => tool("note"), l: () => tool("line"),
  p: () => tool("land"), a: () => tool("zone"),
  d: () => pickOpening("door"), n: () => pickOpening("window"), o: () => openLibrary("objects"),
};

type Tool = Parameters<ReturnType<typeof useStudio.getState>["setTool"]>[0];

export function tool(id: Tool) {
  const s = useStudio.getState();
  // Drawing happens on the plan
  if (s.view === "3d" && id !== "select") s.set({ view: "split" });
  s.setTool(id);
  if (["wall", "arc", "room"].includes(id)) openLibrary("walls", false);
  if (id === "land" || id === "zone") openLibrary("land", false);
}

export function openLibrary(tab: NonNullable<ReturnType<typeof useUi.getState>["library"]>, force = true) {
  const ui = useUi.getState();
  if (force || ui.library) ui.set({ library: tab });
}

const last = { door: "single", window: "casement" };
export function pickOpening(kind: "door" | "window", style = last[kind], force = false) {
  last[kind] = style;
  useStudio.getState().setTool("opening", { openingStyle: style });
  openLibrary(kind === "door" ? "doors" : "windows", force);
}

export function useShortcuts() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const s = useStudio.getState();
      if (!s.ready || s.dialog || el.closest("input:not([type=range],[type=checkbox]), textarea, select, dialog, [role=dialog]")) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      // Space and Enter belong to a focused button
      if ((e.code === "Space" || e.key === "Enter") && el.closest("button, a, summary, input")) return;
      const ui = useUi.getState();
      if (e.key === "Escape" && ui.menu) return ui.set({ menu: null });
      if (s.view !== "3d" && live.editor?.key(e)) return e.preventDefault();

      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (mod) {
        if (key === "z") return run(e.shiftKey ? s.redo : s.undo);
        if (key === "y") return run(s.redo);
        if (key === "s") return run(() => void saveNow().then(() => {
          if (useStudio.getState().save === "saved") s.toast("Saved in this browser", "success");
        }));
        if (key === "a") return run(s.selectAll);
        if (key === "c" && !window.getSelection()?.toString()) return run(() => s.copy());
        if (key === "x") return run(cut);
        if (key === "v") return run(() => s.paste());
        if (key === "d") return run(s.duplicate);
        if (key === "g") return run(e.shiftKey ? s.ungroup : s.group);
        if (key === "l" && s.selection.length) return run(toggleLock);
        if (key === "h" && s.selection.length) return run(hideSelection);
        return;
      }
      if (e.altKey && !e.key.startsWith("Arrow")) return;
      if (e.key === "Escape") return run(() => (s.tool === "select" ? s.select([]) : s.setTool("select", { placing: null, placingRot: 0 })));
      if (e.key === "Delete" || e.key === "Backspace") return run(s.remove);
      if (e.key.startsWith("Arrow") && s.selection.length) {
        const step = e.altKey ? 1 : e.shiftKey ? s.project.settings.gridSize * 10 : s.project.settings.gridSize;
        const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
        return run(() => nudge(x * step, y * step));
      }
      if (e.key === "PageUp" || e.key === "PageDown") {
        const { floors } = s.project;
        const next = floors[floors.findIndex((f) => f.id === s.floorId) + (e.key === "PageUp" ? 1 : -1)];
        return next && run(() => s.openFloor(next.id));
      }
      if (e.key === "1") return run(() => s.set({ view: "2d" }));
      if (e.key === "2") return run(() => s.set({ view: "split" }));
      if (e.key === "3") return run(() => s.set({ view: "3d" }));
      if (e.key === "0") return run(fitPlan);
      if (e.key === "9") return run(fitSelection);
      if (e.key === "+" || e.key === "=") return run(() => zoomBy(1.25));
      if (e.key === "-") return run(() => zoomBy(0.8));
      if (e.key === "?") return run(() => s.set({ dialog: "shortcuts" }));
      if (key === "q") return run(toggleLayout);
      if (key === "g") return run(() => s.setView((x) => ({ ...x, snap: { ...x.snap, enabled: !x.snap.enabled } })));
      if (s.selection.length) {
        if (key === "r") return run(() => rotateSelection(e.shiftKey ? 15 : 90));
        if (key === "x" || key === "y") return run(() => flipSelection(key));
        if (key === "f") return run(() => runCommand(e.shiftKey ? "side" : "hinge"));
        if (e.key === "]") return run(() => runCommand("front"));
        if (e.key === "[") return run(() => runCommand("back"));
      }
      if (TOOL_KEYS[key] && !e.shiftKey) run(TOOL_KEYS[key]);
    };
    const up = (e: KeyboardEvent) => live.editor?.key(e);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
}
