import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth/session";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-sm p-4">
      <Suspense fallback={<PageSkeleton />}>
        <HomeRedirect />
      </Suspense>
    </main>
  );
}

async function HomeRedirect(): Promise<never> {
  const user = await getCurrentUser();
  redirect(user ? "/portal" : "/sign-in");
}
