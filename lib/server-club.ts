import { env } from 'cloudflare:workers';
import { clubToday,returnLoans,type Club } from './club';
export function db(){if(!env.DB)throw new Error('Club storage is temporarily unavailable. Please try again.');return env.DB;}
// Loans that have ended are undone on every read, so a player is back on their home team from the day after their loan,
// whether or not the daily cron has saved that yet; the next save of the club keeps it.
export async function readClub(){const row=await db().prepare('SELECT revision,data FROM club WHERE id=1').first<{revision:number;data:string}>();if(!row)return null;const club=JSON.parse(row.data) as Club;return {revision:row.revision,club,returned:returnLoans(club,clubToday())};}
// Daily cron: saves the return of every loan that has ended. A club update racing it saves the returns itself.
export async function saveReturnedLoans(){
  const stored=await readClub();if(!stored?.returned)return;
  try{await saveClub(stored.club,stored.revision);console.log('Loans ended',{returned:stored.returned});}
  catch(e){if(!(e instanceof ClubError))throw e;console.log('Loans ended; the club changed meanwhile and saved them',{returned:stored.returned});}
}
export async function saveClub(club:Club,revision:number){const r=await db().prepare('UPDATE club SET data=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(club),revision).run();if(r.meta.changes!==1)throw new ClubError('Someone just updated the club. Refresh and try again.',409);}
export function role(club:Club,userId:string){const me=club.players.find(p=>p.userId===userId),owner=club.adminId===userId;return {me,owner,admin:owner||!!me&&me.active!==false&&club.admins.includes(me.id)};}
export class ClubError extends Error{constructor(message:string,public status=400){super(message);}}
export function check(ok:unknown,message:string,status=400):asserts ok {if(!ok)throw new ClubError(message,status);}
export async function digest(token:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))).map(n=>n.toString(16).padStart(2,'0')).join('');}
export function token(){return crypto.randomUUID()+crypto.randomUUID();}
