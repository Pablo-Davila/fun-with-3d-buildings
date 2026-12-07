import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec2, vec3, vec4, fract, floor, dot, mix, smoothstep, sin, exp, length, select, uv, positionGeometry, acesFilmicToneMapping } from 'three/tsl';

/*
 * The storybook's night sky: a full-screen quad drawn behind everything else, with a dusk
 * gradient, drifting clouds, aurora ribbons, twinkling stars and a warm glow behind the book.
 * The start screen (intro.js) shows it, and the page turn (turn.js) lies the book in front of it.
 */

// Value noise and fractal noise over 2D, for the clouds and aurora.
const hash2 = Fn(([q]) => {
  const p = fract(q.mul(vec2(123.34, 456.21))).toVar();
  p.addAssign(dot(p, p.add(45.32)));
  return fract(p.x.mul(p.y));
});
const noise = Fn(([p]) => {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
});
const fbm = p => {
  let v = float(0), a = .5, q = p;
  for (let i = 0; i < 5; i++) { v = v.add(noise(q).mul(a)); q = q.mul(2.03).add(vec2(1.7, 9.2)); a *= .5; }
  return v;
};

/*
 * Returns { mesh, time, opacity, resolution, center }: the quad and its uniforms (seconds; 0–1,
 * 0 showing what is behind it; the view's size; the book's place in the view, 0–1).
 * `exposure`: drawn into a frame that isn't tone-mapped, it tone-maps itself at this exposure
 * (as the renderer does the stage's), so it looks the same in both.
 */
export function createNightSky({ exposure } = {}) {
  const u = { time: uniform(0), opacity: uniform(1), resolution: uniform(new THREE.Vector2(1, 1)), center: uniform(new THREE.Vector2(.5, .5)) };
  const stars = (p, cells, density, seed) => {
    const g = p.mul(cells), id = floor(g), f = fract(g).sub(.5);
    const h = hash2(id.add(seed));
    const offset = vec2(hash2(id.add(3.1 + seed)), hash2(id.add(7.7 + seed))).sub(.5);
    const twinkle = sin(u.time.mul(h.mul(2.5).add(.8)).add(h.mul(40))).mul(.5).add(.5);
    const star = smoothstep(0, .14, length(f.sub(offset.mul(.6)))).oneMinus().mul(twinkle);
    return select(h.lessThan(1 - density), float(0), star);
  };
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.opacityNode = u.opacity;
  material.vertexNode = vec4(positionGeometry.xy, .9999, 1);
  const color = Fn(() => {
    const aspect = u.resolution.x.div(u.resolution.y);
    const st = uv(), p = vec2(st.x.mul(aspect), st.y);
    const col = mix(vec3(.50, .27, .50), vec3(.19, .12, .36), smoothstep(0, .5, st.y)).toVar();
    col.assign(mix(col, vec3(.04, .05, .15), smoothstep(.42, 1, st.y)));

    const t = u.time.mul(.02);
    const clouds = fbm(p.mul(3.2).sub(vec2(t.mul(2), t.mul(1.3))).add(fbm(p.mul(2).add(vec2(t.mul(3), t.negate())))));
    col.addAssign(vec3(.36, .18, .56).mul(smoothstep(.45, .9, clouds)).mul(.5));

    for (let i = 0; i < 3; i++) {
      const y = sin(p.x.mul(1.3).add(u.time.mul(.13)).add(i * 2)).mul(.05).add(.64 + i * .085)
        .add(fbm(vec2(p.x.mul(1.4).add(u.time.mul(.04)).add(i * 7), i)).sub(.5).mul(.06));
      const band = exp(st.y.sub(y).div(.03 + .018 * i).pow(2).negate());
      const shimmer = sin(p.x.mul(8).sub(u.time.mul(.7)).add(i * 3).add(clouds.mul(6))).mul(.45).add(.55);
      col.addAssign(mix(vec3(.25, .95, .78), vec3(.85, .45, .95), i / 2).mul(band).mul(shimmer).mul(.26));
    }

    const sky = smoothstep(.2, .65, st.y);
    col.addAssign(vec3(1, .95, .85).mul(stars(p, 70, .035, 0).add(stars(p, 140, .03, 11).mul(.7))).mul(sky));

    const r = length(p.sub(vec2(u.center.x.mul(aspect), u.center.y)));
    col.addAssign(vec3(1, .74, .42).mul(exp(r.mul(r).mul(-6))).mul(sin(u.time.mul(1.3)).mul(.05).add(.32)));
    col.mulAssign(mix(1, .62, smoothstep(.45, 1.15, length(st.sub(.5).mul(vec2(aspect, 1))))));
    return col;
  })();
  material.colorNode = exposure ? acesFilmicToneMapping(color, float(exposure)) : color;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, ...u };
}
