import { AuthShell } from "@/components/auth-shell";
import { AcceptInvitation } from "@/components/accept-invitation";

export default async function InvitePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = await searchParams;

  return (
    <AuthShell
      eyebrow="Workspace invitation"
      title="You’re invited."
      description="Join your team’s workspace to share datasets, agents, evaluators, and every experiment result."
      footer={null}
    >
      <AcceptInvitation token={typeof token === "string" && token ? token : null} />
    </AuthShell>
  );
}
