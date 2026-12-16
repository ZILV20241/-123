import React, { useState, useEffect } from "react";

// Coordinates are in the original 1184 × 1776 illustration.
// The iris stays still under each lid. Both eyes share one animation clock.
export function Lids({ amount: t }) {
  const mix = (a, b) => +(a + (b - a) * t).toFixed(2);
  const curve = (a, b) => a.map((x, i) => mix(x, b[i])).join(" ");
  const l = mix(590, 597),
    r = mix(494, 495);
  const leftPath =
    "M293 " +
    l +
    " C" +
    curve([309, 549, 354, 545, 365, 579], [313, 622, 347, 594, 365, 580]);
  const rightPath =
    "M441 " +
    r +
    " C" +
    curve([451, 454, 508, 419, 538, 431], [471, 499, 528, 468, 541, 451]);
  const leftMask =
    "M293 " +
    l +
    " L288 588 Q294 563 307 557 Q342 532 361 561 L366 580 C" +
    curve([354, 545, 309, 549, 293, 590], [347, 594, 313, 622, 293, 597]) +
    "Z";
  const rightMask =
    "M441 " +
    r +
    " Q435 456 472 439 Q508 417 549 412 L544 452 L" +
    mix(538, 541) +
    " " +
    mix(431, 451) +
    " C" +
    curve([508, 419, 451, 454, 441, 494], [528, 468, 471, 499, 441, 495]) +
    "Z";
  const lower = Math.max(0, (t - 0.63) / 0.37);
  const base =
    "M295 594 Q318 " +
    (637 - 36 * lower) +
    " 366 580 L350 602 325 614Z M439 494 Q489 " +
    (525 - 34 * lower) +
    " 543 449 L534 476 475 503Z";
  return (
    <svg
      className="lids"
      viewBox="240 360 360 310"
      style={{
        left: "20.27027%",
        top: "20.27027%",
        width: "30.40541%",
        height: "17.45495%",
        overflow: "visible",
      }}
      aria-hidden="true"
      opacity={Math.min(1, t * 5)}
    >
      <defs>
        <linearGradient id="lidL" x1="0" y1="0" x2="1" y2=".55">
          <stop stopColor="#533239" />
          <stop offset=".5" stopColor="#a67d80" />
          <stop offset="1" stopColor="#c5a4aa" />
        </linearGradient>
        <linearGradient id="lidR" x1=".6" y1="0" x2=".87" y2=".88">
          <stop stopColor="#845659" />
          <stop offset=".45" stopColor="#b69296" />
          <stop offset="1" stopColor="#d1bfc2" />
        </linearGradient>
        <pattern
          id="dots"
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <circle cx="1" cy="1" r=".72" fill="#390516" opacity=".13" />
        </pattern>
        <filter id="edge" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>
      <g filter="url(#edge)">
        <path fill="url(#lidL)" stroke="#ac8589" strokeWidth="2" d={leftMask} />
        <path
          fill="url(#lidR)"
          stroke="#b38e93"
          strokeWidth="3"
          d={rightMask}
        />
      </g>
      <path fill="url(#lidL)" opacity=".53" d={leftMask} />
      <path fill="url(#lidR)" opacity=".53" d={rightMask} />
      <path fill="url(#dots)" d={leftMask + rightMask} />
      <g opacity={lower} filter="url(#edge)">
        <path fill="#bc9da2" stroke="#be9fa4" strokeWidth="4" d={base} />
      </g>
      <g fill="none" stroke="#614047" strokeWidth="1.4" opacity=".44">
        <path
          d={
            "M441 " +
            (465 + 21 * t) +
            " Q468 " +
            (430 + 47 * t) +
            " 530 " +
            (420 + 30 * t)
          }
        />
        <path
          d={
            "M299 " +
            (563 + 23 * t) +
            " Q333 " +
            (531 + 75 * t) +
            " 357 " +
            (556 + 17 * t)
          }
        />
      </g>
      <g fill="#120c10">
        <path
          d={
            leftPath +
            " C" +
            curve(
              [356, 532, 316, 535, 290, 580],
              [344, 588, 318, 609, 289, 591],
            ) +
            " L" +
            mix(285, 282) +
            " " +
            mix(586, 592) +
            " Z"
          }
        />
        <path
          d={
            rightPath +
            " L" +
            mix(558, 550) +
            " " +
            mix(411, 439) +
            " C" +
            curve(
              [507, 416, 452, 432, 441, 494],
              [507, 469, 486, 486, 441, 495],
            ) +
            "Z"
          }
        />
        <path
          d={
            "M" +
            mix(300, 305) +
            " " +
            mix(570, 601) +
            " l-17 " +
            mix(-1, -4) +
            " 14 8z M" +
            mix(297, 312) +
            " " +
            mix(574, 605) +
            " l-16 " +
            mix(4, 2) +
            " 19 1z"
          }
        />
        <path
          d={
            "M" +
            mix(521, 527) +
            " " +
            mix(425, 456) +
            " l22 -18 -9 17z M" +
            mix(531, 524) +
            " " +
            mix(427, 462) +
            " l16 -10 -14 14z"
          }
        />
      </g>
      <g fill="#0c0609" opacity={Math.max(0, (t - 0.94) / 0.06)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            d={
              "M" +
              (488 + i * 9) +
              " " +
              (482 - 5 * i) +
              " l-6 10 14 -12Z M" +
              (295 + i * 6) +
              " " +
              (596 + Math.sin(i / 1.7) * 7) +
              " l-5 8 11 -6Z"
            }
          />
        ))}
      </g>
    </svg>
  );
}

export function Eyelids({ opening }) {
  const [amount, set] = useState(0);
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame, timer;
    const smooth = (x) => x * x * (3 - 2 * x);
    function schedule() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      set(0);
      if (reduced.matches || document.hidden) return;
      timer = setTimeout(
        () => {
          const start = performance.now();
          function tick(now) {
            const ms = Math.max(0, now - start);
            if (ms >= 465) {
              schedule();
              return;
            }
            set(
              ms < 155
                ? smooth(ms / 155)
                : ms < 215
                  ? 1
                  : 1 - smooth((ms - 215) / 250),
            );
            frame = requestAnimationFrame(tick);
          }
          frame = requestAnimationFrame(tick);
        },
        4900 + Math.random() * 3450,
      );
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", schedule);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", schedule);
      reduced.removeEventListener("change", schedule);
    };
  }, []);
  const [boot, reveal] = useState(opening ? 1 : 0);
  useEffect(() => {
    if (!opening) {
      reveal(0);
      return;
    }
    let id;
    const start = performance.now();
    const animate = (now) => {
      const u = Math.min(1, Math.max(0, (now - start - 620) / 720));
      reveal(1 - u * u * (3 - 2 * u));
      if (u < 1) id = requestAnimationFrame(animate);
    };
    id = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(id);
  }, [opening]);
  if (opening && boot > 0) return <Lids amount={boot} />;
  return amount > 0 ? <Lids amount={amount} /> : null;
}
