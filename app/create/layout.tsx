import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Create a route",
  description: "Upload a picture or draw your own route. Then go run it.",
};

export default function CreateLayout({ children }: { children: ReactNode }) {
  return children;
}
