interface Identity { cwd: string; host: string; session: string; sourceId?: string }
type Observation =
  | { event: "prompt" | "preview"; text: string; ticket?: string; intent?: "resume" | "verify"; preferenceSignal?: string }
  | { event: "proposal"; sourceId: string; proposal: unknown }
  | { event: "item"; item:string; title?:string; status?:string }
  | { event: "plan"; newTask?:boolean; steps: { title: unknown; status: unknown }[] }
  | { event: "check"; method: string; success: boolean };
export function observe(input: Identity & Observation): string;
export function enabledFor(cwd: string): boolean;
export function sameDirectory(cwd: string, workdir: unknown): boolean;
export const proposalHelp: string;
export function needsProposal(text:string):boolean;
export function dimension(value:string):string;
export function preferenceCutoffs(cwd:string):Record<string,number>;
export function suppressesGovernance(value:string):boolean;
export function propose(cwd:string,ticket:string,proposal:unknown,host:string):string;
export function manage(cwd:string,action:"list"):{key:string;current:boolean}[];
export function manage(cwd: string, action: "inspect" | "clear" | "forget-preferences" | "forget-tasks" | "forget-experience" | "enable" | "disable", key?:string): {
  enabled: boolean; preferences?: {key:string; value:string}[]; tasks?: unknown[]; experience?: unknown[];
};
export function forgetPreference(cwd:string, value:string): boolean;
