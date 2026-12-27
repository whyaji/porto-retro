"use client";

import { useEffect, useRef } from "react";
import { PlanEditor } from "@/lib/floor-plan/editor/controller";
import { useTr } from "./i18n";
import { fitPlan, isNarrow, live, useUi } from "./runtime";

export const PAPER = { light: "#fbfcfb", dark: "#18211e" };

export function PlanCanvas() {
  const tr = useTr();
  const theme = useUi((s) => s.theme);
  const host = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const editor = new PlanEditor(host.current!, base.current!, over.current!, (s) => s, {
      onContextMenu: (x, y) => useUi.getState().set({ menu: { x, y } }),
      onEditText: () => {
        useUi.getState().set({ panel: "properties", ...(isNarrow() ? { library: null } : {}) });
        requestAnimationFrame(() => {
          const box = document.getElementById("fp-note-text");
          if (box instanceof HTMLTextAreaElement) box.select();
        });
      },
    });
    live.editor = editor;
    fitPlan();
    return () => {
      editor.destroy();
      if (live.editor === editor) live.editor = null;
    };
  }, []);

  useEffect(() => {
    const font = getComputedStyle(host.current!).fontFamily;
    live.editor?.setTheme(PAPER[theme], font, tr);
    // Canvas text needs the web font to be ready
    void document.fonts.load(`600 12px ${font}`).then(() => live.editor?.refresh());
  }, [theme, tr]);

  return (
    <div ref={host} className="fp-canvas">
      <canvas ref={base} aria-hidden />
      <canvas ref={over} tabIndex={0} aria-label={tr("Floor plan drawing area")} />
    </div>
  );
}
