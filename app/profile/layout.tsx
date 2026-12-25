import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "My profile",
  description: "Your runs and rewards on PaceCasso.",
  robots: { index: false },
  // a private link is opened on this page; its address must not travel on to other sites
  referrer: "no-referrer",
};

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return children;
}
