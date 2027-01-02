import * as THREE from "three";

import { avatarStage } from "@/components/hunter/Avatar";
import { buildFromBmi, type Appearance } from "@/lib/avatar";
import type { Rank } from "@/lib/game";

import { emoteKeyTime, emotePose } from "./emotes";
import { createFlameAura } from "./flameAura";
import { buildRig, type Outfit } from "./rig";

/**
 * Outfit thumbnails (Phase 11): the store's outfit, aura and emote cards
 * show the real rig wearing each outfit (or mid-emote), with the hunter's own look and build, so a card
 * matches what the avatar will wear exactly. One off-screen renderer draws
 * them one at a time into cached images, instead of a live canvas per card
 * (browsers allow only a handful of WebGL contexts).
 */

export interface ThumbInput {
  appearance: Appearance;
  bmi: number;
  muscle: number;
  rank: string;
  /** 0 follows the rank. */
  style: number;
  palette?: Partial<Outfit>;
  /** An aura cosmetic's flame colours, to show it burning (aura cards). */
  aura?: readonly [string, string, string] | null;
  /** An emote to freeze at its key moment (emote cards). */
  emote?: string;
}

const SIZE = 256;
const FOV = 26;
const cache = new Map<string, Promise<string>>();
let renderer: THREE.WebGLRenderer | null = null;
let queue: Promise<unknown> = Promise.resolve();

function setup() {
  if (renderer) return renderer;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  return renderer;
}

/** The same lights as the live avatar (AvatarCanvas → Lights). */
function lights(scene: THREE.Scene, rank: string) {
  scene.add(new THREE.HemisphereLight("#c6d6ff", "#1b1430", 1.1));
  const key = new THREE.DirectionalLight("#fff6ec", 2.1);
  key.position.set(-1.6, 2.6, 2.4);
  const rim = new THREE.DirectionalLight("#5ecbfa", 1.4);
  rim.position.set(2.2, 1.8, -2.2);
  scene.add(key, rim);
  if (["B", "A", "S"].includes(rank)) {
    const purple = new THREE.DirectionalLight("#a06cf0", 1.1);
    purple.position.set(-2.2, 1.2, -1.8);
    scene.add(purple);
  }
}

function draw(input: ThumbInput): string {
  const r = setup();
  const rank = (["E", "D", "C", "B", "A", "S"].includes(input.rank) ? input.rank : "E") as Rank;
  const { lean, heavy } = buildFromBmi(input.bmi);
  const rig = buildRig({
    base: input.appearance.base,
    lean,
    heavy,
    muscle: input.muscle,
    stage: input.style || avatarStage(rank),
    sRank: rank === "S",
    hairStyle: input.appearance.hairStyle,
    facialHair: input.appearance.facialHair,
    palette: input.palette,
  });
  rig.setColors(input.appearance);
  if (input.emote) {
    // Play the emote up to its key moment so the springs land where they would live.
    const end = emoteKeyTime(input.emote);
    for (let t = 0; t <= end; t += 1 / 60) rig.update(t, 0, emotePose(input.emote, t));
  } else {
    rig.update(0, 0);
  }
  // A three-quarter turn shows the cut and the cape or coat tail; emotes turn less so the gesture reads.
  rig.root.rotation.y = input.emote ? -0.22 : -0.45;

  const scene = new THREE.Scene();
  scene.add(rig.root);
  lights(scene, rank);
  const flame = input.aura ? createFlameAura(input.aura) : null;
  if (flame) {
    // A still frame mid-flicker.
    flame.tick(1.7, 0);
    scene.add(flame.group);
  }

  // Frame the whole figure (feet at 0, about 1.76 units tall).
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);
  // With a flame, leave room for its tongues above the head.
  const top = flame ? 2.62 : input.emote ? 2.28 : 1.84;
  const bottom = -0.04;
  const half = (top - bottom) / 2;
  const dist = (half / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) * 0.98;
  camera.position.set(0, bottom + half + 0.05, dist);
  camera.lookAt(0, bottom + half, 0);

  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(scene, camera);
  const url = r.domElement.toDataURL("image/png");
  rig.dispose();
  flame?.dispose();
  return url;
}

/** A PNG data URL of the rig in this outfit; drawn once per look, one at a time, when the browser is idle. */
export function outfitThumbnail(input: ThumbInput): Promise<string> {
  const key = JSON.stringify(input);
  let job = cache.get(key);
  if (!job) {
    job = queue.then(
      () =>
        new Promise<string>((resolve, reject) => {
          const run = () => {
            try {
              resolve(draw(input));
            } catch (e) {
              reject(e);
            }
          };
          if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 300 });
          else setTimeout(run, 0);
        }),
    );
    queue = job.catch(() => undefined);
    cache.set(key, job);
    job.catch(() => cache.delete(key));
  }
  return job;
}
