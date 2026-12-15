import { useQuery } from "@tanstack/react-query";
import { useSession } from "./auth/use-session";
import { formSettingsKey, formsApi } from "./forms";

export function useFormsSettings(teamId?: string | null) {
  const session = useSession();
  const userId = typeof session.data?.user?.id === "string" ? session.data.user.id : undefined;
  const key = formSettingsKey(userId, teamId ?? undefined);
  const settings = useQuery({
    queryKey: key,
    queryFn: () => formsApi.settings(teamId!),
    enabled: Boolean(userId && teamId),
    refetchOnWindowFocus: "always",
  });
  return { settings, key, userId, sessionPending: session.isPending };
}
