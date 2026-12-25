import Link from "next/link";

const TABS = [
  { id: "gallery", href: "/gallery", label: "Gallery" },
  { id: "branded", href: "/branded", label: "Branded" },
] as const;

/** the switch between the two galleries, on top of both */
export default function GalleryTabs({ here }: { here: (typeof TABS)[number]["id"] }) {
  return (
    <nav aria-label="Galleries" className="mt-6 flex gap-2">
      {TABS.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={t.id === here ? "page" : undefined}
          className={`rounded border-2 px-5 py-2 font-bebas text-base tracking-[0.1em] ${
            t.id === here ? "border-pace-blue bg-pace-blue text-white" : "border-pace-line bg-pace-white text-pace-ink hover:border-pace-blue"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
