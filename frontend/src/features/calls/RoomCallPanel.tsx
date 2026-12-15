import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import './roomCall.css';

type Participant = { id: string; name: string };
type CallView = { phase: 'idle' } | { phase: 'incoming' | 'dialing' | 'connecting' | 'connected'; id: string; peer: string };
type Signal = { kind: 'offer' | 'answer'; sdp: string } | { kind: 'ice'; candidate: RTCIceCandidateInit };
type Reply = { ok: boolean; callId?: string; error?: string };

export default function RoomCallPanel({ roomId, userId, people }: { roomId: string; userId?: string; people: readonly Participant[] }) {
  const [view, setView] = useState<CallView>({ phase: 'idle' });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [peer, setPeer] = useState('');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [localMedia, setLocalMedia] = useState<MediaStream | null>(null);
  const [remoteMedia, setRemoteMedia] = useState<MediaStream | null>(null);
  const socket = useRef<Socket | null>(null);
  const viewRef = useRef<CallView>({phase:'idle'});
  const local = useRef<MediaStream | null>(null);
  const connection = useRef<RTCPeerConnection | null>(null);
  const queue = useRef<Signal[]>([]);
  const draining = useRef(false);
  const localVideo = useRef<HTMLVideoElement | null>(null);
  const remoteVideo = useRef<HTMLVideoElement | null>(null);

  function show(next: CallView) { viewRef.current = next; setView(next); }
  function clear() {
    connection.current?.close();
    connection.current = null;
    local.current?.getTracks().forEach(track => track.stop());
    local.current = null;
    queue.current = [];
    draining.current = false;
    setLocalMedia(null);
    setRemoteMedia(null);
    setMuted(false);
    setCameraOff(false);
    setBusy(false);
    show({ phase: 'idle' });
  }
  function active(id: string) {
    return viewRef.current.phase !== 'idle' && viewRef.current.id === id;
  }
  function fail(id: string, message: string) {
    if (!active(id)) return;
    socket.current?.emit('rtc:end', { callId: id });
    clear();
    setProblem(message);
  }
  function rtcConfig(): RTCConfiguration {
    const stun = import.meta.env.VITE_STUN_URL;
    // TURN credentials for production should be short-lived and delivered by the authenticated backend.
    return stun ? { iceServers:[{ urls:stun }] } : {};
  }
  async function flush(id: string) {
    const pc = connection.current;
    if (!pc || draining.current || !active(id)) return;
    draining.current = true;
    try {
      while (queue.current.length && active(id) && connection.current === pc) {
        let index = 0;
        if (!pc.remoteDescription) index = queue.current.findIndex(packet => packet.kind !== 'ice');
        if (index < 0) break;
        const [packet] = queue.current.splice(index, 1);
        if (packet.kind === 'ice') await pc.addIceCandidate(packet.candidate);
        else {
          await pc.setRemoteDescription({ type:packet.kind, sdp:packet.sdp });
          if (packet.kind === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            const sdp = pc.localDescription?.sdp;
            if (sdp && active(id)) socket.current?.emit('rtc:signal', {callId:id,signal:{kind:'answer',sdp}});
          }
        }
      }
    } catch { fail(id, 'The video connection could not be established.'); }
    finally { if (connection.current === pc) draining.current = false; }
  }

  async function startMedia(id: string, offer: boolean) {
    if (!active(id) || connection.current || !navigator.mediaDevices?.getUserMedia) {
      if (!navigator.mediaDevices?.getUserMedia) fail(id, 'Camera and microphone require a secure browser connection.');
      return;
    }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({audio: true,video: true}); }
    catch { fail(id, 'Camera or microphone permission was not granted, or the device is unavailable.'); return; }
    if (!active(id)) { stream.getTracks().forEach(track => track.stop()); return; }
    local.current = stream;
    setLocalMedia(stream);
    try {
      const pc = new RTCPeerConnection(rtcConfig());
      connection.current = pc;
      stream.getTracks().forEach(track => pc.addTrack(track,stream));
      pc.ontrack = event => { if (active(id)) setRemoteMedia(event.streams[0] ?? new MediaStream([event.track])); };
      pc.onicecandidate = event => {
        if (event.candidate && active(id)) socket.current?.emit('rtc:signal', {
          callId: id, signal: { kind:'ice', candidate:event.candidate.toJSON() },
        });
      };
      pc.onconnectionstatechange = () => {
        if (!active(id)) return;
        if (pc.connectionState === 'connected') {
          const previous = viewRef.current;
          if (previous.phase !== 'idle') show({ ...previous,phase:'connected' });
        } else if (pc.connectionState === 'failed') {
          fail(id, 'Couldn’t connect on this network. You can still use text chat.');
        }
      };
      if (offer) {
        await pc.setLocalDescription(await pc.createOffer());
        const sdp = pc.localDescription?.sdp;
        if (sdp && active(id)) socket.current?.emit('rtc:signal',{callId:id,signal:{kind:'offer',sdp}});
      }
      await flush(id);
    } catch { fail(id,'The video connection could not be started.'); }
  }

  useEffect(() => {
    const origin = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
    const client = io(origin || undefined,{ withCredentials:true });
    socket.current = client;
    client.on('connect', () => {
      client.timeout(4000).emit('rtc:ready',{roomId},(error:Error | null, ack?:Reply) => {
        setReady(!error && !!ack?.ok);
        if (error || !ack?.ok) setProblem('Video calls are not available in this room right now.');
        else setProblem('');
      });
    });
    client.on('connect_error',() => setProblem('Could not reach the call service.'));
    client.on('disconnect',() => {
      setReady(false);
      if (viewRef.current.phase !== 'idle') setProblem('The call ended because the room connection was lost.');
      clear();
    });
    client.on('rtc:incoming',(incoming:{callId:string;roomId:string;from:string}) => {
      if (incoming.roomId === roomId && viewRef.current.phase === 'idle') {
        setProblem('');
        show({phase:'incoming', id:incoming.callId, peer:incoming.from});
      }
    });
    client.on('rtc:accepted',({callId:id}:{callId:string}) => {
      const call = viewRef.current;
      if (call.phase !== 'dialing' || call.id !== id) return;
      show({...call, phase:'connecting'});
      void startMedia(id,true);
    });
    client.on('rtc:signal',({callId:id,signal}:{callId:string;signal:Signal}) => {
      if (!active(id) || queue.current.length >= 64) return;
      queue.current.push(signal);
      void flush(id);
    });
    client.on('rtc:ended',({callId:id,reason}:{callId:string;reason:string}) => {
      if (!active(id)) return;
      clear();
      setProblem(reason === 'expired' ? 'The call invitation or session expired.' : 'The call ended.');
    });
    return () => {
      client.removeAllListeners();
      client.disconnect();
      socket.current = null;
      clear();
    };
  }, [roomId]);
  useEffect(() => { if (localVideo.current) localVideo.current.srcObject = localMedia; },[localMedia]);
  useEffect(() => { if (remoteVideo.current) remoteVideo.current.srcObject = remoteMedia; },[remoteMedia]);

  function invite() {
    if (!peer || !ready || busy || viewRef.current.phase !== 'idle') return;
    setProblem('');
    setBusy(true);
    socket.current?.timeout(5000).emit('rtc:invite',{ roomId,to:peer },(error:Error | null, reply?:Reply) => {
      setBusy(false);
      if (error || !reply?.ok || !reply.callId) { setProblem(reply?.error || 'Could not invite this member.'); return; }
      show({ phase:'dialing',id:reply.callId,peer });
    });
  }
  function accept() {
    if (view.phase !== 'incoming' || busy) return;
    const id = view.id;
    setBusy(true);
    socket.current?.timeout(5000).emit('rtc:accept',{ callId:id },(error:Error | null, reply?:Reply) => {
      setBusy(false);
      if (error || !reply?.ok) { fail(id,'Could not accept this call.'); return; }
      if (!active(id)) return;
      show({...view,phase:'connecting'});
      void startMedia(id,false);
    });
  }
  function stop() {
    if (view.phase === 'idle') return;
    socket.current?.emit('rtc:end',{callId:view.id});
    clear();
  }
  function toggleTrack(kind: 'audio' | 'video') {
    const tracks = kind === 'audio' ? local.current?.getAudioTracks() : local.current?.getVideoTracks();
    if (!tracks?.length) return;
    const enable = !tracks[0].enabled;
    tracks.forEach(track => { track.enabled=enable; });
    (kind === 'audio' ? setMuted : setCameraOff)(!enable);
  }
  const participants = people.filter(person => person.id !== userId);
  const displayName = view.phase === 'idle' ? '' : people.find(person => person.id === view.peer)?.name ?? 'Room member';

  return <section className="room-call" aria-label="Private one-to-one video call">
    <h3>Room video call</h3>
    {view.phase === 'idle' ? <>
      <p>Call a room member. Camera and mic stay off unless you choose to call or accept.</p>
      <label>Member <select value={peer} onChange={event=>setPeer(event.target.value)} disabled={!ready || busy}>
        <option value="">Choose a member</option>
        {participants.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      <button type="button" onClick={invite} disabled={!ready || !peer || busy}>Invite to video call</button>
    </> : <>
      <p role="status">{view.phase === 'incoming' ? displayName + ' is inviting you to a video call.'
        : view.phase === 'dialing' ? 'Waiting for ' + displayName + '…'
        : view.phase === 'connecting' ? 'Connecting to ' + displayName + '…'
        : 'In a call with ' + displayName}</p>
      {view.phase === 'incoming' && <button type="button" onClick={accept} disabled={busy}>Accept with camera and mic</button>}
      {(view.phase==='connecting' || view.phase==='connected') && <div className="room-call-videos">
        <video ref={localVideo} autoPlay muted playsInline aria-label="Your camera preview" />
        <video ref={remoteVideo} autoPlay playsInline controls aria-label={displayName + ' video'} />
      </div>}
      {localMedia && <>
        <button type="button" onClick={()=>toggleTrack('audio')}>{muted?'Unmute':'Mute'}</button>
        <button type="button" onClick={()=>toggleTrack('video')}>{cameraOff?'Turn camera on':'Turn camera off'}</button>
      </>}
      <button type="button" onClick={stop}>{view.phase === 'incoming' ? 'Decline' : view.phase === 'dialing' ? 'Cancel invite' : 'End call'}</button>
    </>}
    {problem && <p role="status">{problem}</p>}
  </section>;
}