"use client";
/**
 * Starts at the top when one screen takes the place of another on the same page.
 * "Next" stands at the bottom, and without this the next screen opened halfway.
 */
import { useLayoutEffect, useRef } from "react";

export function useScrollTop(screen: string | number) {
  const shown = useRef(screen);
  useLayoutEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [screen]);
}
