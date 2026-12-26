import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Draw on the map",
  description: "Draw your own running route on the map, then take it to your running app.",
};

export default function DrawOnMapLayout({ children }: { children: ReactNode }) {
  return children;
}
