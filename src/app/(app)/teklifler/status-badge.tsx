import { Badge } from "@/components/badges";

const MAP = {
  DRAFT: ["Taslak", "zinc"],
  SENT: ["Gönderildi", "amber"],
  ACCEPTED: ["Kabul edildi", "green"],
  REJECTED: ["Reddedildi", "red"],
} as const;

export function QuoteStatusBadge({ status, invoiced }: { status: keyof typeof MAP; invoiced?: boolean }) {
  if (invoiced) return <Badge tone="green">Faturalandı</Badge>;
  const [label, tone] = MAP[status];
  return <Badge tone={tone}>{label}</Badge>;
}
