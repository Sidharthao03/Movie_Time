export const roomReactions={
  love:{symbol:'❤️',label:'Love'},
  laugh:{symbol:'😂',label:'Laugh'},
  wow:{symbol:'😮',label:'Wow'},
  clap:{symbol:'👏',label:'Clap'},
  fire:{symbol:'🔥',label:'Fire'},
  cry:{symbol:'😢',label:'Sad'},
} as const;
export type ReactionName=keyof typeof roomReactions;
export type RoomReaction={id:string;roomId:string;name:string;reaction:ReactionName};
export function isRoomReaction(name:unknown):name is ReactionName{
  return typeof name==='string'&&Object.prototype.hasOwnProperty.call(roomReactions,name);
}