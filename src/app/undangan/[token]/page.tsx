import InvitationAcceptView from "@/components/views/invitation-accept-view";

interface InvitationPageProps {
  params: Promise<{ token: string }>;
}

export default async function InvitationAcceptPage({
  params,
}: InvitationPageProps) {
  const { token } = await params;
  return <InvitationAcceptView token={token} />;
}
