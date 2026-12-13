import { Suspense } from "react";
import { Advisor } from "./Advisor";

export default function AdvisorPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-surface" />}>
      <Advisor />
    </Suspense>
  );
}
