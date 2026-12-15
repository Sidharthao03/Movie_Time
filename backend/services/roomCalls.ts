import { randomUUID } from 'node:crypto';

type Call = {
  id: string; roomId: string; caller: string; callee: string;
  state: 'ringing' | 'active'; expires: number;
};

type CallResult =
  | { ok: true; call: Readonly<Call> }
  | { ok: false; reason: 'not-members' | 'busy' | 'not-available' };

const unavailable: CallResult = { ok: false, reason: 'not-available' };
const ringingMs = 45_000;
const maxCallMs = 4 * 60 * 60 * 1000;

// In-memory invitation state only. No media, chat, or signaling payloads are stored.
export function createRoomCalls(
  isMember: (roomId: string, memberId: string) => boolean,
  clock = Date.now,
) {
  const calls = new Map<string, Call>();

  function stillInRoom(call: Call) {
    return isMember(call.roomId, call.caller) && isMember(call.roomId, call.callee);
  }
  function current(id: string) {
    const call = calls.get(id);
    if (call && call.expires > clock() && stillInRoom(call)) return call;
    calls.delete(id);
    return undefined;
  }
  function touches(call: Call, user: string) {
    return call.caller === user || call.callee === user;
  }
  function ring(roomId: string, caller: string, callee: string): CallResult {
    if (!caller || !callee || caller === callee || !isMember(roomId, caller) || !isMember(roomId, callee)) {
      return { ok: false, reason: 'not-members' };
    }
    for (const id of calls.keys()) {
      const call = current(id);
      if (call && (touches(call, caller) || touches(call, callee))) return { ok: false, reason: 'busy' };
    }
    const call: Call = { id: randomUUID(), roomId, caller, callee, state: 'ringing', expires: clock() + ringingMs };
    calls.set(call.id, call);
    return { ok:true, call: { ...call } };
  }
  function accept(id: string, member: string): CallResult {
    const call = current(id);
    if (!call || call.callee !== member || call.state !== 'ringing') return unavailable;
    call.state = 'active';
    call.expires = clock() + maxCallMs;
    return { ok:true, call: { ...call } };
  }
  function close(id: string, member: string): CallResult {
    const call = current(id);
    if (!call || !touches(call, member)) return unavailable;
    calls.delete(id);
    return { ok:true, call: { ...call } };
  }
  function peerForActiveCall(id: string, member: string) {
    const call = current(id);
    if (!call || call.state !== 'active' || !touches(call, member)) return undefined;
    return call.caller === member ? call.callee : call.caller;
  }
  return { ring, accept, close, peerForActiveCall };
}