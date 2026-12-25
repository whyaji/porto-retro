import React, { ViewTransition } from "react";

/**
 * Transition types a <Link transitionTypes> can carry. Untyped links, such as
 * the menu, get the default soft fade because sibling pages have no direction.
 */
export const NAV_FORWARD = ["nav-forward"];
export const NAV_BACK = ["nav-back"];

const pageMotion = {
  "nav-forward": "nav-forward",
  "nav-back": "nav-back",
  default: "page",
};

/**
 * Animates a page in and out during navigation. Render it in each page.tsx,
 * not in a layout: layouts persist, so enter and exit would never fire there.
 */
export const PageTransition: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <ViewTransition enter={pageMotion} exit={pageMotion} default="none">
    {/* One element, so the page animates as a whole instead of per section */}
    <div className="w-full">{children}</div>
  </ViewTransition>
);
