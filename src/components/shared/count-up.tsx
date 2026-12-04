"use client";

import { useEffect, useRef, useState } from "react";
import { formatAzn, formatNumber, toDecimal } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * Counts a figure up from zero when it first appears. Display only: intermediate frames use a
 * float, but the final frame prints the exact decimal string it was given. Screen readers get the
 * final value at once; reduced-motion users skip the animation.
 */
export function CountUp({
  value,
  format = "azn",
  decimals = 2,
  durationMs = 1100,
  className,
}: {
  value: string | number | null | undefined;
  format?: "azn" | "number" | "int";
  decimals?: number;
  durationMs?: number;
  className?: string;
}) {
  const exact = String(value ?? "0");
  const target = toDecimal(exact).toNumber();
  const render = (n: string) => (format === "azn" ? formatAzn(n) : format === "int" ? formatNumber(n, 0) : formatNumber(n, decimals));
  const finalText = render(exact);

  const [text, setText] = useState(() => render("0"));
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !Number.isFinite(target) || target === 0) {
      setText(finalText);
      return;
    }
    const start = performance.now();
    const places = format === "int" ? 0 : format === "azn" ? 2 : decimals;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 4); // easeOutQuart
      if (t < 1) {
        setText(render((target * eased).toFixed(places)));
        frame.current = requestAnimationFrame(tick);
      } else {
        setText(finalText);
      }
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exact, format, decimals, durationMs]);

  return (
    <span className={cn("tabular whitespace-nowrap", className)}>
      <span aria-hidden>{text}</span>
      <span className="sr-only">{finalText}</span>
    </span>
  );
}
