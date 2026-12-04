import Link from "next/link";
import { Store } from "lucide-react";
import { DashboardShell } from "@/components/business/dashboard-shell";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/feedback";
import { AuthenticationError, getCurrentUser, requireBusinessOwner } from "@/lib/server/auth";
import { listOwnerCatalogStations } from "@/lib/server/catalog";
import type { Business } from "@/lib/types";
import { redirect } from "next/navigation";

export const metadata = { title: "MajiFlow Business", robots: { index: false, follow: false } };

interface LayoutProps {
  children: React.ReactNode;
}

export default async function BusinessLayout({ children }: LayoutProps) {
  let stations: Business[];
  try {
    const owner = await requireBusinessOwner();
    stations = await listOwnerCatalogStations(owner.id);
  } catch (error) {
    if (!(error instanceof AuthenticationError)) throw error;
    // Signed in, but as a customer: explain instead of showing a sign-in page
    // that looks as if they were logged out.
    if (await getCurrentUser()) return <StationAccountsOnly />;
    redirect("/login");
  }
  return <DashboardShell stations={stations}>{children}</DashboardShell>;
}

function StationAccountsOnly() {
  return (
    <Container size="sm" className="py-16 lg:py-24">
      <EmptyState
        icon={<Store className="size-6" aria-hidden />}
        title="This area is for station accounts"
        description="You are signed in with a customer account. Station owners manage their orders and products here with a separate station account."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/account" className={buttonVariants({ variant: "secondary" })}>
              Go to my account
            </Link>
            <Link href="/business/register" className={buttonVariants()}>
              Register a station
            </Link>
          </div>
        }
      />
    </Container>
  );
}
