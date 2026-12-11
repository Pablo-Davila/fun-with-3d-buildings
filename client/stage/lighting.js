import * as THREE from 'three/webgpu';
import { Sky, generateStarCatalog } from '@pmndrs/sky';
import { SUN_LUX } from './effects.js';
import { turnBetween } from '../../shared/facing.js';

const PROP_LIGHTS = 4;
const SPOT_LUX = 3;
// The key light's azimuth for each direction, relative to the camera.
const LIGHT_AZIMUTH = { front: 0.45, side: Math.PI / 2, back: Math.PI, top: 0.64, unspecified: 0.64 };
// How bright the sky and its light are (@pmndrs/sky's default is 40): lower is a deeper blue and a softer
// sun.
const SKY_EXPOSURE = 24;
// Rayleigh scattering per km (red, green, blue). Far less red and green than Earth's (5.802e-3, 13.558e-3,
// 33.1e-3) gives a deep storybook blue; sunsets stay golden.
const SKY_RAYLEIGH = [0.8e-3, 5e-3, 35e-3];
// Least distance (metres) the sun's shadows reach each way round the stage, and their map's pixels across.
const SHADOW_REACH = 50,
  SHADOW_MAP = 2048;
const DARK = 1e-3; // a sun or moon this dim or dimmer lights nothing
const EXPOSURE = 0.87; // all light presets' exposure scaled by this
// Under a fully overcast sky: the share of the sun's light that gets through, and of the sky's own.
const OVERCAST_SUN = 0.25,
  OVERCAST_SKY = 0.4;
// The night sky's glow, and the share of it left under a fully overcast sky. @pmndrs/sky multiplies it by the
// moonlight's intensity, so it is divided by that where it is set.
const NIGHT_GLOW = 16.8,
  OVERCAST_GLOW = 0.15;
// Fog: metres seen in clear air and in the densest fog; the height (metres) high haze and ground mist thin
// over; ground mist's density per km (half-hides the ground 20 m off).
const FAR_SIGHT = 10000,
  NEAR_SIGHT = 12,
  HAZE_HEIGHT = 300,
  MIST_HEIGHT = 1.2,
  MIST = 35;
// Package defaults: 1, .7, 40, .75, .25, .25.
//   intensity          brightness at a sure stars answer
//   size               blur (pixels)
//   contrast           how much darker than the stars the sky must be before they show
//   magnitudeContrast  1 true to life; lower evens out bright and faint
//   twinkle            0–1, most near the horizon
//   milkyWay           off
const STARS = { intensity: 4, size: 1.5, contrast: 2, magnitudeContrast: 0.5, twinkle: 0.6, milkyWay: 0 };
// White stars spread evenly: the package crowds its faint stars along the Milky Way. STAR_TONE (0 warm, 1
// cool) is past cool because the sky's strong blue scattering yellows starlight.
const STAR_COUNT = 28000,
  STAR_TONE = 1.8;
function evenStars() {
  const catalog = generateStarCatalog({ count: STAR_COUNT }),
    direction = new THREE.Vector3();
  for (let i = 0; i < STAR_COUNT; i++) catalog.directions.set(direction.randomDirection().toArray(), i * 3);
  catalog.tones.fill(STAR_TONE);
  return catalog;
}
// Near black overhead, deep blue at the horizon (the package's #0b1836 and #243e67 are a bright navy).
const NIGHT_SKY = { zenith: '#020308', horizon: '#0a1428' };

/*
 * The sky (@pmndrs/sky) and every light. Each frame: `aim` sets the lights, then `drawSky` (once
 * the place is drawn) the sky, stars and fog, then `lightProps` the lights props give.
 * The number of lights never changes: adding or removing one rebuilds every material's shader.
 */
export function createLighting(renderer, scene) {
  const sky = new Sky(renderer, {
    exposure: SKY_EXPOSURE,
    atmosphere: { rayleighScattering: SKY_RAYLEIGH },
    sunDirection: { elevation: 50, azimuth: 0, raw: true },
  });
  sky.attach(scene, { background: false, environment: false });
  sky.compileAsync().catch(error => console.error('Could not prepare the sky', error));
  scene.environment = sky.environmentTexture;

  // The sun (key): takes its colour and strength from the sky; the light preset scales and tints it.
  const sunlight = sky.createSun({
    physical: true,
    castShadow: true,
    shadowMapSize: SHADOW_MAP,
    shadowNormalBias: 0.02,
    target: new THREE.Object3D(),
  });
  const key = sunlight.light;
  // The moon takes over at night, on the key's side: a bright night fill, and a directional light of 14
  // (`intensity` × `moonIntensity`) like a dim sun, under a dark sky. Off with no place.
  const moonlight = sky.createMoonlight({
    castShadow: true,
    intensity: 21,
    moonIntensity: 14 / 21,
    skyBrightness: NIGHT_GLOW / 21,
    moonlessFloor: 1,
  });
  moonlight.grade.updateKey(0, { fill: NIGHT_SKY });
  const MOONLIGHT = moonlight.intensity;
  // Carries only lightning: the sky lights the scene (the moonlight's fill at night).
  const fill = new THREE.HemisphereLight(0xdde8ff, 0x3a3328, 0.4);
  // On the main subject.
  const spot = new THREE.SpotLight(0xfff4e0, 0, 14, 0.32, 0.6, 1.5);
  // For switched-on props. Only the first, the brightest prop's, casts shadows, drawn while a prop lights it.
  const propLights = Array.from({ length: PROP_LIGHTS }, () => new THREE.PointLight(0xffffff, 0, 7, 2));
  propLights[0].castShadow = true;
  propLights[0].shadow.autoUpdate = false;
  propLights[0].shadow.mapSize.set(1024, 1024);
  propLights[0].shadow.normalBias = 0.02;
  sunlight.attach(scene);
  moonlight.attach(scene);
  moonlight.setIntensity(0);
  scene.add(key.target, fill, spot, spot.target, ...propLights);

  const starCatalog = evenStars();
  const showStars = intensity => sky.enableStars({ ...STARS, catalog: starCatalog, intensity });
  // What the sky was last drawn with: each change re-bakes it, so only visible ones are passed on.
  const drawn = { sun: NaN, azimuth: NaN, haze: NaN, disc: null, outdoors: false, stars: 0, fog: '', glow: NaN };
  const shadowBox = new THREE.Box3();
  let overcast = 0; // 0–1, outdoors only

  // Turns the sky's sun to the key light's side, as high as the time of day has it.
  function turnSun(elevation, azimuth) {
    if (
      Math.abs(elevation - drawn.sun) <= 0.1 &&
      Math.abs(turnBetween(THREE.MathUtils.degToRad(drawn.azimuth), azimuth)) <= 0.002
    )
      return;
    const degrees = THREE.MathUtils.radToDeg(azimuth);
    sky.setSunDirection({ elevation, azimuth: degrees, raw: true });
    // The moon lights from the same side and stands as high as the sun is low. Its azimuth is a compass
    // bearing: the sun's raw one, negated.
    moonlight.setDirection({ elevation: -elevation, azimuth: -degrees });
    drawn.sun = elevation;
    drawn.azimuth = degrees;
  }

  // Points the spotlight at a box, from above and the camera's side.
  function aimSpot(box, azimuth) {
    const middle = box.getCenter(new THREE.Vector3());
    spot.target.position.copy(middle);
    spot.position.copy(middle).add(new THREE.Vector3(Math.sin(azimuth) * 2, box.max.y + 4, Math.cos(azimuth) * 2));
  }

  // Ground mist lowers the fog onto the ground and thickens it there. No fog with no place.
  function setFog({ fog, mist }, baseHeight) {
    const sight = FAR_SIGHT * (NEAR_SIGHT / FAR_SIGHT) ** (fog ** 2);
    const next = {
      density: Math.max(3000 / sight, MIST * mist),
      heightFalloff: HAZE_HEIGHT * (MIST_HEIGHT / HAZE_HEIGHT) ** mist,
      baseHeight,
      maxOpacity: drawn.outdoors ? 1 : 0,
    };
    const signature = Object.values(next)
      .map(v => v.toFixed(3))
      .join();
    if (signature === drawn.fog) return;
    sky.setFog(next);
    drawn.fog = signature;
  }

  // As bright as the stars answer is sure; they come out through twilight by themselves. None with no place.
  function setStars(amount) {
    const stars = drawn.outdoors ? Math.round(amount * 100) / 100 : 0;
    if (stars === drawn.stars) return;
    if (!stars) sky.disableStars();
    else if (!drawn.stars) showStars(STARS.intensity * stars);
    else sky.setStarsIntensity(STARS.intensity * stars);
    drawn.stars = stars;
  }

  return {
    sky,
    sun: key,
    // The sky's lights, for what they shine on or through (water, clouds).
    get brightest() {
      const moon = moonlight.moon.light;
      return moon.intensity > key.intensity ? moon : key;
    },
    get directional() {
      return [key, moonlight.moon.light];
    },
    get nightFill() {
      return moonlight.ambient.light;
    },
    // The lights whose shadows are drawn now: the suns (sun, moon) and lamps that shine.
    get shadows() {
      const drawn = lights => lights.filter(light => light.castShadow && light.shadow.autoUpdate);
      return { suns: drawn([key, moonlight.moon.light]), lamps: drawn(propLights) };
    },
    // Compiles the stars with the scene's other shaders (`compile`), dark; puts them away unless a page wants
    // them by then.
    async prepareStars(compile) {
      await showStars(0);
      await compile();
      if (!drawn.stars) sky.disableStars();
    },
    /*
     * Sets the lights for what the stage shows: `center` and `size` of the cast, `focus` the main
     * subject's box, `azimuth` the camera's, `direction` the lighting answer, `now` the eased look.
     * Returns the share of the sky's light that the clouds let through.
     */
    aim({ now, direction, azimuth, center, size, focus }) {
      let x = 0,
        z = 0;
      for (const [name, w] of Object.entries(direction)) {
        x += w * Math.sin(LIGHT_AZIMUTH[name]);
        z += w * Math.cos(LIGHT_AZIMUTH[name]);
      }
      turnSun(now.skySun, azimuth + Math.atan2(x, z));
      const reach = Math.max(size * 0.6, SHADOW_REACH);
      key.target.position.copy(center);
      sunlight.setDistance(reach * 2);
      shadowBox.min.copy(center).subScalar(reach);
      shadowBox.max.copy(center).addScalar(reach);
      sunlight.fitShadowToBox(shadowBox);

      // A spotlight darkens the rest; clouds dim the sun and the sky's light.
      overcast = drawn.outdoors ? now.clouds : 0;
      const dim = (1 - 0.75 * now.spot) * (1 - (1 - OVERCAST_SUN) * overcast),
        skyLight = 1 - (1 - OVERCAST_SKY) * overcast;
      sunlight.setColor(now.key);
      sunlight.setIntensity((now.keyIntensity * dim + now.flash * 8) / SUN_LUX);
      fill.intensity = now.flash;
      if (focus) aimSpot(focus, azimuth);
      // As bright at the subject as a daylight key light, however high the spot hangs.
      spot.intensity = now.spot * SPOT_LUX * spot.position.distanceTo(spot.target.position) ** spot.decay;
      renderer.toneMappingExposure = EXPOSURE * now.exposure + now.flash * 0.5;
      scene.environmentIntensity = now.environment * (1 - 0.6 * now.spot) * skyLight;
      return skyLight;
    },
    // With a place (`outdoors`) the sky shows its sun, moon, stars and fog, which lies on `ground`.
    drawSky({ now, outdoors, ground, camera }) {
      if (outdoors !== drawn.outdoors) {
        moonlight.setIntensity(outdoors ? MOONLIGHT : 0);
        drawn.outdoors = outdoors;
      }
      if (outdoors) {
        if (!(Math.abs(now.skyHaze - drawn.haze) <= 0.02)) sky.setTurbidity((drawn.haze = now.skyHaze));
        const glow = (NIGHT_GLOW / MOONLIGHT) * (1 - (1 - OVERCAST_GLOW) * overcast);
        if (!(Math.abs(glow / drawn.glow - 1) <= 0.02)) moonlight.setSkyBrightness((drawn.glow = glow));
        moonlight.fitShadowToBox(shadowBox);
      }
      setFog(now, ground);
      setStars(now.stars);
      sky.update(camera);
      if (drawn.disc !== outdoors) sky.setSunDisc((drawn.disc = outdoors));
      // A light that doesn't shine casts no shadow, so its map isn't drawn.
      for (const light of [key, moonlight.moon.light]) light.shadow.autoUpdate = light.intensity > DARK;
      // @pmndrs/sky hides its night fill while dark, but the number of lights must stay the same.
      moonlight.ambient.light.visible = true;
    },
    // Gives the brightest light-giving subjects a pool light; the rest only glow. The first light's shadows
    // start just outside the flame or bulb, which would otherwise block it.
    lightProps(sources) {
      const lit = sources.filter(s => s.light > 0.01).sort((a, b) => b.light - a.light);
      propLights.forEach((light, i) => {
        const source = lit[i];
        light.intensity = source ? 6 * source.light * source.flicker : 0;
        if (i === 0) light.shadow.autoUpdate = !!source;
        if (!source) return;
        light.position.copy(source.position);
        light.color.copy(source.color);
        // Its shadow is as dark as its share of the light: a faint glow by day casts only a faint one (the
        // shadow catcher would otherwise show it as dark as the sun's).
        if (i === 0)
          light.shadow.intensity = light.intensity / (light.intensity + key.intensity + moonlight.moon.light.intensity);
        if (i === 0 && Math.abs(light.shadow.camera.near - Math.max(0.05, source.radius)) > 1e-3) {
          light.shadow.camera.near = Math.max(0.05, source.radius);
          light.shadow.camera.updateProjectionMatrix();
        }
      });
    },
  };
}
