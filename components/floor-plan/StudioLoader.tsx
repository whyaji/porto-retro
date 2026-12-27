"use client";

import dynamic from "next/dynamic";

/** The studio runs only in the browser: it needs a canvas, WebGL, and IndexedDB. */
export const StudioLoader = dynamic(() => import("./Studio"), {
  ssr: false,
  loading: () => (
    <div className="fp" data-theme="light" role="status">
      <p className="fp-scene-note">Denah Studio…</p>
    </div>
  ),
});
