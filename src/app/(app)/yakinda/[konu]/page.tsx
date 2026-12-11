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
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-400 text-white shadow-lg shadow-indigo-200">
          <Icon name="chart" className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">{page.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{page.text}</p>
        <p className="mt-4 inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
          Yakında · {page.step}. adımda geliyor
        </p>
        <div className="mt-6">
          <Link href="/" className="btn-secondary">Güncel duruma dön</Link>
        </div>
      </div>
    </div>
  );
}
