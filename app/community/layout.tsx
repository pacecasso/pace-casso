import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Community",
  description: "See who ran what. Then add yours.",
};

export default function CommunityLayout({ children }: { children: ReactNode }) {
  return children;
}
