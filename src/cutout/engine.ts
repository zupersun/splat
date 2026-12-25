import type { Corrections } from './findObject';
import type { Eyes, Start } from './followObject';
import type { Point } from './masks';

/** One way of outlining objects. */
export interface Engine extends Eyes {
  /** Works out which object was tapped. The tap is in shares of the picture. Null when there is none. */
  find(picture: number, tap: Point): Promise<Picked | null>;
  /**
   * The same object after a tap in its picture: outside it on a part that was
   * missing, or inside it on something that was taken along. Null when the tap
   * makes no difference.
   */
  correct(object: Picked, tap: Point): Promise<Picked | null>;
  /** Frees all memory, including on the graphics chip. */
  close(): Promise<void>;
}

/** An object the person picked. Plain data, so it can be stored: asked again, it gives the same outline. */
export interface Picked extends Start {
  /** Taps, in shares of the picture, that later ones may not undo. */
  kept: Corrections;
}

export interface EngineOptions {
  /** Address of the folder with the models. */
  files: string;
  delegate: 'GPU' | 'CPU';
  onLoading(share: number): void;
  /** Called for every picture the model looks at, to show that it still does. */
  onLook(): void;
}
