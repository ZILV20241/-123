import React, { useRef, useEffect } from "react";
import { advanceHair, makeHair, paintHair } from "./hair";

export function Hair() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const limited = matchMedia("(prefers-reduced-motion: reduce)");
    const locks = makeHair();
    const step = 1 / 90;
    let visible = false,
      frame,
      last = 0,
      time = 0,
      debt = 0;
    const update = (stamp) => {
      frame = requestAnimationFrame(update);
      if (last && stamp - last < 30) return;
      debt += last ? Math.min(0.09, (stamp - last) / 1000) : step;
      last = stamp;
      while (debt >= step) {
        time += step;
        advanceHair(locks, time, step);
        debt -= step;
      }
      ctx.clearRect(0, 0, 1184, 700);
      ctx.save();
      ctx.translate(0, -200);
      paintHair(ctx, locks);
      ctx.restore();
    };
    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      if (limited.matches) {
        ctx.clearRect(0, 0, 1184, 700);
        return;
      }
      if (visible && !document.hidden) frame = requestAnimationFrame(update);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(canvas);
    limited.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      limited.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      width="1184"
      height="700"
      style={{
        position: "absolute",
        top: (200 / 1776) * 100 + "%",
        left: 0,
        width: "100%",
        height: "auto",
        pointerEvents: "none",
      }}
    />
  );
}
