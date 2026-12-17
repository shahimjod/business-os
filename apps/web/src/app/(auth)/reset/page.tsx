import { Suspense } from "react";
import { ResetForm } from "@/components/auth/reset-form";

export default function ResetPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
