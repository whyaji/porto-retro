"use client";

import React, { useEffect, useRef, useState } from "react";

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Fades content in as it scrolls into view. The styles live in globals.css
 * under [data-reveal].
 *
 * Content is visible by default and only hidden once the observer confirms it
 * sits below the viewport. Without JavaScript, in a background tab, or for a
 * crawler, the page is therefore complete instead of blank.
 *
 * Around a <section>, only its content fades. The section background stays put,
 * so scrolling never makes a full-width block of color pop in.
 */
export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className,
}) => {
  const [state, setState] = useState<"initial" | "hidden" | "revealed">(
    "initial"
  );
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const isBelowViewport =
          !entry.isIntersecting && entry.boundingClientRect.top > 0;
        if (isBelowViewport) {
          setState("hidden");
          return;
        }
        setState("revealed");
        observer.disconnect();
      },
      // Start slightly early, so content is already arriving when it is seen
      { rootMargin: "0px 0px 10% 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} data-reveal={state} className={className}>
      {children}
    </div>
  );
};
