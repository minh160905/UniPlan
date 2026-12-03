import { createContext, useContext, useEffect } from "react";
import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Profile } from "@uniplan/contracts";
import { clearPrivateCache, readSession, sessionKey } from "../lib/query-cache";

const UserContext = createContext<Profile | null>(null);
export function useCurrentUser() {
  const user = useContext(UserContext);
  if (!user) throw new Error("Private content requires a session");
  return user;
}
export function CurrentUser({
  user,
  children,
}: {
  user: Profile;
  children: ReactNode;
}) {
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}
export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => readSession(signal),
    staleTime: Infinity,
    refetchOnReconnect: false,
  });
}
export function SessionEvents({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { data: user } = useSession();
  useEffect(() => {
    document.documentElement.dataset.theme = user?.theme ?? "light";
  }, [user?.theme]);
  useEffect(() => {
    const drop = () => {
      // Hide private routes immediately; cancellation prevents late data from returning.
      client.setQueryData(sessionKey, null);
      void clearPrivateCache(client);
    };
    window.addEventListener("uniplan:unauthenticated", drop);
    return () => window.removeEventListener("uniplan:unauthenticated", drop);
  }, [client]);
  return children;
}
