// Guide curves in the original 1184 x 1776 portrait. Each lock has an anchored
// root, rest shape, base width, wind response and a side for the rim light.
// Keep the tips of the fringe clear of the eyelids and headset.
const guides = [
  // Loose outer locks, behind the bob.
  [[182, 390, 122, 553, 24, 566, 76, 651], 8, 1.08, -1],
  [[178, 412, 105, 575, 88, 611, 33, 591], 11, 1, -1],
  [[151, 506, 136, 608, 33, 727, 102, 737], 13, 1.16, -1],
  [[186, 525, 157, 656, 78, 736, 166, 792], 17, 1.04, -1],
  [[183, 570, 214, 712, 139, 773, 233, 848], 22, 1.04, -1],
  [[202, 589, 232, 689, 213, 799, 272, 833], 17, 0.8, -1],
  [[714, 202, 842, 306, 917, 246, 954, 359], 5, 0.95, 1],
  [[798, 275, 895, 371, 1017, 365, 957, 483], 12, 1.08, 1],
  [[846, 339, 865, 441, 1024, 497, 928, 576], 17, 1.06, 1],
  [[870, 402, 908, 483, 923, 608, 867, 638], 18, 0.97, 1],
  [[862, 448, 883, 520, 857, 646, 957, 591], 9, 0.92, 1],
  // Side locks with reflected light from the headset.
  [[191, 402, 149, 531, 203, 683, 299, 690], 22, 0.78, -1],
  [[213, 418, 171, 536, 250, 671, 332, 647], 13, 0.71, 1],
  [[621, 380, 669, 526, 607, 579, 541, 625], 18, 0.75, 1],
  [[605, 320, 647, 458, 582, 572, 506, 586], 22, 0.79, 1],
  [[585, 318, 608, 402, 558, 541, 503, 529], 11, 0.66, 1],
  // Shorter, stiffer bangs in front of the forehead.
  [[234, 337, 251, 454, 294, 512, 382, 538], 15, 0.46, -1],
  [[243, 332, 279, 454, 369, 564, 423, 515], 24, 0.56, -1],
  [[282, 311, 290, 410, 380, 523, 441, 513], 13, 0.48, 1],
  [[341, 257, 373, 325, 348, 423, 423, 467], 11, 0.42, -1],
  [[357, 260, 426, 381, 468, 412, 506, 407], 10, 0.35, 1],
  [[397, 233, 481, 306, 521, 396, 572, 420], 8, 0.35, 1],
];
const joints = 20;
const sample = (c, i, u) => {
  const v = 1 - u;
  return (
    v * v * v * c[i] +
    3 * u * v * v * c[i + 2] +
    3 * u * u * v * c[i + 4] +
    u * u * u * c[i + 6]
  );
};

export function makeHair() {
  return guides.map(([curve, width, response, rim], i) => {
    const chain = Array.from({ length: joints + 1 }, (_, j) => {
      const u = j / joints,
        x = sample(curve, 0, u),
        y = sample(curve, 1, u);
      return {
        x,
        y,
        dx: x - sample(curve, 0, Math.max(0, j - 1) / joints),
        dy: y - sample(curve, 1, Math.max(0, j - 1) / joints),
        angle: 0,
        velocity: 0,
      };
    });
    return { chain, width, response, rim, phase: i * 2.39 };
  });
}

// One torsional spring per segment. Integrate on a fixed clock so that the
// ends follow the roots even when rendering at a lower frame rate.
export function advanceHair(locks, time, dt) {
  const wind =
    0.65 * Math.sin(1.86 * time) +
    0.34 * Math.sin(2.97 * time + 0.9) +
    0.18 * Math.sin(0.74 * time + 0.42);
  for (const { chain, response, phase } of locks) {
    const force =
      response *
      (wind +
        0.18 * Math.sin(2.51 * time + phase) +
        0.07 * Math.sin(4.6 * time + phase));
    for (let j = 1; j < chain.length; j++) {
      const p = chain[j],
        parent = chain[j - 1],
        u = j / joints;
      const target = 0.32 * force * u + 0.34 * parent.angle;
      const stiffness = 17 - 8 * u * response;
      p.velocity +=
        ((target - p.angle) * stiffness * stiffness -
          1.68 * stiffness * p.velocity) *
        dt;
      p.angle += p.velocity * dt;
      const c = Math.cos(p.angle),
        s = Math.sin(p.angle);
      // Rotate the tangent, preserving the exact rest length of each segment.
      p.x = parent.x + p.dx * c + p.dy * s;
      p.y = parent.y + p.dy * c - p.dx * s;
    }
  }
}

function ribbon(ctx, chain, width, offset, spread, color) {
  ctx.beginPath();
  for (const side of [1, -1]) {
    for (let i = 0; i <= joints; i++) {
      const j = side === 1 ? i : joints - i;
      const p = chain[j];
      const u = j / joints;
      const distance =
        offset * p.taper + spread * u * u + side * width * p.taper * 0.5;
      const x = p.x + p.nx * distance,
        y = p.y + p.ny * distance;
      if (!i && side === 1) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

export function paintHair(ctx, locks) {
  for (const { chain, width: w, rim: r, response, phase } of locks) {
    for (let i = 0; i <= joints; i++) {
      const a = chain[Math.max(0, i - 1)],
        b = chain[Math.min(joints, i + 1)];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      chain[i].nx = (b.y - a.y) / length;
      chain[i].ny = (a.x - b.x) / length;
      const u = i / joints;
      chain[i].taper = Math.sin(Math.PI * u) ** 0.72 * (1.35 - u);
    }
    const shine = response < 0.7;
    const split = Math.sin(phase + chain[joints].angle * 3) * 8;
    // Secondary strands splay out in a gust. The contour, central shadow and
    // glints follow the same guide, so they stay registered as the tip turns.
    ribbon(ctx, chain, 1.5, -r * w * 0.85, -r * 14 + split, "#130d13d9");
    ribbon(ctx, chain, w * 0.26, r * w * 0.44, r * 6 + split, "#100b10ef");
    ribbon(ctx, chain, w, 0, 0, shine ? "#1c1419ed" : "#0e0b10fa");
    ribbon(
      ctx,
      chain,
      w * 0.54,
      -r * w * 0.12,
      0,
      shine ? "#37283094" : "#241b237a",
    );
    ribbon(
      ctx,
      chain,
      w * 0.075,
      r * w * 0.35,
      0,
      shine ? "#875b604a" : "#c63c4866",
    );
    ribbon(
      ctx,
      chain,
      1.4,
      r * w * 0.73,
      r * 16 + split,
      shine ? "#24151bcc" : "#170f15e8",
    );
    if (!shine)
      ribbon(ctx, chain, 0.94, r * w * 0.6, r * 10 + split, "#ff6a728c");
  }
}
