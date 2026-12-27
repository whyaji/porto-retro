"use client";

import { useState } from "react";
import { CATALOG, CATEGORIES, catalogItem, styledLook, type CatalogItem } from "@/lib/floor-plan/catalog/furniture";
import { writeCustomItems } from "@/lib/floor-plan/io/storage";
import { uid } from "@/lib/floor-plan/model/factory";
import { useStudio } from "@/lib/floor-plan/store";
import { FinishFields } from "../FinishFields";
import { useTr } from "../i18n";
import { ItemSymbol } from "../PlanSymbol";
import { useUi } from "../runtime";
import { ColorField, LengthField, Modal, SelectField, TextField } from "../ui";

/** A catalog entry with its own size and look, kept in this browser. */
export function CustomItemDialog({ onClose }: { onClose(): void }) {
  const tr = useTr();
  const style = useStudio((s) => s.furnitureStyle);
  const from = (id: string) => {
    const c = catalogItem(id)!;
    return { base: id, w: c.w, d: c.d, h: c.h, ...styledLook(c, style) };
  };
  const [name, setName] = useState("");
  const [form, setForm] = useState(() => from("object"));
  const put = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  const base = catalogItem(form.base)!;
  const item: CatalogItem = {
    ...base, id: "draft", name: name.trim() || tr(base.name), w: form.w, d: form.d, h: form.h, accent: form.accent, saved: { style, finish: form.finish, scale: 1 },
  };

  const save = () => {
    const s = useStudio.getState();
    const own = { ...item, id: `my-${uid()}` };
    const list = [own, ...s.customItems];
    s.set({ customItems: list, dialog: null });
    writeCustomItems(list);
    useUi.getState().set({ library: "objects" });
    s.setTool("item", { placing: own, placingRot: 0 });
  };

  return (
    <Modal title={tr("Create an object")} onClose={onClose} footer={<button type="button" className="fp-btn is-primary" onClick={save}><span>{tr("Save and place it")}</span></button>}>
      <div className="fp-custom">
        <div className="fp-custom-view"><ItemSymbol key={JSON.stringify(form)} item={{ ...item, id: JSON.stringify(form) }} style={style} /></div>
        <div className="fp-form">
          <TextField label={tr("Name")} value={name} placeholder={tr(base.name)} onCommit={setName} />
          <SelectField
            label={tr("Based on")} value={form.base} onChange={(id) => setForm(from(id))}
            options={CATEGORIES.map((c) => ({ group: tr(c.name), options: CATALOG.filter((i) => i.category === c.id).map((i): [string, string] => [i.id, tr(i.name)]) }))}
          />
          <LengthField label={tr("Width")} value={form.w} min={5} max={50000} step={50} onCommit={(w) => put({ w })} />
          <LengthField label={tr("Depth")} value={form.d} min={5} max={50000} step={50} onCommit={(d) => put({ d })} />
          <LengthField label={tr("Height")} value={form.h} min={1} max={30000} step={50} onCommit={(h) => put({ h })} />
          <FinishFields value={form.finish} use="object" onLive={(f) => put({ finish: f })} onDone={() => undefined} />
          <ColorField label={tr("Second color")} value={form.accent} fallback={form.accent} onLive={(accent) => put({ accent })} onDone={() => undefined} />
        </div>
      </div>
    </Modal>
  );
}
