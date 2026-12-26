import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Help",
  description: "Quick answers about pictures, routes and getting them on your watch.",
};

export default function HelpLayout({ children }: { children: ReactNode }) {
  return children;
}
