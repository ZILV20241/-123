import React, { useEffect, useRef } from "react";
import { isSpeaking } from "./voice";

// All paths share the source portrait's coordinate space. The eyes, headset
// and mouth are independent of the spring chains and the eyelid clock.
export function Expression({ state }) {
  const face = useRef(null),
    lip = useRef(null),
    glint = useRef(null);
  useEffect(() => {
    let frame,
      last = 0,
      beat = 0,
      speaking = isSpeaking(),
      x = 0,
      y = 0,
      tx = 0,
      ty = 0,
      opening = 0;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    function draw(t) {
      frame = 0;
      if (document.hidden || reduced.matches) return;
      const k = Math.min(1, (t - last) / 85);
      last = t;
      x += (tx - x) * k;
      y += (ty - y) * k;
      glint.current.setAttribute("transform", "translate(" + x + " " + y + ")");
      const dt = (t - beat) * 0.001;
      const target = speaking
        ? (0.2 + 0.8 * Math.sin(dt * 13) ** 2) *
          (0.72 + 0.28 * Math.sin(dt * 5.23))
        : 0;
      opening += (target - opening) * Math.min(1, k * 2.4);
      lip.current.setAttribute(
        "transform",
        "rotate(-20 435 651) translate(0 " +
          651 * (1 - opening) +
          ") scale(1 " +
          opening +
          ")",
      );
      lip.current.style.opacity = String(Math.min(1, opening * 6));
      if (
        speaking ||
        opening > 0.01 ||
        Math.abs(x - tx) + Math.abs(y - ty) > 0.04
      )
        frame = requestAnimationFrame(draw);
    }
    function schedule() {
      if (reduced.matches || document.hidden) {
        lip.current.style.opacity = 0;
        glint.current.removeAttribute("transform");
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!frame) frame = requestAnimationFrame(draw);
    }
    function voice(e) {
      speaking = e.detail.speaking;
      beat = performance.now();
      schedule();
    }
    function look(e) {
      if (
        e.pointerType === "touch" ||
        !face.current?.clientWidth ||
        reduced.matches
      )
        return;
      const box = face.current.getBoundingClientRect();
      tx = 4 * Math.tanh((e.clientX - box.left - box.width * 0.36) / 230);
      ty = 3 * Math.tanh((e.clientY - box.top - box.height * 0.3) / 180);
      schedule();
    }
    function reset() {
      tx = ty = 0;
      schedule();
    }
    window.addEventListener("pointermove", look, { passive: true });
    document.addEventListener("pointerleave", reset);
    window.addEventListener("zero-voice", voice);
    reduced.addEventListener("change", schedule);
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", look);
      document.removeEventListener("pointerleave", reset);
      window.removeEventListener("zero-voice", voice);
      reduced.removeEventListener("change", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, []);
  const alert = /危机响应|高危|离线|风险/.test(state);
  const focus = /分析|聆听|采集/.test(state);
  return (
    <svg
      ref={face}
      className="zface"
      viewBox="0 0 1184 1776"
      aria-hidden="true"
    >
      <g ref={glint} className="zgaze">
        {[
          [347, 574],
          [502, 462],
        ].map(([x, y]) => (
          <g key={x} transform={"translate(" + x + " " + y + ") rotate(-24)"}>
            <ellipse rx="9" ry="11.5" fill="#380716" opacity=".67" />
            <ellipse rx="4" ry="6" fill="#0d0408" opacity=".87" />
            <circle cx="2.5" cy="-11" r="3.3" fill="#fff8eb" />
            <circle cx="-7" cy="8" r="1.8" fill="#ffcbbd" />
          </g>
        ))}
      </g>
      {(alert || focus) && (
        <g opacity={alert ? 0.83 : 0.58} fill="#1d0d13">
          <path
            d={
              alert
                ? "M375 470Q426 401 487 380Q441 388 375 470"
                : "M379 465Q420 406 469 389Q437 394 379 465"
            }
          />
          <path d="M267 541Q304 509 360 546Q301 500 267 541" />
        </g>
      )}
      <g ref={lip} style={{ opacity: 0 }}>
        <path
          d="M414 651 Q434 642 456 650 Q437 674 414 651"
          fill="#43131e"
          stroke="#32151a"
          strokeWidth="2"
        />
        <path d="M420 650 Q434 646 451 650 Q434 655 420 650" fill="#f9ded8" />
        <path d="M424 658 Q435 652 446 657 Q436 664 424 658" fill="#bf6a72" />
      </g>
      {state === "危机解除" && (
        <path
          d="M410 653 Q420 660 457 642 L461 636"
          stroke="#502831"
          strokeWidth="2"
          fill="none"
        />
      )}
    </svg>
  );
}
export function Projection({ rows, now, onClick }) {
  const bins = Array(12).fill(0);
  for (const p of rows) {
    const i = Math.floor((now - p.time) / 7200000);
    if (i >= 0 && i < 12) bins[11 - i]++;
  }
  const peak = Math.max(1, ...bins);
  return (
    <button
      className="zprojection"
      title="近 24 小时入库量 · 每柱两小时"
      aria-label="查看全屏汇报"
      onClick={onClick}
    >
      <svg viewBox="0 0 410 180" aria-hidden="true">
        <path
          d="M0 135H408 M0 95H408 M0 55H408"
          stroke="#fffb"
          strokeWidth="1"
          strokeDasharray="5 8"
        />
        {bins.map((v, i) => (
          <rect
            key={i}
            x={8 + i * 34}
            y={135 - (90 * v) / peak}
            height={Math.max(2, (90 * v) / peak)}
            width="17"
            fill={i === 11 ? "#fff" : "var(--red)"}
          />
        ))}
        <text x="4" y="32" fill="#fff" fontSize="33" fontWeight="700">
          24H　/　{rows.length}
        </text>
      </svg>
    </button>
  );
}
