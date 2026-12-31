"use client";
import { useLayoutEffect, useRef } from "react";
import { currencyExponent } from "@orbit/core/money";
import { homeMoney } from "./home-data";

const MS = 700;

/** An amount that counts up when it appears. Idea from CountUp, React Bits. Screen readers and reduced motion get the final text only. */
export function CountUp({ amount, currency }: { amount: bigint; currency: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const text = homeMoney(amount, currency);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.classList.remove("orbit-count-wait");
    // The last frame of an earlier amount may still stand here.
    el.textContent = text;
    if (amount === 0n || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const unit = 10n ** BigInt(currencyExponent(currency));
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, now - start) / MS);
      const part = BigInt(Math.round((1 - (1 - p) ** 3) * 1000));
      el.textContent = p < 1 ? homeMoney(((amount * part) / 1000n / unit) * unit, currency) : text;
      if (p < 1) frame = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(frame);
  }, [amount, currency, text]);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={ref} aria-hidden className="orbit-count-wait">
        {text}
      </span>
    </>
  );
}
