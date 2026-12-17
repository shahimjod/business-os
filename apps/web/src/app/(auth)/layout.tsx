export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <main className="flex min-h-dvh items-center justify-center bg-bg p-4">{children}</main>;
}
