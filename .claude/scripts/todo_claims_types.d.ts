export type SlotFile = {
	at: number,
	command: string,
	id: string,
	kind: string,
	program: number,
	ready_at: number,
	seen: number,
	state: "waiting" | "ready" | "held",
	wrapper: number
}
export type Ticket = { at: number, held: boolean, id: string, kind: string }
export type Weight = { cores: number, dgpu: number, igpu: number, ram: number }