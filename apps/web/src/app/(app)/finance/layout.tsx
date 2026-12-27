import { Toaster } from "@/components/toaster";

export default function FinanceLayout({ children }: LayoutProps<"/finance">) {
  return <Toaster>{children}</Toaster>;
}
