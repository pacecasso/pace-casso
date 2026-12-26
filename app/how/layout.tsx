import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "How it works",
  description: "Pick a route, run it, get credit. Here's how PaceCasso works.",
};

export default function HowLayout({ children }: { children: ReactNode }) {
  return children;
}
