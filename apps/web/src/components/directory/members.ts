// Client-safe: no server imports. Server loading lives in lib/directory.ts.
export type MemberOption = { id: string; name: string };

export const memberNameMap = (options: readonly MemberOption[]): Map<string, string> => new Map(options.map((o) => [o.id, o.name]));
