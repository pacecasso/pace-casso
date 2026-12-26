import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Gallery",
  description: "Running routes that draw a picture on New York streets. Pick one and go.",
};

export default function GalleryLayout({ children }: { children: ReactNode }) {
  return children;
}
