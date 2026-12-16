import React, { useRef, useEffect, useState } from "react";
import { geoOrthographic, geoPath, geoGraticule10, geoDistance } from "d3-geo";
import { feature } from "topojson-client";
import world from "world-atlas/land-110m.json";
const land = feature(world, world.objects.land),
  grid = geoGraticule10();
export default function Globe({ rows, open }) {
  const canvas = useRef(),
    markers = useRef([]),
    center = useRef(106),
    [paused, pause] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const all = rows.filter((p) => p.geo?.length === 2);
  const source = new Map(all.map((p) => [p.id, p.geo]));
  const arcs = all.filter((p) => source.has(p.parentId));
  useEffect(() => {
    let raf,
      last = -1000;
    const el = canvas.current,
      c = el.getContext("2d"),
      projection = geoOrthographic()
        .translate([400, 400])
        .scale(348)
        .clipAngle(90);
    const path = geoPath(projection, c);
    const size = window.innerWidth > 2400 ? 1600 : 800;
    el.width = el.height = size;
    c.scale(size / 800, size / 800);
    const clusters = new Map();
    for (const p of all) {
      const k = p.geo.join(",");
      if (!clusters.has(k)) clusters.set(k, { geo: p.geo, list: [] });
      clusters.get(k).list.push(p);
    }
    const points = [...clusters.values()];
    function frame(ms) {
      if (!paused) raf = requestAnimationFrame(frame);
      if (ms - last < 55) return;
      last = ms;
      const angle = center.current;
      if (!paused) center.current += 0.085;
      projection.rotate([-angle, -25]);
      c.clearRect(0, 0, 800, 800);
      function draw(obj, fill, stroke, w) {
        c.beginPath();
        path(obj);
        if (fill) {
          c.fillStyle = fill;
          c.fill();
        }
        if (stroke) {
          c.lineWidth = w;
          c.strokeStyle = stroke;
          c.stroke();
        }
      }
      const light = c.createRadialGradient(335, 324, 10, 400, 400, 350);
      light.addColorStop(0, "#151923");
      light.addColorStop(0.9, "#11141d");
      light.addColorStop(1, "#50232e");
      draw({ type: "Sphere" }, light, "#ff626b", 1.4);
      draw(land, "#3d2731", "#bc5c68", 1.1);
      draw(grid, null, "#ffb8bc33", 0.8);
      c.setLineDash([3, 7]);
      c.beginPath();
      c.arc(400, 400, 370, 0, Math.PI * 2);
      c.strokeStyle = "#ff677caa";
      c.lineWidth = 4;
      c.stroke();
      c.setLineDash([]);
      c.setLineDash([7, 4]);
      c.lineDashOffset = -ms * 0.03;
      for (const p of arcs.slice(0, 200))
        draw(
          { type: "LineString", coordinates: [source.get(p.parentId), p.geo] },
          null,
          "#ff586bae",
          2.4,
        );
      c.setLineDash([]);
      markers.current = [];
      for (const point of points) {
        if (geoDistance([angle, 25], point.geo) > 1.563) continue;
        const [x, y] = projection(point.geo),
          size = Math.min(10, 3 + Math.sqrt(point.list.length));
        c.beginPath();
        c.arc(x, y, size + 3 + (ms % 2100) / 115, 0, Math.PI * 2);
        c.strokeStyle = "#ff485799";
        c.lineWidth = 1.8;
        c.stroke();
        c.shadowBlur = 20;
        c.shadowColor = "#ff1336";
        c.fillStyle = "#ff4258";
        c.beginPath();
        c.arc(x, y, size, 0, Math.PI * 2);
        c.fill();
        c.shadowBlur = 0;
        c.fillStyle = "#fff";
        c.beginPath();
        c.arc(x, y, 3, 0, Math.PI * 2);
        c.fill();
        markers.current.push({ ...point, x, y });
      }
    }
    frame(0);
    return () => cancelAnimationFrame(raf);
  }, [rows, paused]);
  return (
    <div className="orb">
      <canvas
        width="800"
        height="800"
        ref={canvas}
        onClick={(e) => {
          const r = canvas.current.getBoundingClientRect(),
            m = markers.current.find(
              (m) =>
                Math.hypot(
                  ((e.clientX - r.x) * 800) / r.width - m.x,
                  ((e.clientY - r.y) * 800) / r.height - m.y,
                ) < 16,
            );
          if (m) open("list", { title: "地域提及", list: m.list });
          else pause(!paused);
        }}
      />
      <div>
        <button className="text" onClick={() => pause(!paused)}>
          {paused ? "旋转地球" : "暂停旋转"}
        </button>
        　
        {all.length
          ? "有坐标 " + all.length + " 条 · 关联 " + arcs.length + " 条"
          : "未提供地域信息"}
      </div>
    </div>
  );
}
