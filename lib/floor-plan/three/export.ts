import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { Floor, Project } from "../model/schema";
import { buildOptions, ModelBuilder } from "./builder";

/** Builds the model again without the live view, so it works from any tab. */
export async function exportModel(project: Project, floors: Floor[], binary: boolean): Promise<Blob> {
  const { settings } = project;
  const textures = settings.display.textures === "off" ? "off" : "low";
  const builder = new ModelBuilder(textures);
  try {
    const wanted = new Set(floors.map((f) => f.id));
    builder.sync(project, { ...buildOptions(settings), walls: "full", textures }, (f) => wanted.has(f.id));
    builder.root.name = project.name;
    builder.root.updateMatrixWorld(true);
    const data = await new GLTFExporter().parseAsync(builder.root, { binary, onlyVisible: true });
    return data instanceof ArrayBuffer
      ? new Blob([data], { type: "model/gltf-binary" })
      : new Blob([JSON.stringify(data)], { type: "model/gltf+json" });
  } finally {
    builder.dispose();
  }
}
