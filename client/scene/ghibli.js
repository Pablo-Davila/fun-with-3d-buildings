import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, mix, floor, fract, fwidth, log2, exp2, max, luminance, smoothstep, sRGBTransferEOTF, sRGBTransferOETF } from 'three/tsl';

/*
 * Ghibli: cel shading in each surface's own colours. As in craftzdog's ghibli-style-shader
 * (github.com/craftzdog/ghibli-style-shader, MIT), how lit a surface is falls into a few flat
 * bands rather than a smooth gradient, and the shaded bands lean toward a cool colour.
 *
 * How lit a pixel is: the picture divided by its surface's own unlit colour (`albedo`). The
 * bands are whole steps of light, each STEP stops (halvings) below the last, so they divide
 * a dim scene as they do a bright one. The picture is rescaled to its band's light, keeping
 * the light's colour (a sunset's warmth), so each band is one flat colour per surface. Where
 * no surface is drawn (the sky's background) the picture shows as it is.
 */
const STEP = 1;                           // stops of light between bands
const SHADE = vec3(...new THREE.Color(0x7d8fc4).toArray());   // the cool colour shaded bands lean toward (linear)
const LIT = -1;                           // the band daylight leaves surfaces facing the sun in (the picture is darker than their colour)
const LEAN = .3;                          // how far each band below LIT leans toward it, at most 1

// shown: the picture as shown (sRGB); albedo: the scene pass's unlit surface colours (linear).
export function ghibliPainting(shown, { albedo }) {
  return Fn(() => {
    const picture = sRGBTransferEOTF(shown.rgb).toVar();
    const lit = max(luminance(picture), 1e-5).div(max(luminance(albedo.rgb), 1e-5)).toVar();
    // The nearest whole step, with the edge between two softened over a pixel so it doesn't stair-step.
    const steps = log2(lit).div(STEP).add(.5).toVar();
    const band = floor(steps).add(smoothstep(fwidth(steps).oneMinus(), 1, fract(steps))).toVar();
    const flat = picture.mul(exp2(band.mul(STEP)).div(lit));
    const cool = mix(vec3(1), SHADE.div(luminance(SHADE)), band.negate().add(LIT).mul(LEAN).clamp(0, 1));
    return vec4(sRGBTransferOETF(mix(picture, flat.mul(cool), albedo.a)), 1);
  })();
}
