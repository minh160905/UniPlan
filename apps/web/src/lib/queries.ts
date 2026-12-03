import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiOptions } from "../ui-types";
import { api, errorMessage, sessionRevision } from "../client";
import { useCurrentUser } from "../app/session";
import { performUserMutation, resourceKey } from "./query-cache";

export function useApiQuery<T>(path: string) {
  const user = useCurrentUser();
  const query = useQuery({
    queryKey: resourceKey(user.id, path),
    queryFn: ({ signal }) => api<T>(path, { signal }),
    refetchInterval: 120_000,
  });
  return {
    data: query.data ?? null,
    error: query.error ? errorMessage(query.error) : "",
    refetch: query.refetch,
    isFetching: query.isFetching,
  };
}
export function useApiMutation<T = void>() {
  const user = useCurrentUser();
  const client = useQueryClient();
  const mutation = useMutation({
    scope: { id: "user-" + user.id },
    mutationFn: ({
      path,
      options,
      revision,
    }: {
      path: string;
      options: ApiOptions;
      revision: number;
    }) => performUserMutation<T>(client, user.id, revision, path, options),
  });
  return {
    isPending: mutation.isPending,
    mutateAsync: (request: { path: string; options: ApiOptions }) =>
      mutation.mutateAsync({ ...request, revision: sessionRevision() }),
  };
}
