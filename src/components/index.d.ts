import type { HTMLAttributes } from "astro/types";
import type { PixelVaultTransformOptions } from "../url.js";

export interface PixelVaultImageProps
  extends Omit<HTMLAttributes<"img">, "src" | "width" | "height" | "alt">,
    PixelVaultTransformOptions {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  widths?: number[];
  responsive?: boolean;
  priority?: boolean;
  snapDimensions?: boolean;
  strictPresets?: boolean;
}

export declare function PixelVaultImage(_props: PixelVaultImageProps): any;
