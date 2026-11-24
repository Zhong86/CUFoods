import { DashboardTabs } from "@/components/tenant/dashboard-tabs";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <>
      <DashboardTabs />
      {children}
    </>
  );
}
