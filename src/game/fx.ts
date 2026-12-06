/**
 * Screen-wide looks: a slowly drifting light on the felt, and an optional retro
 * screen filter (soft scanlines, a hint of colour fringing, rounded dark corners).
 */
import Phaser from "phaser";
import { settings } from "./settings";

const CRT = "FilterOkeyCrt";

const CRT_FRAG = `
#pragma phaserTemplate(shaderName)
precision mediump float;
uniform sampler2D uMainSampler;
uniform float uTime;
uniform float uLines;
uniform vec2 uTexel;
varying vec2 outTexCoord;
void main () {
  vec2 uv = outTexCoord;
  vec2 c = uv - 0.5;
  // Colour fringing grows towards the edges.
  float fringe = 0.6 + dot(c, c) * 3.0;
  vec3 col;
  col.r = texture2D(uMainSampler, uv + vec2(uTexel.x * fringe, 0.0)).r;
  col.g = texture2D(uMainSampler, uv).g;
  col.b = texture2D(uMainSampler, uv - vec2(uTexel.x * fringe, 0.0)).b;
  // One soft scanline per game pixel row, slowly rolling.
  float s = sin((uv.y * uLines + uTime * 0.6) * 6.2831853);
  col *= 0.95 + 0.05 * s;
  // A faint bright band drifting down the screen.
  float band = smoothstep(0.08, 0.0, abs(fract(uv.y * 0.5 - uTime * 0.035) - 0.5));
  col += band * 0.018;
  // Vignette and rounded corners.
  vec2 q = abs(c) * 2.0;
  float corner = smoothstep(1.0, 0.985, length(max(q - vec2(0.9, 0.94), 0.0) / vec2(0.1, 0.06)) );
  float vig = 1.0 - dot(c, c) * 0.55;
  gl_FragColor = vec4(col * vig * corner, 1.0);
}
`;

/** The filter's settings, owned by a camera. */
class CrtController extends Phaser.Filters.Controller {
  time = 0;
  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, CRT);
  }
}

class CrtNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super(CRT, manager, undefined, CRT_FRAG);
  }
  setupUniforms(controller: CrtController, ctx: Phaser.Renderer.WebGL.DrawingContext) {
    const pm = this.programManager;
    const cam = controller.camera;
    pm.setUniform("uTime", controller.time);
    pm.setUniform("uLines", cam.height / cam.zoom);
    // Fringe measured in game pixels, so it looks the same at any resolution.
    pm.setUniform("uTexel", [cam.zoom / ctx.width, cam.zoom / ctx.height]);
  }
}

function webgl(game: Phaser.Game) {
  return game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer ? game.renderer : null;
}

/** Adds or removes the retro filter on a scene's camera to match the setting. */
export function applyCrt(scene: Phaser.Scene) {
  const r = webgl(scene.game);
  if (!r) return;
  if (!r.renderNodes.hasNode(CRT)) r.renderNodes.addNodeConstructor(CRT, CrtNode as never);
  const cam = scene.cameras.main;
  const list = cam.filters.external;
  const existing = list.getActive().find((f) => f instanceof CrtController) as CrtController | undefined;
  if (settings.crt && !existing) {
    const c = list.add(new CrtController(cam)) as CrtController;
    const tick = (t: number) => (c.time = t / 1000);
    scene.events.on("update", tick);
    scene.events.once("shutdown", () => scene.events.off("update", tick));
  } else if (!settings.crt && existing) list.remove(existing);
}

const AMBIENCE_FRAG = `
#pragma phaserTemplate(shaderName)
precision mediump float;
uniform float uTime;
uniform vec2 uSize;
varying vec2 outTexCoord;
void main () {
  vec2 p = outTexCoord * uSize / uSize.x;
  float t = uTime;
  // Two warm light pools wandering slowly over the felt.
  vec2 a = vec2(0.5 + 0.32 * sin(t * 0.13), 0.55 + 0.35 * sin(t * 0.09 + 1.7)) * vec2(1.0, uSize.y / uSize.x);
  vec2 b = vec2(0.5 + 0.35 * sin(t * 0.11 + 3.1), 0.45 + 0.4 * cos(t * 0.07)) * vec2(1.0, uSize.y / uSize.x);
  float light = exp(-dot(p - a, p - a) * 7.0) + 0.7 * exp(-dot(p - b, p - b) * 9.0);
  // A fine woven sheen that ripples across the cloth.
  float weave = sin((p.x + p.y) * 90.0 + sin(p.y * 6.0 + t * 0.5) * 4.0 + t * 0.8);
  float sheen = smoothstep(0.7, 1.0, weave) * 0.25 * (0.4 + light);
  float glow = light * 0.09 + sheen * 0.05;
  // Edges sink into shadow.
  vec2 c = outTexCoord - 0.5;
  float shade = smoothstep(0.25, 0.75, length(c * vec2(1.0, 0.8))) * 0.22;
  vec3 warm = vec3(1.0, 0.93, 0.72);
  float alpha = glow + shade;
  vec3 col = (warm * glow) / max(alpha, 0.0001);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/** Drifting light on the felt; put it just above the table background. */
export function addAmbience(scene: Phaser.Scene, w: number, h: number) {
  if (!webgl(scene.game)) return null;
  return scene.add.shader(
    {
      name: "okey-ambience",
      fragmentSource: AMBIENCE_FRAG,
      setupUniforms: (set: (name: string, value: unknown) => void) => {
        set("uTime", scene.time.now / 1000);
        set("uSize", [w, h]);
      },
    },
    0,
    0,
    w,
    h,
  ).setOrigin(0);
}
