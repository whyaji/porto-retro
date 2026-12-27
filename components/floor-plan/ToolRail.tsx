"use client";

import type { IconType } from "react-icons";
import {
  TbArmchair, TbDoor, TbHandStop, TbLine, TbMap2, TbPencil, TbPlant2, TbPointer, TbRuler2, TbRulerMeasure, TbSlice, TbSquare, TbTypography, TbVectorSpline, TbWindow,
} from "react-icons/tb";
import { openingType } from "@/lib/floor-plan/catalog/openings";
import { useStudio, type ToolId } from "@/lib/floor-plan/store";
import { useTr } from "./i18n";
import { useUi } from "./runtime";
import { openLibrary, pickOpening, tool } from "./session";
import { IconButton } from "./ui";

type Entry = { id: ToolId | "door" | "window" | "objects"; icon: IconType; name: string; keys: string };
const GROUPS: Entry[][] = [
  [{ id: "select", icon: TbPointer, name: "Select", keys: "V" }, { id: "pan", icon: TbHandStop, name: "Pan", keys: "H" }],
  [
    { id: "wall", icon: TbLine, name: "Draw walls", keys: "W" }, { id: "arc", icon: TbVectorSpline, name: "Curved wall", keys: "C" },
    { id: "room", icon: TbSquare, name: "Rectangular room", keys: "B" }, { id: "split", icon: TbSlice, name: "Split a wall", keys: "K" },
  ],
  [
    { id: "door", icon: TbDoor, name: "Doors", keys: "D" }, { id: "window", icon: TbWindow, name: "Windows", keys: "N" },
    { id: "objects", icon: TbArmchair, name: "Furniture and objects", keys: "O" },
  ],
  [{ id: "land", icon: TbMap2, name: "Draw the land", keys: "P" }, { id: "zone", icon: TbPlant2, name: "Draw an outdoor area", keys: "A" }],
  [
    { id: "dimension", icon: TbRulerMeasure, name: "Add a dimension", keys: "M" }, { id: "measure", icon: TbRuler2, name: "Measure a distance", keys: "J" },
    { id: "note", icon: TbTypography, name: "Text", keys: "T" }, { id: "line", icon: TbPencil, name: "Draw lines", keys: "L" },
  ],
];

export function ToolRail() {
  const tr = useTr();
  const active = useStudio((s) => s.tool);
  const style = useStudio((s) => s.openingStyle);
  const library = useUi((s) => s.library);

  const isOn = (id: Entry["id"]) => {
    if (id === "door" || id === "window") return active === "opening" && openingType(style).kind === id;
    if (id === "objects") return active === "item" || (active === "select" && library === "objects");
    return active === id;
  };
  const use = (id: Entry["id"]) => {
    if (id === "door" || id === "window") pickOpening(id, undefined, true);
    else if (id === "objects") {
      if (useUi.getState().library === "objects") useUi.getState().set({ library: null });
      else openLibrary("objects");
    } else tool(id);
  };

  return (
    <div className="fp-rail" role="toolbar" aria-label={tr("Tools")} aria-orientation="vertical">
      {GROUPS.map((group, i) => (
        <div key={i}>
          {group.map((t) => (
            <IconButton key={t.id} icon={t.icon} label={tr(t.name)} keys={t.keys} active={isOn(t.id)} onClick={() => use(t.id)} />
          ))}
        </div>
      ))}
    </div>
  );
}
