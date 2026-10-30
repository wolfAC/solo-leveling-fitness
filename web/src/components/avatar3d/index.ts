"use client";

import dynamic from "next/dynamic";
import { createElement } from "react";

import type { AvatarCanvasProps } from "./AvatarCanvas";
import { AvatarPlaceholder, PlaceholderContext } from "./AvatarPlaceholder";

export type { AvatarCanvasProps as Avatar3DProps } from "./AvatarCanvas";
export type { AvatarPose } from "./AvatarModel";

/** three.js and the rig load in their own chunk, only where the avatar is shown. */
const LazyAvatarCanvas = dynamic(() => import("./AvatarCanvas"), {
  ssr: false,
  loading: () => createElement(AvatarPlaceholder),
});

/**
 * The 3D hunter (docs/PLAN.md → Phase 10), lazily loaded, client-only.
 * Always 3D: no 2D stand-in while loading or on slow devices.
 */
export function Avatar3D(props: AvatarCanvasProps) {
  return createElement(PlaceholderContext.Provider, { value: props }, createElement(LazyAvatarCanvas, props));
}

/** Draws outfit thumbnails with the real rig; loads the 3D chunk on first use. */
export const loadOutfitThumbnail = () => import("./thumbnails").then((m) => m.outfitThumbnail);
export type { ThumbInput } from "./thumbnails";
