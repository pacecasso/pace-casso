import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Rewards",
  description: "Run a brand's logo through the streets, send in your recorded run and get a reward.",
};

export default function RewardsLayout({ children }: { children: ReactNode }) {
  return children;
}
