"use client";

import { useEffect } from "react";
import { makeProject } from "@/lib/floor-plan/model/factory";
import type { Project } from "@/lib/floor-plan/model/schema";
import { readCustomItems, readFavorites, readProject, restoreSession, saveDraft, saveProject } from "@/lib/floor-plan/io/storage";
import { useStudio } from "@/lib/floor-plan/store";
import { cut, flipSelection, hideSelection, nudge, rotateSelection, runCommand, toggleLock } from "./commands";
import { toggleLayout } from "./editing";
import type { Tr } from "./i18n";
import { projectInUrl, showInUrl } from "./address";
import { fitPlan, fitSelection, live, useUi, zoomBy } from "./runtime";

const SAVE_AFTER = 800;
const NOT_HERE = "This project is not saved in this browser. It was deleted, or made on another device.";
let timer = 0;
let warned = false;
/** The project as it was loaded, which needs no saving. */
let loaded: Project | null = null;
/** Tells other tabs about a save, so a tab with the same project never writes an old version over it. */
let tabs: BroadcastChannel | null = null;

function show(project: Project, floorId?: string) {
  window.clearTimeout(timer);
  loaded = project;
  useStudio.getState().load(project, floorId);
}

/** Resolves to whether the project is stored. */
export async function saveNow(): Promise<boolean> {
  window.clearTimeout(timer);
  const { project, set, toast } = useStudio.getState();
  set({ save: "saving" });
  try {
    await saveProject(project);
    warned = false;
    // An edit made during the save has already queued the next one
    const now = useStudio.getState().project;
    if (now === project) set({ save: "saved" });
    // A new plan gets its address with its first save. Any other address is changed by whoever opens the project.
    const id = projectInUrl();
    if (now.id === project.id && (!id || id === project.id)) showInUrl(project, "replace");
    tabs?.postMessage({ id: project.id, updatedAt: project.updatedAt });
    return true;
  } catch {
    set({ save: "error" });
    if (!warned) toast("This browser could not store the project. Export a JSON file to keep your work.", "error");
    warned = true;
    return false;
  }
}

/** Follows the browser's Back and Forward buttons to another project. */
async function followUrl() {
  const id = projectInUrl();
  const s = useStudio.getState();
  if (!id || id === s.project.id) return;
  if (s.save !== "saved") await saveNow();
  const found = await readProject(id).catch(() => null);
  // Another step was taken while this one was loading
  if (projectInUrl() !== id) return;
  if (!found) {
    showInUrl(useStudio.getState().project, "replace");
    return s.toast(NOT_HERE, "error");
  }
  show(found.project);
  s.set({ dialog: null });
  showInUrl(found.project, "replace");
  requestAnimationFrame(fitPlan);
}

/** Takes over a newer version saved in another tab, unless this tab has changes of its own. */
async function followTab({ data }: MessageEvent<{ id: string; updatedAt: number }>) {
  const { project, save, base } = useStudio.getState();
  if (data.id !== project.id || data.updatedAt <= project.updatedAt || save !== "saved" || base) return;
  const found = await readProject(data.id).catch(() => null);
  const now = useStudio.getState();
  if (!found || now.project !== project || now.base) return;
  show(found.project, now.floorId);
  showInUrl(found.project, "replace");
}

/** Opens the project in the address, or the last one, then keeps saving every change. */
export function useSession() {
  useEffect(() => {
    let dead = false;
    const s = useStudio.getState();
    s.set({ favorites: readFavorites(), customItems: readCustomItems() });
    const asked = projectInUrl();
    restoreSession(asked).catch(() => null).then((found) => {
      if (dead) return;
      if (found) {
        show(found.project);
        showInUrl(found.project, "replace");
        if (found.recovered) s.toast("Recovered your latest changes", "success");
      } else if (asked) {
        // Forget what an earlier visit left open, so the wrong plan is not shown for this address
        show(makeProject("Untitled plan"));
        showInUrl(null, "replace");
        s.toast(NOT_HERE, "error");
      }
      s.set({ ready: true, ...(found ? {} : { dialog: "projects" }) });
      requestAnimationFrame(fitPlan);
    });

    const queue = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (useStudio.getState().base ? queue() : void saveNow()), SAVE_AFTER);
    };
    const stop = useStudio.subscribe((now, before) => {
      if (!now.ready || !before.ready || now.project === before.project || now.project === loaded) return;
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
    const back = () => void followUrl();
    const channel = (tabs = new BroadcastChannel("patriaworks-floor-plan"));
    channel.onmessage = (e) => void followTab(e);
    window.addEventListener("popstate", back);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      dead = true;
      stop();
      leave();
      window.clearTimeout(timer);
      channel.close();
      tabs = null;
      window.removeEventListener("popstate", back);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
}

/** Opens a project after storing the current one. */
export async function openProject(project: Project) {
  const s = useStudio.getState();
  if (s.save !== "saved") await saveNow();
  show(project);
  s.set({ dialog: null });
  requestAnimationFrame(fitPlan);
  if (await saveNow() && useStudio.getState().project.id === project.id) showInUrl(project, "push");
}

/** Leaves an empty plan open. It is stored once something is drawn. */
export function closeProject(tr: Tr) {
  show(blankProject(tr));
  showInUrl(null, "replace");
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
