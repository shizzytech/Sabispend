export default function CallbackLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // This layout is intentionally empty.
  // It acts as a boundary to prevent the root layout's server-side logic
  // from running during the sensitive OAuth callback flow, which could
  // cause a race condition with PKCE code exchange.
  return <>{children}</>;
}
