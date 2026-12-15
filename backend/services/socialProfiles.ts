import { randomUUID } from 'node:crypto';
import type { Database, SqlValue } from 'sql.js';

type Audience = 'friends' | 'followers' | 'public' | 'private';

export function createSocialProfiles(
  db: Database,
  isAccount: (userId: string) => boolean,
  persist: () => void,
) {
  db.run(
    'CREATE TABLE IF NOT EXISTS social_follows (actor TEXT NOT NULL REFERENCES users(id), target TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(actor,target), CHECK(actor<>target));' +
    'CREATE TABLE IF NOT EXISTS social_friends (low TEXT NOT NULL REFERENCES users(id), high TEXT NOT NULL REFERENCES users(id), requested_by TEXT NOT NULL REFERENCES users(id), accepted INTEGER NOT NULL DEFAULT 0 CHECK(accepted IN (0,1)), PRIMARY KEY(low,high), CHECK(low<high), CHECK(requested_by IN (low,high)));' +
    'CREATE TABLE IF NOT EXISTS social_list_grants (owner TEXT NOT NULL REFERENCES users(id), viewer TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(owner,viewer), CHECK(owner<>viewer));' +
    'CREATE TABLE IF NOT EXISTS social_blocks (actor TEXT NOT NULL REFERENCES users(id), target TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(actor,target), CHECK(actor<>target));' +
    'CREATE TABLE IF NOT EXISTS social_posts (id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES users(id), body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1000), audience TEXT NOT NULL DEFAULT \'friends\' CHECK(audience IN (\'friends\',\'followers\',\'public\',\'private\')), created_at TEXT NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS social_posts_author_time ON social_posts(author,created_at DESC);'
  );

  function all<T>(sql: string, params: SqlValue[]): T[] {
    const statement = db.prepare(sql);
    try {
      statement.bind(params);
      const rows: T[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as T);
      return rows;
    } finally { statement.free(); }
  }
  const has = (sql: string, params: SqlValue[]) => all(sql,params).length > 0;
  const pair = (a: string,b: string) => a < b ? [a,b] : [b,a];
  const blocked = (a: string,b: string) => has(
    'SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',[a,b,b,a]
  );
  const validPair = (a: string,b: string) => a !== b && isAccount(a) && isAccount(b) && !blocked(a,b);
  const isFriend = (a: string,b: string) => has('SELECT 1 FROM social_friends WHERE low=? AND high=? AND accepted=1',pair(a,b));
  function change(sql: string, params: SqlValue[]) {
    db.run(sql,params);
    const changed=db.getRowsModified()>0;
    if (changed) persist();
    return changed;
  }

  function follow(actor: string,target: string) {
    return validPair(actor,target) && change('INSERT OR IGNORE INTO social_follows VALUES (?,?)',[actor,target]);
  }
  function unfollow(actor: string,target: string) {
    return isAccount(actor) && change('DELETE FROM social_follows WHERE actor=? AND target=?',[actor,target]);
  }
  function friendRequest(actor: string,target: string) {
    return validPair(actor,target) && change('INSERT OR IGNORE INTO social_friends(low,high,requested_by) VALUES (?,?,?)',[...pair(actor,target),actor]);
  }
  function acceptFriend(actor: string,target: string) {
    return validPair(actor,target) && change('UPDATE social_friends SET accepted=1 WHERE low=? AND high=? AND requested_by=? AND accepted=0',[...pair(actor,target),target]);
  }
  function removeFriend(actor: string,target: string) {
    return isAccount(actor) && change('DELETE FROM social_friends WHERE low=? AND high=?',pair(actor,target));
  }
  function shareWatchlist(owner: string,viewer: string) {
    return validPair(owner,viewer) && change('INSERT OR IGNORE INTO social_list_grants VALUES (?,?)',[owner,viewer]);
  }
  function unshareWatchlist(owner: string,viewer: string) {
    return isAccount(owner) && change('DELETE FROM social_list_grants WHERE owner=? AND viewer=?',[owner,viewer]);
  }
  function readWatchlist(viewer: string,owner: string) {
    if (!isAccount(viewer) || !isAccount(owner)) return null;
    if (viewer !== owner && (!validPair(owner,viewer) || !has('SELECT 1 FROM social_list_grants WHERE owner=? AND viewer=?',[owner,viewer]))) return null;
    return all<{movie_id:number}>("SELECT movie_id FROM user_movies WHERE user_id=? AND kind='watchlist' ORDER BY movie_id",[owner]).map(row=>row.movie_id);
  }

  function publish(author: string, body: string, audience: Audience = 'friends') {
    const text=body.trim();
    if (!isAccount(author) || !text || text.length>1000 || !['public','friends','followers','private'].includes(audience)) return null;
    const id=randomUUID();
    change('INSERT INTO social_posts(id,author,body,audience,created_at) VALUES(?,?,?,?,?)',[id,author,text,audience,new Date().toISOString()]);
    return id;
  }
  function visiblePosts(viewer: string,author: string) {
    if (!isAccount(viewer) || !isAccount(author) || (viewer!==author && blocked(viewer,author))) return [];
    const own=viewer===author;
    const friend=own || isFriend(viewer,author);
    const follower=own || has('SELECT 1 FROM social_follows WHERE actor=? AND target=?',[viewer,author]);
    return all<{id:string; body:string; audience:Audience; created_at:string}>(
      "SELECT id,body,audience,created_at FROM social_posts WHERE author=? AND (?=1 OR audience='public' OR (?=1 AND audience='friends') OR (?=1 AND audience='followers')) ORDER BY created_at DESC,id LIMIT 50",
      [author,Number(own),Number(friend),Number(follower)],
    );
  }
  function deletePost(author: string, id: string) {
    return isAccount(author) && change('DELETE FROM social_posts WHERE author=? AND id=?',[author,id]);
  }
  function block(actor: string,target: string) {
    if (actor===target || !isAccount(actor) || !isAccount(target)) return false;
    db.run('BEGIN IMMEDIATE');
    try{
      db.run('INSERT OR IGNORE INTO social_blocks VALUES (?,?)',[actor,target]);
      db.run('DELETE FROM social_follows WHERE (actor=? AND target=?) OR (actor=? AND target=?)',[actor,target,target,actor]);
      db.run('DELETE FROM social_friends WHERE low=? AND high=?',pair(actor,target));
      db.run('DELETE FROM social_list_grants WHERE (owner=? AND viewer=?) OR (owner=? AND viewer=?)',[actor,target,target,actor]);
      db.run('COMMIT');
    } catch(error) { db.run('ROLLBACK'); throw error; }
    persist();
    return true;
  }
  function unblock(actor: string,target: string) {
    return isAccount(actor) && change('DELETE FROM social_blocks WHERE actor=? AND target=?',[actor,target]);
  }
  function relation(viewer:string,owner:string) {
    if (!isAccount(viewer) || !isAccount(owner))return null;
    const friend=all<{accepted:number;requested_by:string}>('SELECT accepted,requested_by FROM social_friends WHERE low=? AND high=?',pair(viewer,owner))[0];
    const blocking=has('SELECT 1 FROM social_blocks WHERE actor=? AND target=?',[viewer,owner]);
    return {
      hidden:!blocking&&has('SELECT 1 FROM social_blocks WHERE actor=? AND target=?',[owner,viewer]),blocking,
      following:has('SELECT 1 FROM social_follows WHERE actor=? AND target=?',[viewer,owner]),
      friend: friend?.accepted?'friends':friend?(friend.requested_by===viewer?'sent':'received'):'none',
      sharedWith:has('SELECT 1 FROM social_list_grants WHERE owner=? AND viewer=?',[viewer,owner]),
    } as const;
  }
  function contacts(viewer:string){
    if(!isAccount(viewer))return [];
    return all<{handle:string;user_id:string}>(
      'SELECT a.handle,a.user_id FROM accounts a JOIN (' +
      'SELECT target con FROM social_follows WHERE actor=? UNION '+
      'SELECT CASE WHEN low=? THEN high ELSE low END con FROM social_friends WHERE low=? OR high=? UNION '+
      'SELECT viewer con FROM social_list_grants WHERE owner=? UNION SELECT owner con FROM social_list_grants WHERE viewer=? UNION '+
      'SELECT target con FROM social_blocks WHERE actor=?) c ON c.con=a.user_id ORDER BY a.handle LIMIT 100',
      [viewer,viewer,viewer,viewer,viewer,viewer,viewer],
    ).flatMap(row=>{
      const info=relation(viewer,row.user_id);
      return info&&!info.hidden?[{handle:row.handle,relation:info}]:[];
    }).sort((a,b)=>Number(b.relation.friend==='received')-Number(a.relation.friend==='received'));
  }
  return {relation,contacts,follow,unfollow,friendRequest,acceptFriend,removeFriend,shareWatchlist,unshareWatchlist,readWatchlist,publish,visiblePosts,deletePost,block,unblock};
}