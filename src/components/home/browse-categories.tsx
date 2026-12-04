import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { WATER_CATEGORY_LABELS, type WaterCategoryId } from "@/lib/categories";
import { homeSection, homeTitle } from "@/components/home/section-styles";

const CATEGORIES: { id: WaterCategoryId; note: string; image: string }[] = [
  { id: "refills", note: "Top up your own can", image: "/categories/refills.jpg" },
  { id: "new-bottles", note: "Sealed and ready", image: "/categories/new-bottles.jpg" },
  { id: "bottled-packs", note: "Small bottles, multipacks", image: "/categories/bottled-packs.jpg" },
  { id: "dispensers", note: "Buy or rent", image: "/categories/dispensers.jpg" },
];

/** "What do you need?": four square tiles on a phone, four wide cards on a desktop. */
export function BrowseCategories() {
  return (
    <section aria-labelledby="need-title" className={cn(homeSection, "lg:pt-16")}>
      <h2 id="need-title" className={homeTitle}>
        What do you need?
      </h2>
      <ul className="mt-3 grid grid-cols-4 gap-2.5 lg:mt-5 lg:gap-4">
        {CATEGORIES.map((cat) => (
          <li key={cat.id}>
            <Link
              href={`/browse?category=${cat.id}`}
              className="group flex flex-col items-center gap-2 rounded-lg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] lg:flex-row lg:gap-4 lg:rounded-xl lg:border lg:border-border lg:bg-white lg:p-3 lg:shadow-soft lg:transition-[border-color,box-shadow] lg:hover:border-[var(--brand)]/40 lg:hover:shadow-card"
            >
              <span className="relative block aspect-square w-full overflow-hidden rounded-lg bg-surface-3 lg:size-20 lg:w-20 lg:shrink-0 lg:rounded-lg">
                <Image
                  src={cat.image}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 80px, 25vw"
                  className="object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </span>
              <span className="flex flex-col text-center lg:text-left">
                <span className="text-[12.5px] font-semibold leading-tight lg:text-base lg:font-bold">
                  {WATER_CATEGORY_LABELS[cat.id]}
                </span>
                <span className="hidden text-[13px] text-muted-foreground lg:block">{cat.note}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
