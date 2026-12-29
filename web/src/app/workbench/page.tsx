import React, { Suspense } from "react";
import WorkbenchView from "@/components/WorkbenchView";

export default function WorkbenchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#09090B] font-mono text-xs text-zinc-400">
          Loading QuantBench Workbench…
        </div>
      }
    >
      <WorkbenchView />
    </Suspense>
  );
}
