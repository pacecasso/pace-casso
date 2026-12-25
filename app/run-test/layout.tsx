import type { Metadata } from "next";
import type { ReactNode } from "react";

/** a private test: reachable by its address only, not linked and not for search engines */
export const metadata: Metadata = {
  title: "Run check test",
  description: "Upload a recorded run and see whether it followed the route.",
  robots: { index: false, follow: false },
};

export default function RunTestLayout({ children }: { children: ReactNode }) {
  return children;
}
