import type { Project } from "@/lib/floor-plan/model/schema";

/**
 * The open project is part of the address (?project=id), so every tab keeps
 * its own project through a refresh. The page itself stays static.
 */

const PATH = "/app/floor-plan";
const PARAM = "project";

export const projectUrl = (id: string) => `${PATH}?${PARAM}=${encodeURIComponent(id)}`;

export const projectInUrl = () => new URLSearchParams(window.location.search).get(PARAM);

/** Names the tab after the project and puts it in the address. "push" adds a step for the Back button. */
export function showInUrl(project: Pick<Project, "id" | "name"> | null, mode: "push" | "replace") {
  // A save can finish after the visitor has left for another page
  if (window.location.pathname !== PATH) return;
  document.title = project ? `${project.name} | Denah Studio` : "Denah Studio";
  const id = project?.id ?? null;
  if (projectInUrl() === id) return;
  const url = project ? projectUrl(project.id) : PATH;
  if (mode === "push" && projectInUrl()) window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}
