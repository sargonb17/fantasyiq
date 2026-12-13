import { Suspense } from "react";
import { TradeSimulator } from "./TradeSimulator";

export default function TradePage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-surface" />}>
      <TradeSimulator />
    </Suspense>
  );
}
