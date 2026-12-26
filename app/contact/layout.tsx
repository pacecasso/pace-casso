import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Contact",
  description: "Questions, ideas, want your logo on here? Say hi.",
};

export default function ContactLayout({ children }: { children: ReactNode }) {
  return children;
}
