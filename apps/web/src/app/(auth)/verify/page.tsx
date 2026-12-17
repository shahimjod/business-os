import { Suspense } from "react";
import { VerifyStatus } from "@/components/auth/verify-status";

export default function VerifyPage() {
  return (
    <Suspense>
      <VerifyStatus />
    </Suspense>
  );
}
