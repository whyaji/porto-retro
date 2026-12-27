"use client";

import { colorOf, MATERIALS, TEXTURES, type Material } from "@/lib/floor-plan/catalog/materials";
import type { Finish } from "@/lib/floor-plan/model/schema";
import { useTr } from "./i18n";
import { ColorField, SelectField, SliderField } from "./ui";

/** Material, color, texture, sheen, and opacity of one surface. */
export function FinishFields({ value, use, opacity = true, onLive, onDone }: {
  value: Finish; use: Material["use"][number]; opacity?: boolean; onLive(f: Finish): void; onDone(): void;
}) {
  const tr = useTr();
  const now = (f: Partial<Finish>) => {
    onLive({ ...value, ...f });
    onDone();
  };
  const fits = MATERIALS.filter((m) => m.use.includes(use));
  const rest = MATERIALS.filter((m) => !m.use.includes(use));
  const option = (m: Material): [string, string] => [m.id, tr(m.name)];
  return (
    <>
      <SelectField
        label={tr("Material")} value={value.material} onChange={(material) => now({ material, color: null, texture: "auto" })}
        options={[...fits.map(option), { group: tr("Other materials"), options: rest.map(option) }]}
      />
      <ColorField
        label={tr("Color")} value={value.color} fallback={colorOf({ ...value, color: null })} resetLabel={tr("Use the material's color")}
        onLive={(color) => onLive({ ...value, color })} onDone={onDone} onReset={() => now({ color: null })}
      />
      <SelectField label={tr("Texture")} value={value.texture} onChange={(texture) => now({ texture })} options={TEXTURES.map(([id, name]) => [id, tr(name)])} />
      <SelectField
        label={tr("Sheen")} value={value.surface} onChange={(surface) => now({ surface: surface as Finish["surface"] })}
        options={[["auto", tr("Match material")], ["matte", tr("Matte")], ["satin", tr("Satin")], ["gloss", tr("Gloss")]]}
      />
      {opacity && (
        <SliderField label={tr("Opacity")} value={value.opacity} min={0.05} max={1} step={0.05} show={(v) => `${Math.round(v * 100)}%`} onLive={(v) => onLive({ ...value, opacity: v })} onDone={onDone} />
      )}
    </>
  );
}
