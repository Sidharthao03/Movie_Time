# Movie Time: implementation notes

## Open-source references

- [Screenbox (MIT)](https://github.com/Lazhari/react-movies-finder): reference for keeping a movie catalog separate from the source that supplies it. Movie Time keeps its TMDB credential server-side and separates sample titles from live provider listings.
- [Syncplay (Apache-2.0)](https://github.com/syncplay/syncplay): reference for joining an in-progress screening. A viewer who joins late should receive the current play/pause state and position. Syncplay is a design reference, not a dependency or media source.
- [Socket.IO recovery guidance](https://socket.io/docs/v4/connection-state-recovery/): clients must be able to reload authoritative room state when reconnecting. The isolated backend smoke test checks that a message sent while disconnected is available exactly once in the room backlog.
- [WebRTC peer connection guidance](https://webrtc.org/getting-started/peer-connections): peer media stays separate from chat. An authenticated socket relays negotiation data only after both participants opt in.
 
These are references, not vendored applications. A project’s code license does not grant playback rights for commercial films.

## Next: room video calls and synchronized screening

1. Start with one-to-one video in a room. Open the call panel separately from the film player; joining a room does not turn on camera or mic. A call requires a recipient to accept. A member can mute, turn off camera or hang up.
2. Synchronize only supported, authorized film sources. Keep a single playback snapshot per screening: film ID, position in seconds, play/pause state, and time of the last action. Test late joins and reconnection against that snapshot. Never try to capture or relay a commercial streaming platform’s video.
3. Verify two browser sessions with synthetic camera and microphone. Test decline and timeout, permission denial, mute, camera off, hangup and the film continuing independently. Public calls across different networks need relay testing; no relay service has been commissioned.
4. Group calls are a later phase. Preserve text chat alongside the film and reserve room reactions and clearly confirmed voice notes as follow-ons. No call recording by default. Voice notes are a separate, deliberate action.

## Genre trending

Show a trending score alongside, not instead of, the plain voting leaderboard. Prefer recent unique-member votes and explicit watch intent. Aggregate ratings help titles with little community data. Do not infer preferences from the text of public or private chats, and do not describe the score as the probability someone will watch.