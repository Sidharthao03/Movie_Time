import type { Server } from 'socket.io';
import { z } from 'zod';
import { createRoomCalls } from '../services/roomCalls';

const key = z.string().min(1).max(120);
const ready = z.object({ roomId: key }).strict();
const invite = z.object({ roomId: key, to: key }).strict();
const callId = z.object({ callId: z.string().uuid() }).strict();
const signal = z.object({
  callId: z.string().uuid(),
  signal: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('offer'), sdp: z.string().min(1).max(24_000) }).strict(),
    z.object({ kind: z.literal('answer'), sdp: z.string().min(1).max(24_000) }).strict(),
    z.object({ kind: z.literal('ice'), candidate: z.object({
      candidate: z.string().min(1).max(2048), sdpMid: z.string().max(64).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(32).nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    }).strict() }).strict(),
  ]),
}).strict();

type Reply = (result: { ok: boolean; error?: string; callId?: string }) => void;
type Leg = { callerSocket: string; calleeSocket: string; timer: ReturnType<typeof setTimeout>; accepted: boolean };
const noCall = { ok: false, error: 'This call is not available.' };

export function installRoomCallSignaling(io: Server, isMember: (roomId: string, userId: string) => boolean) {
  const calls = createRoomCalls(isMember);
  const readySockets = new Map<string, { userId: string; roomId: string }>();
  const links = new Map<string, Leg>();
  const occupied = new Map<string, string>();

  function other(link: Leg, socketId: string) {
    if (link.callerSocket === socketId) return link.calleeSocket;
    if (link.calleeSocket === socketId) return link.callerSocket;
  }
  function notify(socketId: string, event: string, data: unknown) {
    io.to(socketId).emit(event, data);
  }
  function finish(id: string, reason: 'ended' | 'disconnected' | 'expired') {
    const link = links.get(id);
    if (!link) return;
    links.delete(id);
    clearTimeout(link.timer);
    occupied.delete(link.callerSocket);
    occupied.delete(link.calleeSocket);
    for (const participant of [link.callerSocket, link.calleeSocket]) notify(participant, 'rtc:ended', { callId: id, reason });
  }

  io.on('connection', socket => {
    const userId = socket.data.userId;
    if (typeof userId !== 'string' || !userId) return;
    let lastInvite = 0;

    function unregister(reason: 'ended' | 'disconnected') {
      readySockets.delete(socket.id);
      const active = occupied.get(socket.id);
      if (!active) return;
      calls.close(active, userId);
      finish(active, reason);
    }
    socket.on('rtc:ready', (payload: unknown, ack?: Reply) => {
      const parsed = ready.safeParse(payload);
      if (!parsed.success || !isMember(parsed.data.roomId, userId)) return ack?.(noCall);
      const existing = readySockets.get(socket.id);
      if (existing && existing.roomId !== parsed.data.roomId) unregister('ended');
      readySockets.set(socket.id, { userId, roomId: parsed.data.roomId });
      ack?.({ ok: true });
    });
    socket.on('rtc:unready', () => unregister('ended'));

    socket.on('rtc:invite', (payload: unknown, ack?: Reply) => {
      const parsed = invite.safeParse(payload);
      if (!parsed.success) return ack?.(noCall);
      const { roomId, to } = parsed.data;
      if (readySockets.get(socket.id)?.roomId !== roomId) return ack?.(noCall);
      if (Date.now() - lastInvite < 3000) return ack?.({ ok: false, error: 'Please wait before trying again.' });
      lastInvite = Date.now();
      const target = [...readySockets].find(([id, item]) =>
        id !== socket.id && item.userId === to && item.roomId === roomId && !occupied.has(id));
      if (!target) return ack?.(noCall);
      const result = calls.ring(roomId, userId, to);
      if (!result.ok) return ack?.(noCall);
      const id = result.call.id;
      const cleanup = setTimeout(() => {
        calls.close(id, userId);
        finish(id, 'expired');
      }, Math.max(1, result.call.expires - Date.now()));
      cleanup.unref();
      links.set(id, { callerSocket: socket.id, calleeSocket: target[0], timer: cleanup, accepted: false });
      occupied.set(socket.id, id);
      occupied.set(target[0], id);
      ack?.({ ok: true, callId: id });
      notify(target[0], 'rtc:incoming', { callId: id, roomId, from: userId });
    });

    socket.on('rtc:accept', (payload: unknown, ack?: Reply) => {
      const parsed = callId.safeParse(payload);
      if (!parsed.success) return ack?.(noCall);
      const id = parsed.data.callId;
      const link = links.get(id);
      if (!link || link.calleeSocket !== socket.id || link.accepted) return ack?.(noCall);
      const result = calls.accept(id, userId);
      if (!result.ok) return ack?.(noCall);
      link.accepted = true;
      clearTimeout(link.timer);
      link.timer = setTimeout(() => {
        calls.close(id, userId);
        finish(id, 'expired');
      }, Math.max(1, result.call.expires - Date.now()));
      link.timer.unref();
      ack?.({ ok: true, callId: id });
      notify(link.callerSocket, 'rtc:accepted', { callId: id });
    });

    socket.on('rtc:signal', (payload: unknown, ack?: Reply) => {
      const parsed = signal.safeParse(payload);
      if (!parsed.success) return ack?.(noCall);
      const { callId: id, signal: packet } = parsed.data;
      const link = links.get(id);
      const peer = link && other(link, socket.id);
      if (!link || !peer || !link.accepted || !calls.peerForActiveCall(id, userId)) return ack?.(noCall);
      if (packet.kind === 'offer' && link.callerSocket !== socket.id) return ack?.(noCall);
      if (packet.kind === 'answer' && link.calleeSocket !== socket.id) return ack?.(noCall);
      notify(peer, 'rtc:signal', { callId: id, signal: packet });
      ack?.({ ok: true, callId: id });
    });

    socket.on('rtc:end', (payload: unknown, ack?: Reply) => {
      const parsed = callId.safeParse(payload);
      if (!parsed.success) return ack?.(noCall);
      const id = parsed.data.callId;
      const link = links.get(id);
      if (!link || !other(link,socket.id)) return ack?.(noCall);
      calls.close(id, userId);
      ack?.({ ok:true, callId: id });
      finish(id, 'ended');
    });
    socket.on('disconnect', () => unregister('disconnected'));
  });
}