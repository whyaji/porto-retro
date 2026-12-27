"use client";

import dynamic from "next/dynamic";
import { Suspense, useEffect } from "react";
import { useStudio, useViewport } from "@/lib/floor-plan/store";
import { CompassDial } from "./Compass";
import { ContextBar, ContextMenu } from "./ContextBar";
import { Library } from "./Library";
import { Panels } from "./Panels";
import { PlanCanvas } from "./PlanCanvas";
import { live, useUi } from "./runtime";
import { useSession, useShortcuts } from "./session";
import { StatusBar } from "./StatusBar";
import { ToolRail } from "./ToolRail";
import { TopBar } from "./TopBar";
import { Toasts, Tooltip } from "./ui";
import { View3D } from "./View3D";

const ProjectsDialog = dynamic(() => import("./dialogs/Projects").then((m) => m.ProjectsDialog));
const SettingsDialog = dynamic(() => import("./dialogs/Settings").then((m) => m.SettingsDialog));
const ExportDialog = dynamic(() => import("./dialogs/Export").then((m) => m.ExportDialog));
const ImportDialog = dynamic(() => import("./dialogs/Import").then((m) => m.ImportDialog));
const ShortcutsDialog = dynamic(() => import("./dialogs/Shortcuts").then((m) => m.ShortcutsDialog));
const CustomItemDialog = dynamic(() => import("./dialogs/CustomItem").then((m) => m.CustomItemDialog));

// Lets browser tests read the state. Not part of production builds.
if (process.env.NODE_ENV === "development") Object.assign(window, { __fp: { studio: useStudio, viewport: useViewport, ui: useUi, live } });

export default function Studio() {
  const view = useStudio((s) => s.view);
  const theme = useUi((s) => s.theme);
  const dialog = useStudio((s) => s.dialog);
  useSession();
  useShortcuts();

  // The page behind the studio must not scroll or bounce
  useEffect(() => {
    document.documentElement.classList.add("fp-open");
    return () => document.documentElement.classList.remove("fp-open");
  }, []);

  return (
    <div id="fp-root" className="fp" data-theme={theme}>
      <TopBar />
      <div className="fp-body">
        <ToolRail />
        <Library />
        <div className={`fp-stage is-${view}`}>
          {view !== "3d" && <div className="fp-pane"><PlanCanvas /><CompassDial /><ContextBar /></div>}
          {view !== "2d" && <div className="fp-pane"><View3D /></div>}
        </div>
        <Panels />
      </div>
      <StatusBar />
      <ContextMenu />
      {/* Its own boundary, so loading a dialog never hides the studio */}
      <Suspense fallback={null}><Dialogs /></Suspense>
      {!dialog && <Toasts />}
      <Tooltip />
    </div>
  );
}

function Dialogs() {
  const dialog = useStudio((s) => s.dialog);
  // A dialog that opens another one closes after the switch, so only clear its own name
  const close = () => {
    const s = useStudio.getState();
    if (s.dialog === dialog) s.set({ dialog: null });
  };
  switch (dialog) {
    case "projects": return <ProjectsDialog onClose={close} />;
    case "settings": return <SettingsDialog onClose={close} />;
    case "export": return <ExportDialog onClose={close} />;
    case "import": return <ImportDialog onClose={close} />;
    case "shortcuts": return <ShortcutsDialog onClose={close} />;
    case "custom-item": return <CustomItemDialog onClose={close} />;
    default: return null;
  }
}
