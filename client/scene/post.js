import * as THREE from 'three/webgpu';
import { pass, mrt, output, emissive, uniform, screenUV, smoothstep, vec2, vec3, vec4, dot, float, log, max, texture, uv, Fn, convertToTexture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { hashBlur } from 'three/addons/tsl/display/hashBlur.js';

/*
 * Finishing effects on three.js's render pipeline: glow around bright lights (bloom), the toy-world look
 * (tilt-shift: blur toward the top and bottom of the frame), a colour grade and a
 * vignette. Effects whose amount is near zero are left out of the pipeline. It also
 * meters the picture, as a camera does, for automatic exposure (stage.js).
 */
const METER_SIZE = 16, METER_TAPS = 4;  // the meter's grid, and samples per cell along each side
const METER_EVERY = .25;                // seconds between readings

export function createPost(renderer, scene, camera) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // Glow comes from the light surfaces give off (flames, bulbs, the moon, the sun),
  // rendered alongside the picture, so brightly lit things don't glow.
  scenePass.setMRT(mrt({ output, emissive }));
  const color = scenePass.getTextureNode('output'), light = scenePass.getTextureNode('emissive');
  const u = {
    miniature: uniform(0), tint: uniform(new THREE.Color(1, 1, 1)), darkness: uniform(0),
  };
  let glow = null, built = '';

  // The meter: the log of the picture's brightness (before exposure) averaged over a grid
  // of cells, read back a few times a second and weighted toward the middle of the frame.
  const meterTarget = new THREE.RenderTarget(METER_SIZE, METER_SIZE, { type: THREE.FloatType, depthBuffer: false });
  const meterMaterial = new THREE.NodeMaterial();
  meterMaterial.fragmentNode = Fn(() => {
    const sum = float(0).toVar();
    for (let i = 0; i < METER_TAPS; i++) for (let j = 0; j < METER_TAPS; j++) {
      const at = uv().add(vec2((i + .5) / METER_TAPS - .5, (j + .5) / METER_TAPS - .5).div(METER_SIZE));
      sum.addAssign(log(max(dot(texture(scenePass.getTexture('output'), at).rgb, vec3(.2126, .7152, .0722)), 1e-4)));
    }
    return vec4(sum.div(METER_TAPS * METER_TAPS), 0, 0, 1);
  })();
  const meterQuad = new THREE.QuadMesh(meterMaterial);
  const weights = Array.from({ length: METER_SIZE * METER_SIZE }, (_, i) => {
    const x = (i % METER_SIZE + .5) / METER_SIZE - .5, y = (Math.floor(i / METER_SIZE) + .5) / METER_SIZE - .5;
    return Math.exp(-(x * x + y * y) / (2 * .3 * .3));
  });
  const meter = { brightness: null, reading: false, last: -Infinity };
  function read(time) {
    if (meter.reading || time - meter.last < METER_EVERY) return;
    meter.reading = true;
    meter.last = time;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(meterTarget);
    meterQuad.render(renderer);
    renderer.setRenderTarget(previous);
    renderer.readRenderTargetPixelsAsync(meterTarget, 0, 0, METER_SIZE, METER_SIZE).then(pixels => {
      let sum = 0, total = 0;
      weights.forEach((w, i) => { sum += w * pixels[i * 4]; total += w; });
      meter.brightness = Math.exp(sum / total);
    }).finally(() => { meter.reading = false; });
  }


  function build(on) {
    let node = color;
    glow = null;
    if (on.glow) { glow = bloom(light, 0, .6, 0); node = node.add(glow); }
    // Tilt-shift: no blur across the middle band, more toward the top and bottom edges.
    if (on.miniature) node = hashBlur(convertToTexture(node), u.miniature.mul(.025).mul(smoothstep(.1, .5, screenUV.y.sub(.5).abs())), { repeats: 30 });
    node = vec4(node.rgb.mul(u.tint), 1);
    if (on.vignette) {
      // Darken toward the corners (the colour is still linear here: tone mapping comes after).
      const offset = screenUV.sub(.5);
      node = vec4(node.rgb.mul(dot(offset, offset).mul(u.darkness).oneMinus().max(0)), 1);
    }
    pipeline.outputNode = node;
    pipeline.needsUpdate = true;
  }

  return {
    setSize() {},  // the pipeline follows the renderer's size
    // The picture's metered brightness before exposure (null until the first reading).
    get brightness() { return meter.brightness; },
    // Bloom strength; miniature 0–1; grade colour; vignette 0–1; time in seconds.
    render({ bloom: strength, miniature, tint, darkEdges, time }) {
      const on = { glow: strength > .01, miniature: miniature > .01, vignette: darkEdges > .01 };
      const key = JSON.stringify(on);
      if (key !== built) { built = key; build(on); }
      if (glow) glow.strength.value = strength;
      u.miniature.value = miniature;
      u.tint.value.copy(tint);
      u.darkness.value = darkEdges * 1.4;
      pipeline.render();
      read(time);
    },
  };
}
