import type { StandingRow } from './arena-rivals';
import { addResult, readRecord, type DuelRecord, type OnlineResult } from './records';
export type Standings = { items: StandingRow[]; mine: DuelRecord; userId: string; guest: boolean; pending: boolean };
const key = 'brother-fight.record.local.v1';
function localRecord(): DuelRecord {
  try { return readRecord(JSON.parse(localStorage.getItem(key) ?? '{}')); }
  catch { return readRecord(null); }
}
export async function recordOnlineResult(result: OnlineResult) {
  try { localStorage.setItem(key, JSON.stringify(addResult(localRecord(), result))); } catch { /* Storage is optional. */ }
}
export async function readStandings(): Promise<Standings> {
  return { items: [], mine: localRecord(), userId: 'local-device', guest: true, pending: false };
}
