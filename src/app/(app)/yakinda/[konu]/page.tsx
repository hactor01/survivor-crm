import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireUser } from "@/lib/auth/current-user";
import { COMING_SOON } from "@/lib/coming-soon";

export default async function ComingSoonPage(props: PageProps<"/yakinda/[konu]">) {
  await requireUser();
  const { konu } = await props.params;
  const page = COMING_SOON[konu as keyof typeof COMING_SOON];
  if (!page) notFound();
  return (
    <div className="mx-auto max-w-2xl pt-6 md:pt-16">
      <div className="card text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-lg border border-border bg-muted text-muted-foreground">
          <Icon name="chart" className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">{page.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{page.text}</p>
        <p className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-xs font-medium"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
          Yakında · {page.step}. adımda geliyor
        </p>
        <div className="mt-6">
          <Link href="/" className="btn-secondary">Güncel duruma dön</Link>
        </div>
      </div>
    </div>
  );
}
