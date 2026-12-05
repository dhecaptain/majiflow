import type { StaticImageData } from "next/image";
import jugsImg from "@/assets/images/stations/jugs.webp";
import bottlesImg from "@/assets/images/categories/bottled-packs.jpg";
import glassImg from "@/assets/images/business/aqua-spring-kisumu.webp";
import dispenserImg from "@/assets/images/categories/dispensers.jpg";

/**
 * The photo for each product kind a station can pick (see business-products):
 * 20 L jugs for refill cans, bottled water, a glass of water, and a dispenser.
 */
const PRODUCT_IMAGES: Record<string, StaticImageData> = {
  can: jugsImg,
  bottle: bottlesImg,
  glass: glassImg,
  dispenser: dispenserImg,
};

export function productImage(kind: string): StaticImageData {
  return PRODUCT_IMAGES[kind] ?? bottlesImg;
}
