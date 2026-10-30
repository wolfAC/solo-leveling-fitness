"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import * as THREE from "three";

import { heightScale, type Appearance } from "@/lib/avatar";
import type { Rank } from "@/lib/game";

import { AvatarModel, type AvatarModelProps, type AvatarPose } from "./AvatarModel";
import { emoteDuration } from "./emotes";
import { AvatarStage } from "./AvatarPlaceholder";
import { usePrefs } from "@/lib/prefs";

export interface AvatarCanvasProps {
  appearance: Appearance;
  heightCm: number;
  bmi: number;
  /** 0–1, from `muscleFor(hunter)`. */
  muscle: number;
  rank: string;
  pose?: AvatarPose;
  outfit?: AvatarModelProps["outfit"];
  auraColors?: AvatarModelProps["auraColors"];
  emote?: AvatarModelProps["emote"];
  /** Drag (or arrow keys) to turn the model; otherwise a slow turntable. */
  interactive?: boolean;
  /** Floor grid and a fixed 175 cm post, with a fixed camera so height reads. */
  showGrid?: boolean;
  className?: string;
  label: string;
}

const RANKS = ["E", "D", "C", "B", "A", "S"];
const FPS = 30;
const FOV = 28;

function supports3D(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** If anything inside the Canvas throws, show the empty stage rather than crash the page. */
class Fallback3D extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * The 3D hunter in its own Canvas. Renders only while on screen, capped at
 * 30 fps. It always stays 3D: when frames stay slower than 50 ms it drops to
 * 1× pixel density instead of switching to a 2D figure. Only a browser with
 * no WebGL at all gets the empty stage.
 */
export function AvatarCanvas(props: AvatarCanvasProps) {
  const { appearance, heightCm, bmi, muscle, rank, interactive = false, showGrid = false, className, label } = props;
  const [webgl] = useState(supports3D);
  const prefs = usePrefs();
  const saver = prefs.avatarQuality === "saver";
  const [lowDpr, setLowDpr] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const visible = useRef(true);
  const yaw = useRef({ angle: interactive ? -0.35 : 0, velocity: 0, dragging: false, lastX: 0 });

  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting), { rootMargin: "64px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const r = (RANKS.includes(rank) ? rank : "E") as Rank;
  const fallback = <AvatarStage />;

  const drag = interactive
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          yaw.current.dragging = true;
          yaw.current.lastX = e.clientX;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        },
        onPointerMove: (e: React.PointerEvent) => {
          const y = yaw.current;
          if (!y.dragging) return;
          const dx = e.clientX - y.lastX;
          y.lastX = e.clientX;
          y.angle += dx * 0.012;
          y.velocity = dx * 0.012 * FPS;
        },
        onPointerUp: () => (yaw.current.dragging = false),
        onPointerCancel: () => (yaw.current.dragging = false),
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === "ArrowLeft") yaw.current.angle -= 0.3;
          else if (e.key === "ArrowRight") yaw.current.angle += 0.3;
          else return;
          e.preventDefault();
        },
        tabIndex: 0,
        style: { touchAction: "pan-y" as const, cursor: "grab" },
      }
    : {};

  return (
    <div ref={wrap} role="img" aria-label={label} className={`relative ${className ?? ""}`} {...drag}>
      {!webgl ? (
        fallback
      ) : (
        <Fallback3D fallback={fallback}>
          <Canvas
            flat
            frameloop="demand"
            dpr={lowDpr || saver ? 1 : [1, 2]}
            gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
            camera={{ fov: FOV, near: 0.1, far: 30, position: [0, 1, 6] }}
            style={{ position: "absolute", inset: 0 }}
            aria-hidden
          >
            <Driver visibleRef={visible} fps={saver ? 20 : FPS} onSlow={() => setLowDpr(true)} />
            <Framing heightCm={heightCm} showGrid={showGrid} flame={Boolean(props.auraColors)} />
            <Lights rank={r} />
            {showGrid && <Grid heightCm={heightCm} />}
            <Turntable yawRef={yaw} interactive={interactive} spin={prefs.avatarSpin} emote={props.emote}>
              <AvatarModel
                appearance={appearance}
                heightCm={heightCm}
                bmi={bmi}
                muscle={muscle}
                rank={r}
                pose={props.pose}
                outfit={props.outfit}
                auraColors={props.auraColors}
                emote={props.emote}
              />
            </Turntable>
          </Canvas>
        </Fallback3D>
      )}
    </div>
  );
}

export default AvatarCanvas;


/** 30 fps on-demand rendering while visible; reports sustained slow frames. */
function Driver({ visibleRef, fps, onSlow }: { visibleRef: RefObject<boolean>; fps: number; onSlow: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const stats = useRef({ last: 0, since: 0, sum: 0, count: 0, warm: 0 });

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visibleRef.current || document.hidden) return;
      if (now - last >= 1000 / fps - 2) {
        last = now;
        invalidate();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [invalidate, visibleRef, fps]);

  useFrame(() => {
    const now = performance.now();
    const s = stats.current;
    const dt = now - s.last;
    s.last = now;
    // Skip warm-up (shader compiles) and gaps from being off screen.
    if (s.warm < 20 || dt > 500) {
      s.warm++;
      s.since = now;
      s.sum = 0;
      s.count = 0;
      return;
    }
    s.sum += dt;
    s.count++;
    if (now - s.since > 2000) {
      if (s.sum / s.count > 50) onSlow();
      s.since = now;
      s.sum = 0;
      s.count = 0;
    }
  });
  return null;
}

/**
 * With the grid, the camera is fixed (0 → 2.3 m) so a 155 cm hunter looks
 * shorter than a 190 cm one; it only widens for heights past the frame.
 * Without it, the camera fits the figure.
 */
function Framing({ heightCm, showGrid, flame }: { heightCm: number; showGrid: boolean; flame: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const invalidate = useThree((s) => s.invalidate);
  const h = 1.76 * heightScale(heightCm);

  useEffect(() => {
    // Headroom for the level-up pose (hands above the head).
    // A flame aura's tongues rise well above the head, so leave room for them.
    const top = flame ? Math.max(showGrid ? 2.3 : 0, h * 1.42) : showGrid ? Math.max(2.3, h * 1.13) : h * 1.13;
    const bottom = showGrid ? -0.06 : -0.04;
    const halfW = showGrid ? 0.78 : Math.max(0.42, h * 0.27);
    const cy = (top + bottom) / 2;
    const half = (top - bottom) / 2;
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = Math.max(half / tan, halfW / (tan * aspect)) * 1.04;
    const elev = 0.12;
    camera.position.set(0, cy + elev * dist * 0.1, dist);
    camera.lookAt(0, cy, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, aspect, h, showGrid, flame, invalidate]);
  return null;
}

function Lights({ rank }: { rank: Rank }) {
  const monarch = RANKS.indexOf(rank) >= 3;
  return (
    <>
      <hemisphereLight args={["#c6d6ff", "#1b1430", 1.1]} />
      <directionalLight position={[-1.6, 2.6, 2.4]} intensity={2.1} color="#fff6ec" />
      <directionalLight position={[2.2, 1.8, -2.2]} intensity={1.4} color="#5ecbfa" />
      {monarch && <directionalLight position={[-2.2, 1.2, -1.8]} intensity={1.1} color="#a06cf0" />}
    </>
  );
}

/** Slow spin (or drag); while an emote plays it turns to face the viewer. */
function Turntable({
  yawRef,
  interactive,
  spin,
  emote,
  children,
}: {
  yawRef: RefObject<{ angle: number; velocity: number; dragging: boolean }>;
  interactive: boolean;
  /** The slow turntable on avatars you aren't dragging (Settings). */
  spin: boolean;
  emote?: AvatarModelProps["emote"];
  children: ReactNode;
}) {
  const g = useRef<THREE.Group>(null);
  const facing = useRef<{ at: number; until: number | null } | null>(null);
  useEffect(() => {
    facing.current = emote ? { at: emote.at, until: null } : null;
  }, [emote?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, delta) => {
    const y = yawRef.current;
    const dt = Math.min(delta, 0.1);
    const f = facing.current;
    if (f && emote) {
      const now = performance.now() / 1000;
      f.until ??= now + emoteDuration(emote.id);
      if (now < f.until && !y.dragging) {
        const front = Math.round(y.angle / (Math.PI * 2)) * Math.PI * 2;
        y.angle += (front - y.angle) * Math.min(1, dt * 6);
        y.velocity = 0;
        if (g.current) g.current.rotation.y = y.angle;
        return;
      }
      facing.current = null;
    }
    if (interactive) {
      if (!y.dragging) {
        y.angle += y.velocity * dt;
        y.velocity *= Math.pow(0.04, dt);
      }
    } else if (spin) {
      y.angle += dt * 0.32;
    }
    if (g.current) g.current.rotation.y = y.angle;
  });
  return <group ref={g}>{children}</group>;
}

/** Faint cyan floor grid (25 cm squares) and a height post that tops out level with the hunter's head. */
function Grid({ heightCm }: { heightCm: number }) {
  const parts = useMemo(() => {
    // The same scale as the model (1.76 units at 175 cm), so the post's top meets the head.
    const top = 1.76 * heightScale(heightCm);
    const step = 0.25 * (1.76 / 1.75);
    const grid = new THREE.GridHelper(3, 12, "#5ecbfa", "#5ecbfa");
    const gm = grid.material as THREE.LineBasicMaterial;
    gm.transparent = true;
    gm.opacity = 0.16;
    gm.depthWrite = false;

    const post = new THREE.Group();
    post.position.set(0.66, 0, -0.1);
    const mat = new THREE.MeshBasicMaterial({ color: "#5ecbfa", transparent: true, opacity: 0.55, toneMapped: false });
    const geos: THREE.BufferGeometry[] = [];
    const bar = (w: number, h: number, y: number, x = 0) => {
      const g = new THREE.BoxGeometry(w, h, 0.006);
      g.translate(x, y, 0);
      geos.push(g);
      post.add(new THREE.Mesh(g, mat));
    };
    bar(0.008, top, top / 2);
    for (let y = step; y < top - 0.05; y += step) bar(0.04, 0.004, y, 0.016);
    bar(0.11, 0.008, top, 0.03);

    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.font = "600 56px ui-sans-serif, system-ui, sans-serif";
      ctx.fillStyle = "#bfefff";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round(heightCm)} cm`, 8, 50);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sm = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
    const label = new THREE.Sprite(sm);
    label.scale.set(0.3, 0.1125, 1);
    label.position.set(-0.01, top + 0.09, 0);
    post.add(label);
    return { grid, post, dispose: () => [gm, mat, tex, sm, grid.geometry, ...geos].forEach((d) => d.dispose()) };
  }, [heightCm]);
  useEffect(() => () => parts.dispose(), [parts]);
  return (
    <>
      <primitive object={parts.grid} />
      <primitive object={parts.post} />
    </>
  );
}
