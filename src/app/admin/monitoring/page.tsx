import { Suspense } from "react";
import { MonitoringView } from "@/components/admin/monitoring-view";
import { requireRole } from "@/lib/auth";
import { getMonitoringData } from "@/lib/admin";
import { readParams } from "@/lib/monitoring-params";

export default function MonitoringPage({ searchParams }: PageProps<"/admin/monitoring">) {
  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl">Monitoring</h1>
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Monitoring searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// Loads all three lists and 30 days of counts once; the view switches between them
// without asking again (a delete refreshes the page, and so the data).
async function Monitoring({ searchParams }: Pick<PageProps<"/admin/monitoring">, "searchParams">) {
  const user = await requireRole(["admin"], "/admin/monitoring");
  const [initial, data] = await Promise.all([searchParams.then(readParams), getMonitoringData()]);
  return <MonitoringView data={data} initial={initial} currentUserId={user.id} />;
}
