import { Toaster } from "@/components/toaster";

export default function DirectoryLayout({ children }: LayoutProps<"/directory">) {
  return <Toaster>{children}</Toaster>;
}
