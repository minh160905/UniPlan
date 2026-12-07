import { QueryClient } from "@tanstack/react-query";
import type { Profile } from "@uniplan/contracts";
import { api, RequestError, sessionRevision } from "../client";
import type { ApiOptions } from "../ui-types";

export const sessionKey = ["session", "profile"] as const;
export const privateKey = (userId: number) => ["user", userId] as const;
export function resourceKey(userId: number, path: string) {
  const [pathname, search] = path.split("?");
  const params = new URLSearchParams(search);
  params.sort();
  return [...privateKey(userId), pathname, params.toString()] as const;
}
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (count, error) =>
          count < 1 &&
          !(
            error instanceof RequestError &&
            error.status >= 400 &&
            error.status < 500
          ),
      },
      mutations: { retry: false },
    },
  });
}
export async function readSession(
  signal?: AbortSignal,
): Promise<Profile | null> {
  try {
    return await api<Profile>("/users/me", { signal });
  } catch (error) {
    if (error instanceof RequestError && error.status === 401) return null;
    throw error;
  }
}
export async function clearPrivateCache(client: QueryClient) {
  await client.cancelQueries({ queryKey: ["user"] });
  client.removeQueries({ queryKey: ["user"] });
  client.getMutationCache().clear();
}
const related: Record<string, string[]> = {
  deadlines: [
    "deadlines",
    "semesters",
    "calendar",
    "statistics",
    "notifications",
    "trash",
  ],
  subjects: [
    "subjects",
    "semesters",
    "deadlines",
    "calendar",
    "statistics",
    "notifications",
    "events",
    "trash",
  ],
  semesters: [
    "semesters",
    "subjects",
    "deadlines",
    "events",
    "calendar",
    "statistics",
    "notifications",
    "trash",
  ],
  events: ["events", "calendar", "trash"],
  trash: ["trash", "semesters", "subjects", "deadlines", "events", "calendar", "statistics", "notifications"],
  "class-exceptions": ["calendar", "subjects"],
  imports: [
    "imports",
    "semesters",
    "subjects",
    "deadlines",
    "events",
    "calendar",
    "statistics",
    "notifications",
  ],
  notifications: ["notifications"],
  users: ["notifications"],
};
export function mutationAffects(path: string, queryPath: string): boolean {
  return (related[path.split("/")[1]] ?? []).includes(queryPath.split("/")[1]);
}
export async function refreshAfterMutation(
  client: QueryClient,
  userId: number,
  path: string,
) {
  const predicate = (query: { queryKey: readonly unknown[] }) =>
    query.queryKey[0] === "user" &&
    query.queryKey[1] === userId &&
    typeof query.queryKey[2] === "string" &&
    mutationAffects(path, query.queryKey[2]);
  await client.cancelQueries({ predicate });
  await client.invalidateQueries({ predicate });
}

export async function performUserMutation<T>(
  client: QueryClient,
  userId: number,
  revision: number,
  path: string,
  options: ApiOptions,
): Promise<T> {
  const current = () =>
    client.getQueryData<Profile | null>(sessionKey)?.id === userId;
  if (!current() || revision !== sessionRevision())
    throw new DOMException("Session changed", "AbortError");
  let result: T;
  try { result = await api<T>(path, options); }
  catch (error) {
    if (current() && revision === sessionRevision() && error instanceof RequestError && error.code === 'RECORD_CONFLICT')
      await refreshAfterMutation(client, userId, path);
    throw error;
  }
  const expected = revision + (path === "/users/me/password" ? 1 : 0);
  if (!current() || expected !== sessionRevision())
    throw new DOMException("Session changed", "AbortError");
  if (path === "/users/me" || path === "/users/me/password")
    client.setQueryData(sessionKey, result);
  await refreshAfterMutation(client, userId, path);
  if (!current() || expected !== sessionRevision())
    throw new DOMException("Session changed", "AbortError");
  return result;
}
