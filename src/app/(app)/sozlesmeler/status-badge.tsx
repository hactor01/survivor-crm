import { Badge } from "@/components/badges";

const MAP = {
  DRAFT: ["Taslak", "zinc"],
  SENT: ["İmzaya gönderildi", "amber"],
  SIGNED: ["Yürürlükte", "green"],
  EXPIRED: ["Süresi doldu", "zinc"],
  TERMINATED: ["Feshedildi", "red"],
} as const;

export function ContractStatusBadge({ status }: { status: keyof typeof MAP }) {
  const [label, tone] = MAP[status];
  return <Badge tone={tone}>{label}</Badge>;
}
