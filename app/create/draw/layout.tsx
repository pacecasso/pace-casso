import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { absolute: "Draw on the map · PaceCasso" },
  description: "Draw your own running route on the map, then take it to your running app.",
};

export default function DrawOnMapLayout({ children }: { children: ReactNode }) {
  return children;
}
