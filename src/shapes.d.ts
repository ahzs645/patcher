// Types for shapes.js: patch outlines from named measurements.

export type CornerCut = number | [into: number, outOf: number]

export interface ArchedSpec {
  shape?: 'arched'
  cx?: number
  top: number
  half: number
  arch?: number
  base: number
  baseHalf?: number
  sag?: number
  curve?: 'quad' | 'arc'
  corners?: 'quad' | 'arc'
  rTop?: CornerCut
  rBase?: CornerCut
  tab?: { cx?: number; half: number; bottom: number }
}
export interface SemicircleSpec { shape: 'semicircle'; cx?: number; cy: number; r: number }
export interface EllipseSpec { shape: 'ellipse'; cx: number; cy: number; rx: number; ry?: number }
export type OutlineSpec = ArchedSpec | SemicircleSpec | EllipseSpec
export type Point = [number, number]

/** The outline as an SVG path. */
export function outlinePath(spec: OutlineSpec): string
/** The outline moved inward by d at every point. */
export function insetPath(spec: OutlineSpec, d: number): string
/** A polygon through the outline, for measuring. */
export function outlinePolygon(spec: OutlineSpec, steps?: number): Point[]
/** A polygon through an SVG path's first subpath (M, L, H, V, Q, C, A, Z, absolute or relative). */
export function pathPolygon(d: string, steps?: number): Point[]
/** Shared area over combined area of two outlines (paths or polygons), on a grid of the given cell. */
export function overlap(a: string | Point[], b: string | Point[], cell?: number): number
