import { Toaster } from "@/components/toaster";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return <Toaster>{children}</Toaster>;
}
