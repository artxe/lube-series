export type Entry = {
	[key: string]: unknown,
	agent_transcript_path?: string,
	agent_type?: string,
	content?: string | Entry[],
	cwd?: string,
	fails?: number,
	hook_event_name?: string,
	id?: string,
	input?: ToolInput,
	isMeta?: boolean,
	is_error?: boolean,
	message?: { content?: string | Entry[], id?: string, usage?: Usage },
	name?: string,
	new_string?: string,
	old_string?: string,
	stop_hook_active?: boolean,
	subtype?: string,
	text?: string,
	timestamp?: string,
	toolUseResult?: { file?: { totalLines: number }, type?: string },
	tool_use_id?: string,
	transcript_path?: string,
	type?: string
}
export type ToolInput = {
	[key: string]: unknown,
	command?: string,
	description?: string,
	file_path?: string,
	limit?: number,
	new_string?: string,
	notebook_path?: string,
	offset?: number,
	old_string?: string
}
export type Usage = { cache_creation_input_tokens?: number, cache_read_input_tokens?: number, input_tokens?: number }