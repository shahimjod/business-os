import { Toaster } from "@/components/toaster";

export default function CrmLayout({ children }: LayoutProps<"/crm">) {
  return <Toaster>{children}</Toaster>;
}
