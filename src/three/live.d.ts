export interface Live {
  lean(x: number, y: number): void;
  reset(): void;
  stop(): void;
}
export interface LiveOptions {
  /** A name in MODELS: the device, or the device followed by "-open". */
  name: string;
  /** The part to show in orange. */
  part?: string | null;
  /** Whether single parts can be dragged. */
  parts?: boolean;
  /** Where the top of the orange part now is, 0 to 1 across the canvas. */
  onView?: (x: number, y: number) => void;
  onMoved?: (moved: boolean) => void;
}
export const BLEED: number;
/** Throws where the browser has no WebGL. The still picture stays in place then. */
export function mount(canvas: HTMLCanvasElement, options: LiveOptions): Live;
