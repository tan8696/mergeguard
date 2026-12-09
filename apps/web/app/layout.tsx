import type { Metadata } from "next";
import "@xyflow/react/dist/style.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "MergeGuard — Pull request verification",
  description: "Trace what a pull request changes and verify affected routes.",
  icons: { icon: { url: "/mergeguard.svg", type: "image/svg+xml" } },
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
