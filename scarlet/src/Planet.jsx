import React, { useRef, useState, useEffect } from "react";
import { geoEquirectangular, geoGraticule10, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import atlas from "world-atlas/land-110m.json";
import { by } from "./insights";
import Globe from "./Globe";
function Network({ rows, open, war }) {
  const models = by(rows, "model").slice(0, 6),
    issues = by(rows, "issue").slice(0, 6);
  const y = (n, i) => 230 + (i - (n - 1) / 2) * 67;
  return (
    <div className="orb orbit">
      <svg viewBox="0 0 520 480" role="img" aria-label="机型与问题的共现关系">
        {[72, 130, 183, 216].map((r, i) => (
          <circle
            key={r}
            cx="260"
            cy="230"
            r={r}
            fill="none"
            stroke="var(--red)"
            strokeOpacity=".24"
            strokeDasharray={i % 2 ? "3 8" : "1 2"}
          />
        ))}
        {models.map((m, i) =>
          issues.map((k, j) => {
            const list = m.list.filter((x) => x.issue === k.name);
            if (!list.length) return null;
            const negative = list.some((x) => x.tone === "负向");
            return (
              <path
                key={m.name + k.name}
                d={`M132 ${y(models.length, i)} C225 ${y(models.length, i)},295 ${y(issues.length, j)},388 ${y(issues.length, j)}`}
                fill="none"
                stroke={negative ? "var(--red)" : "#829ab5"}
                opacity={negative ? ".75" : ".35"}
                strokeWidth={Math.min(8, 1 + Math.log2(list.length))}
                onClick={() => war(m.name + " · " + k.name)}
              >
                <title>
                  {m.name} · {k.name}　{list.length} 条
                </title>
              </path>
            );
          }),
        )}
        {[models, issues].map((set, i) =>
          set.map((g, j) => (
            <g
              key={i + g.name}
              transform={`translate(${i ? 388 : 132},${y(set.length, j)})`}
              onClick={() => open("list", { title: g.name, list: g.list })}
            >
              <circle r="9" fill="var(--red)" opacity=".35" />
              <circle r="4" fill="#f9efee" />
              <text
                fill="#eef2ff"
                x={i ? 16 : -16}
                textAnchor={i ? "start" : "end"}
                dy="4"
                fontSize="14"
              >
                {g.name.slice(0, 12)}
              </text>
            </g>
          )),
        )}
        <text x="260" y="460" fill="#c4c9d3" fontSize="13" textAnchor="middle">
          机型　/　问题共现　·　{rows.length} 条
        </text>
      </svg>
      <small>线宽表示提及量，主题色表示包含负面内容</small>
    </div>
  );
}
function Surface({ rows, open, failed }) {
  const ref = useRef(null),
    stop = useRef(matchMedia("(prefers-reduced-motion: reduce)").matches),
    [paused, set] = useState(stop.current);
  const handler = useRef(open);
  handler.current = open;
  useEffect(() => {
    const canvas = ref.current;
    let disposed = false,
      clean = () => {};
    async function mount() {
      if (!canvas.getContext("webgl2", { alpha: true, antialias: true }))
        return failed();
      const {
        AdditiveBlending,
        BackSide,
        BufferGeometry,
        CanvasTexture,
        Color,
        Group,
        Line,
        LineBasicMaterial,
        Mesh,
        MeshBasicMaterial,
        PerspectiveCamera,
        Raycaster,
        SRGBColorSpace,
        Scene,
        ShaderMaterial,
        SphereGeometry,
        Vector3,
        WebGLRenderer,
      } = await import("three");
      if (disposed) return;
      const renderer = new WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
      });
      const scene = new Scene(),
        camera = new PerspectiveCamera(40, 1, 0.01, 100);
      camera.position.z = 3.3;
      const globe = new Group();
      scene.add(globe);
      renderer.setSize(
        window.innerWidth > 2400 ? 1400 : 900,
        window.innerWidth > 2400 ? 1400 : 900,
        false,
      );
      const accent = getComputedStyle(document.documentElement)
        .getPropertyValue("--red")
        .trim();
      const map = document.createElement("canvas");
      map.width = 2048;
      map.height = 1024;
      const c = map.getContext("2d"),
        proj = geoEquirectangular()
          .scale(2048 / (2 * Math.PI))
          .translate([1024, 512]);
      const path = geoPath(proj, c);
      c.fillStyle = "#080e19";
      c.fillRect(0, 0, 2048, 1024);
      c.beginPath();
      path(feature(atlas, atlas.objects.land));
      c.fillStyle = "#1e2b3e";
      c.fill();
      c.strokeStyle = accent;
      c.lineWidth = 1.3;
      c.stroke();
      c.beginPath();
      path(geoGraticule10());
      c.strokeStyle = "#678fb844";
      c.lineWidth = 1;
      c.stroke();
      const texture = new CanvasTexture(map);
      texture.colorSpace = SRGBColorSpace;
      const sphere = new Mesh(
        new SphereGeometry(1, 96, 64),
        new MeshBasicMaterial({ map: texture }),
      );
      globe.add(sphere);
      const rim = new Mesh(
        new SphereGeometry(1.065, 96, 64),
        new ShaderMaterial({
          transparent: true,
          side: BackSide,
          depthWrite: false,
          blending: AdditiveBlending,
          uniforms: { tint: { value: new Color(accent) } },
          vertexShader:
            "varying vec3 n; varying vec3 view;void main(){vec4 p=modelViewMatrix*vec4(position,1.);view=normalize(-p.xyz);n=normalMatrix*normal;gl_Position=projectionMatrix*p;}",
          fragmentShader:
            "varying vec3 n; varying vec3 view;uniform vec3 tint;void main(){float t=abs(dot(normalize(n),normalize(view)));gl_FragColor=vec4(tint,smoothstep(0.,.43,t)*.85);}",
        }),
      );
      globe.add(rim);
      const point = ([lon, lat]) =>
        new Vector3().setFromSphericalCoords(
          1.008,
          ((90 - lat) * Math.PI) / 180,
          (lon * Math.PI) / 180,
        );
      const clusters = new Map(),
        byId = new Map(rows.map((x) => [x.id, x]));
      rows.forEach((p) => {
        const k = p.geo.join(",");
        if (!clusters.has(k)) clusters.set(k, []);
        clusters.get(k).push(p);
      });
      const markers = [],
        flows = [];
      for (const list of Array.from(clusters.values())
        .sort((a, b) => b.length - a.length)
        .slice(0, 400)) {
        const color = list.some((x) => x.tone === "负向") ? accent : "#5fdcc9";
        const dot = new Mesh(
          new SphereGeometry(0.012 + Math.log(1 + list.length) * 0.003, 12, 8),
          new MeshBasicMaterial({ color }),
        );
        dot.position.copy(point(list[0].geo));
        dot.userData.list = list;
        globe.add(dot);
        markers.push(dot);
      }
      for (const p of rows.filter((x) => byId.has(x.parentId)).slice(0, 50)) {
        const a = point(byId.get(p.parentId).geo),
          b = point(p.geo);
        if (a.distanceTo(b) < 0.015) continue;
        const pts = Array.from({ length: 49 }, (_, i) =>
          a
            .clone()
            .lerp(b, i / 48)
            .normalize()
            .multiplyScalar(1.01 + 0.2 * Math.sin((i / 48) * Math.PI)),
        );
        const line = new Line(
          new BufferGeometry().setFromPoints(pts),
          new LineBasicMaterial({
            color: accent,
            transparent: true,
            opacity: 0.66,
          }),
        );
        const dot = new Mesh(
          new SphereGeometry(0.009, 8, 6),
          new MeshBasicMaterial({ color: 0xffffff }),
        );
        globe.add(line, dot);
        flows.push({ dot, pts });
      }
      const ray = new Raycaster();
      function pick(e) {
        const r = canvas.getBoundingClientRect();
        ray.setFromCamera(
          {
            x: ((e.clientX - r.left) / r.width) * 2 - 1,
            y: 1 - ((e.clientY - r.top) / r.height) * 2,
          },
          camera,
        );
        const hit = ray.intersectObjects([...markers, sphere])[0]?.object
          .userData.list;
        if (hit) handler.current("list", { title: "区域提及", list: hit });
      }
      canvas.addEventListener("click", pick);
      globe.rotation.order = "XYZ";
      globe.rotation.y = (-rows[0].geo[0] * Math.PI) / 180;
      globe.rotation.x = (rows[0].geo[1] * Math.PI) / 180;
      let prev = 0,
        elapsed = 0,
        frame;
      function draw(ms) {
        frame = requestAnimationFrame(draw);
        if (ms - prev < 40 || document.hidden || (prev && stop.current)) return;
        if (!stop.current) elapsed += Math.min(100, ms - prev);
        prev = ms;
        globe.rotation.y =
          (-rows[0].geo[0] * Math.PI) / 180 + 0.46 * Math.sin(elapsed / 12500);
        flows.forEach(({ dot, pts }, i) =>
          dot.position.copy(
            pts[(Math.floor(elapsed / 47) + i * 5) % pts.length],
          ),
        );
        renderer.render(scene, camera);
      }
      draw(100);
      clean = () => {
        cancelAnimationFrame(frame);
        canvas.removeEventListener("click", pick);
        texture.dispose();
        scene.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
        });
        renderer.dispose();
      };
    }
    mount().catch(() => {
      if (!disposed) failed();
    });
    return () => {
      disposed = true;
      clean();
    };
  }, [rows]);
  return (
    <div className="orb">
      <canvas ref={ref} aria-label="三维地域分布" />
      <div>
        <button
          className="text"
          onClick={() => {
            stop.current = !stop.current;
            set(stop.current);
          }}
        >
          {paused ? "旋转地球" : "暂停旋转"}
        </button>
        　{rows.length} 条有坐标 · 仅连接已关联内容
      </div>
    </div>
  );
}
export default function Planet({ ctx }) {
  const [fallback, fail] = useState(false),
    [graph, set] = useState(false);
  const rows = React.useMemo(
    () =>
      ctx.data.posts.filter(
        (p) => p.time > ctx.now - 86400000 && p.time <= ctx.now,
      ),
    [ctx.data.posts, ctx.now],
  );
  const geo = React.useMemo(() => rows.filter((x) => x.geo), [rows]);
  const links = graph || !geo.length;
  return (
    <div className="planethost">
      {links ? (
        <Network rows={rows} open={ctx.open} war={ctx.war} />
      ) : fallback ? (
        <Globe rows={geo} open={ctx.open} />
      ) : (
        <Surface rows={geo} open={ctx.open} failed={() => fail(true)} />
      )}
      {!!geo.length && (
        <button className="planetmode" onClick={() => set(!graph)}>
          {graph ? "地球" : "关系图"}
        </button>
      )}
    </div>
  );
}
