export type ClaimFile = { apart?: unknown, at?: unknown, id?: unknown, kind?: unknown, listed?: unknown, session?: unknown, worktree?: unknown }
export type SlotFile = {
	as?: string,
	at: number,
	beat?: number,
	command: string,
	from?: string,
	id: string,
	kind: string,
	program: number,
	ready_at: number,
	seen: number,
	short?: boolean,
	state: "waiting" | "ready" | "held",
	weight?: Weight,
	wrapper: number
}
export type Ticket = { at: number, command?: string, held: boolean, id: string, kind: string, short?: boolean, weight?: Weight }
export type Weight = { cores: number, dgpu: number, igpu: number, ram: number }