import type {
  CreateOccasionBody,
  DrawBody,
  GroupDetail,
  Idea,
  Occasion,
  Pair,
  UpdateGroupBody,
  UpdateIdeaBody,
  UpdateOccasionBody,
  VetoBody,
} from '@psst/contract'
import {
  QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  cachedGroup,
  cachedGroups,
  forgetGroup,
  rememberGroup,
  rememberGroups,
} from '../lib/storage.ts'
import { ApiError, api, unwrap } from './client.ts'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Ansichten laden beim Zurückkehren und alle 30 Sekunden neu.
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      staleTime: 5_000,
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
})

export const keys = {
  account: ['account'] as const,
  groups: ['groups'] as const,
  group: (id: string) => ['group', id] as const,
  memberIdeas: (id: string) => ['member-ideas', id] as const,
  idea: (id: string) => ['idea', id] as const,
  comments: (id: string) => ['comments', id] as const,
  trash: (groupId: string) => ['trash', groupId] as const,
  invite: (code: string) => ['invite', code] as const,
  occasions: (groupId: string) => ['occasions', groupId] as const,
  occasion: (id: string) => ['occasion', id] as const,
  myDraw: (id: string) => ['my-draw', id] as const,
}

// ---------- Lesen ----------

/** Konto dieses Geräts; ohne Anmeldung ist die Adresse null. */
export const useAccount = () =>
  useQuery({ queryKey: keys.account, queryFn: () => unwrap(api.account.$get()) })

/**
 * Das Profil kann sich auch ohne Zutun dieses Geräts ändern: Ein anderes Gerät
 * desselben Kontos wechselt es, oder jemand sichert es und der Zugang endet.
 * Dann gehört nichts Geladenes mehr dazu (Kernregel).
 */
function dropGroupData(groupId: string) {
  forgetGroup(groupId)
  void queryClient.resetQueries({
    predicate: (q) => !['group', 'groups', 'account'].includes(String(q.queryKey[0])),
  })
}

// Wer das Profil wechselt, leert alles Geladene (lib/caches.ts). Das bricht auch
// laufende Abfragen ab: Eine verspätete Antwort für das alte Profil darf danach
// nicht mehr auf dem Gerät landen (`throwIfAborted`, Kernregel).

export const useGroups = () =>
  useQuery({
    queryKey: keys.groups,
    queryFn: async ({ signal }) => {
      const groups = await unwrap(api.groups.$get())
      signal.throwIfAborted()
      rememberGroups(groups)
      return groups
    },
    // Ohne Netz zeigt die Startseite den zuletzt geladenen Stand.
    initialData: cachedGroups,
    initialDataUpdatedAt: 0,
  })

export const groupQuery = (id: string) =>
  queryOptions({
    queryKey: keys.group(id),
    queryFn: async ({ signal }) => {
      const known = cachedGroup(id)?.me.id
      let group: GroupDetail
      try {
        group = await unwrap(api.groups[':id'].$get({ param: { id } }))
      } catch (err) {
        if (known && err instanceof ApiError && err.status === 404) dropGroupData(id)
        throw err
      }
      signal.throwIfAborted()
      if (known && known !== group.me.id) dropGroupData(id)
      rememberGroup(group)
      return group
    },
    // Ohne Netz öffnet die Gruppe mit dem zuletzt geladenen Stand.
    initialData: () => cachedGroup(id),
    initialDataUpdatedAt: 0,
  })

export const useGroup = (id: string) => useQuery(groupQuery(id))

export const useMemberIdeas = (id: string) =>
  useQuery({
    queryKey: keys.memberIdeas(id),
    queryFn: () => unwrap(api.members[':id'].ideas.$get({ param: { id } })),
  })

export const useIdea = (id: string) =>
  useQuery({
    queryKey: keys.idea(id),
    queryFn: () => unwrap(api.ideas[':id'].$get({ param: { id } })),
  })

export const useComments = (id: string) =>
  useQuery({
    queryKey: keys.comments(id),
    queryFn: () => unwrap(api.ideas[':id'].comments.$get({ param: { id } })),
  })

export const useTrash = (groupId: string) =>
  useQuery({
    queryKey: keys.trash(groupId),
    queryFn: () => unwrap(api.groups[':id'].trash.$get({ param: { id: groupId } })),
  })

export const useInvite = (code: string) =>
  useQuery({
    queryKey: keys.invite(code),
    queryFn: () => unwrap(api.invites[':code'].$get({ param: { code } })),
    refetchInterval: false,
  })

export const useOccasions = (groupId: string) =>
  useQuery({
    queryKey: keys.occasions(groupId),
    queryFn: () => unwrap(api.groups[':id'].occasions.$get({ param: { id: groupId } })),
  })

export const useOccasion = (id: string) =>
  useQuery({
    queryKey: keys.occasion(id),
    queryFn: () => unwrap(api.occasions[':id'].$get({ param: { id } })),
  })

/** Das eigene Los, null ohne Los. Fremde Lose gibt es über keine Abfrage. */
export const useMyDraw = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: keys.myDraw(id),
    enabled,
    queryFn: async () => {
      try {
        return await unwrap(api.occasions[':id']['my-draw'].$get({ param: { id } }))
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null
        throw err
      }
    },
  })

// ---------- Ändern ----------

/** Nach jeder Änderung an Ideen: alles Betroffene neu laden. */
function useIdeaChanged() {
  const qc = useQueryClient()
  return (idea?: Idea) => {
    if (idea) qc.setQueryData(keys.idea(idea.id), idea)
    void qc.invalidateQueries({ queryKey: ['member-ideas'] })
    void qc.invalidateQueries({ queryKey: ['group'] })
    void qc.invalidateQueries({ queryKey: ['trash'] })
    if (idea) void qc.invalidateQueries({ queryKey: keys.comments(idea.id) })
  }
}

export function useUpdateIdea(id: string) {
  const changed = useIdeaChanged()
  return useMutation({
    mutationFn: (body: UpdateIdeaBody) =>
      unwrap(api.ideas[':id'].$patch({ param: { id }, json: body })),
    onSuccess: (idea) => changed(idea),
  })
}

export function useIdeaAction(id: string) {
  const changed = useIdeaChanged()
  const param = { param: { id } }
  return useMutation({
    mutationFn: (
      action:
        | { type: 'delete' }
        | { type: 'restore' }
        | { type: 'veto'; body: VetoBody }
        | { type: 'unveto' }
        | { type: 'claim'; confirmVeto?: boolean }
        | { type: 'unclaim' }
        | { type: 'given' },
    ) => {
      switch (action.type) {
        case 'delete':
          return unwrap(api.ideas[':id'].$delete(param))
        case 'restore':
          return unwrap(api.ideas[':id'].restore.$post(param))
        case 'veto':
          return unwrap(api.ideas[':id'].veto.$put({ ...param, json: action.body }))
        case 'unveto':
          return unwrap(api.ideas[':id'].veto.$delete(param))
        case 'claim':
          return unwrap(
            api.ideas[':id'].claim.$put({ ...param, json: { confirmVeto: action.confirmVeto } }),
          )
        case 'unclaim':
          return unwrap(api.ideas[':id'].claim.$delete(param))
        case 'given':
          return unwrap(api.ideas[':id'].given.$post(param))
      }
    },
    onSuccess: (idea) => changed(idea),
  })
}

/** Nach Änderungen an Anlässen: Listen, Gruppe (nächster Anlass) und Ideen neu laden. */
function useOccasionChanged() {
  const qc = useQueryClient()
  return (occasion?: Occasion) => {
    if (occasion) qc.setQueryData(keys.occasion(occasion.id), occasion)
    void qc.invalidateQueries({ queryKey: ['occasions'] })
    void qc.invalidateQueries({ queryKey: ['group'] })
    void qc.invalidateQueries({ queryKey: ['my-draw'] })
    void qc.invalidateQueries({ queryKey: ['idea'] })
    void qc.invalidateQueries({ queryKey: ['member-ideas'] })
  }
}

export function useCreateOccasion(groupId: string) {
  const changed = useOccasionChanged()
  return useMutation({
    mutationFn: (body: CreateOccasionBody) =>
      unwrap(api.groups[':id'].occasions.$post({ param: { id: groupId }, json: body })),
    onSuccess: (occasion) => changed(occasion),
  })
}

export function useOccasionActions(id: string) {
  const changed = useOccasionChanged()
  const qc = useQueryClient()
  const param = { param: { id } }
  const update = useMutation({
    mutationFn: (body: UpdateOccasionBody) =>
      unwrap(api.occasions[':id'].$patch({ ...param, json: body })),
    onSuccess: (occasion) => changed(occasion),
  })
  const remove = useMutation({
    mutationFn: () => unwrap(api.occasions[':id'].$delete(param)),
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.occasion(id) })
      changed()
    },
  })
  const exclusions = useMutation({
    mutationFn: (pairs: Pair[]) =>
      unwrap(
        api.occasions[':id'].exclusions.$put({
          ...param,
          json: { exclusions: pairs.map(([a, b]) => [a, b] as [string, string]) },
        }),
      ),
    onSuccess: (occasion) => changed(occasion),
  })
  const draw = useMutation({
    mutationFn: (body: DrawBody = {}) =>
      unwrap(api.occasions[':id'].draw.$post({ ...param, json: body })),
    onSuccess: (occasion) => changed(occasion),
  })
  const open = useMutation({
    mutationFn: () => unwrap(api.occasions[':id']['my-draw'].open.$post(param)),
    onSuccess: (mine) => qc.setQueryData(keys.myDraw(id), mine),
  })
  return { update, remove, exclusions, draw, open }
}

/** Name, Farbe, „Weiter sammeln“ und „Archivieren“. */
export function useUpdateGroup(groupId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateGroupBody) =>
      unwrap(api.groups[':id'].$patch({ param: { id: groupId }, json: body })),
    onSuccess: (group) => {
      qc.setQueryData(keys.group(groupId), group)
      void qc.invalidateQueries({ queryKey: keys.groups })
    },
  })
}

export function useCommentActions(ideaId: string) {
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.comments(ideaId) })
    void qc.invalidateQueries({ queryKey: keys.idea(ideaId) })
  }
  const add = useMutation({
    mutationFn: (text: string) =>
      unwrap(api.ideas[':id'].comments.$post({ param: { id: ideaId }, json: { text } })),
    onSuccess: refresh,
  })
  const edit = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      unwrap(api.comments[':id'].$patch({ param: { id }, json: { text } })),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.comments[':id'].$delete({ param: { id } })),
    onSuccess: refresh,
  })
  return { add, edit, remove }
}
