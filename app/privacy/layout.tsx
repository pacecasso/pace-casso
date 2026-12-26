import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What we keep, what we don't, and how to get it deleted.",
};

export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return children;
}
