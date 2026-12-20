import { youtubeId } from './links';
export const TEAMS = ['red','black','white'] as const;
export type Team = typeof TEAMS[number];
// captain is the id of an active player on that team.
export type TeamInfo = {name:string; color:string; letter:string; motto:string; photo?:string|null; captain?:string|null};
export const DEFAULT_TEAMS: Record<Team,TeamInfo> = {
  red:{name:'Team Red',color:'#ff666b',letter:'R',motto:'Bring the fire.'},
  black:{name:'Team Black',color:'#171918',letter:'B',motto:'Own the moment.'},
  white:{name:'Team White',color:'#eceddf',letter:'W',motto:'Make your mark.'},
};
export type Highlight = {id:string;key:string;kind:'Goal'|'Assist'|'Save'|'Skill'|'Foul'|'Other';note:string};
// The position and tier that value a player's goals and assists in the combined score. Admins set them and only admins see them.
export const SCORING_POSITIONS=['Goalkeeper','Defender','Midfielder','Forward'] as const;
export type ScoringPosition=typeof SCORING_POSITIONS[number];
export const TIERS=[1,2,3,4,5] as const;
export type Tier=typeof TIERS[number];
// email is admin-set on an unclaimed player; accessEmail is the email the app added to the club-members Access group.
export type Player = {id:string;name:string;team:Team;birthYear?:number|null;birthMonth?:number|null;height:number|null;position:string;number?:number|null;district?:string|null;active?:boolean;photo:string|null;highlights?:Highlight[];userId?:string;inviteHash?:string;legacyInviteHash?:string;inviteToken?:string;linked?:boolean;email?:string|null;accessEmail?:string|null;tier?:Tier|null;scoringPosition?:ScoringPosition|null;loan?:Loan};
// A temporary transfer: the player plays for their current team through `until` (club-local YYYY-MM-DD), then returns to `home`.
export type Loan = {home:Team;until:string};
export type Goal = {team:Team;scorer:string|null;assist:string|null;ownGoal:boolean};
// Each playing team's goalkeeper for one game, by player id; games recorded before keepers existed have none.
export type Keepers = Partial<Record<Team,string>>;
export type Round = {id:string;a:Team;b:Team;scoreA:number;scoreB:number;goals:Goal[];lineup:string[];keepers?:Keepers;exit:Team;winner:Team|null;videoUrl?:string|null};
// A scheduled day has an empty roster and no opening teams until it is set up on the day. start/end are club-local HH:MM.
// ended: an admin ended the session, so no new games are added until it is resumed.
// scoring: once voting closes, each attending player's scoring position and tier for this day, by player id. Admins only.
export type Day = {id:string;date:string;start:string;end:string;roster:{id:string;team:Team}[];opening:[Team,Team]|null;firstExit:Team|null;rounds:Round[];poll:'ready'|'open'|'closed';ended?:boolean;videoUrl?:string|null;videoKey?:string|null;deletion?:DayDeletion;scoring?:Record<string,{position:ScoringPosition;tier:Tier}>};
// A request to delete a played matchday. approvals holds player ids; the requester's counts as the first.
export type DayDeletion = {requestedBy:string;approvals:string[]};
export const DELETION_APPROVALS=3;
// A game as the edit log records it: the score, goals and keepers, without the lineup.
export type RoundSnapshot = Pick<Round,'a'|'b'|'scoreA'|'scoreB'|'winner'|'exit'|'goals'|'keepers'>;
export type DayLogAction = 'editRound'|'undoRound'|'insertRound'|'addAttendee'|'removeAttendee'|'requestDayDeletion'|'approveDayDeletion'|'cancelDayDeletion'|'deleteDay'|'resetVoting';
export type BoardLogAction = 'removePost'|'removeComment'|'removeMessage';
export type LogAction = DayLogAction|BoardLogAction|'transferPlayer'|'startLeague';
// Admin-only history of corrections and deletions, newest first. by and player are player ids; date keeps an entry readable once its day is gone.
export type DayLogEntry = {id:string;at:string;by:string;action:DayLogAction;dayId:string;date:string;roundId?:string;player?:string;before?:RoundSnapshot;after?:RoundSnapshot};
// An admin removing someone else's board post, board comment or chat message. author is a player id; the text is never kept.
export type BoardLogEntry = {id:string;at:string;by:string;action:BoardLogAction;team:Team;author:string};
// An admin moving a player between teams: permanently, or on loan through `until`. player is a player id.
export type TransferLogEntry = {id:string;at:string;by:string;action:'transferPlayer';player:string;from:Team;to:Team;until?:string};
// The owner starting a new league. league is its name.
export type LeagueLogEntry = {id:string;at:string;by:string;action:'startLeague';league:string};
export type LogEntry = DayLogEntry|BoardLogEntry|TransferLogEntry|LeagueLogEntry;
// A league, oldest first in Club.leagues. start is the club-local date of its first matchday; a matchday belongs to the last league
// that started on or before its date. teams copies the teams as they were when the league ended, so past results keep their names.
export type League = {id:string;name:string;start:string;teams?:Record<Team,TeamInfo>};
export const LOG_LIMIT=500;
// Team boards: each team's private discussion. Authors are player ids, created times are unix milliseconds,
// and reactions map an emoji to the players who chose it.
export const BOARD_REACTIONS=['👍','❤️','😂','🔥','⚽','👏'] as const;
export type BoardReaction=typeof BOARD_REACTIONS[number];
export const BOARD_LIMITS={post:2000,comment:1000,postImages:4,commentImages:1,comments:50,page:20} as const;
export type BoardReactions=Partial<Record<BoardReaction,string[]>>;
export type BoardComment={id:string;author:string;body:string;createdAt:number;image:string|null;reactions:BoardReactions};
export type BoardPost={id:string;team:Team;author:string;body:string;createdAt:number;images:string[];reactions:BoardReactions;comments:BoardComment[]};
// next is the cursor for the following page, or null on the last page.
export type BoardPage={posts:BoardPost[];next:string|null};
// Chats: each team's private, text-only conversation, plus one for the admins and the owner (ADMIN_CHAT).
// version moves on every send and delete; refreshIn is how many seconds the server asks the client to wait
// before its next poll.
export const ADMIN_CHAT='admins';
export type ChatRoom=Team|typeof ADMIN_CHAT;
export const CHAT_LIMITS={message:1000,page:50,window:500} as const;
// image is the R2 key of the message's photo, if it has one; body is empty for a photo sent without text.
export type ChatMessage={id:string;author:string;body:string;image:string|null;createdAt:number};
export type ChatPage={version:number;refreshIn:number}&({unchanged:true}|{unchanged?:undefined;messages:ChatMessage[];next:string|null});
// adminId is the owner's account: the only person who can grant or remove admin rights. admins and fairPlayVoters hold player ids.
export type Club = {adminId:string;admins:string[];fairPlayVoters?:string[];teams:Record<Team,TeamInfo>;players:Player[];days:Day[];log?:LogEntry[];leagues?:League[]};
// A vote's participation count, whether the visitor has voted, and the tally once voting closes, highest first.
// Player-of-the-day tallies reach admins only; everyone gets that day's score lines once voting closes.
export type PollResult = {count:number;voted:boolean;tally:{candidate:string;votes:number}[]};
// One player's line for a closed day. conceded is null for players whose goals conceded don't count.
export type CombinedScore = {candidate:string;score:number;games:number;goals:number;assists:number;conceded:number|null;points:number;votes:number};
// fairPlayVoters is the whole list for admins, and for anyone else only themselves if they are one.
export type PublicClub = {invitation?:{name:string;team:Team};players:Player[];days:Day[];leagues?:League[];revision:number;initialized:boolean;isAdmin:boolean;isOwner:boolean;owner:string|null;admins:string[];fairPlayVoters:string[];teams:Record<Team,TeamInfo>;me:string|null;log?:LogEntry[];polls:Record<string,PollResult&{fairPlay:PollResult;scores?:CombinedScore[]}>};
export const emptyClub:PublicClub={players:[],days:[],revision:0,initialized:false,isAdmin:false,isOwner:false,owner:null,admins:[],fairPlayVoters:[],teams:DEFAULT_TEAMS,me:null,polls:{}};
// A club that has never started a second league has one, holding every matchday.
export function leaguesOf(leagues:League[]|undefined):League[]{return leagues?.length?leagues:[{id:'first',name:'League 1',start:''}];}
export function leagueOf(leagues:League[],date:string){return leagues.findLast(l=>l.start<=date)??leagues[0];}
export function leagueDays<D extends Pick<Day,'date'>>(leagues:League[],league:League,days:D[]){return days.filter(d=>leagueOf(leagues,d.date).id===league.id);}
// Teams with no attending player among `ids`: a matchday needs all three teams present.
export function teamsWithout(ids:string[],players:{id:string;team:Team}[]){return TEAMS.filter(t=>!players.some(p=>p.team===t&&ids.includes(p.id)));}
// Active players attending a day: who can be voted for, in either vote.
export function voteCandidates(players:Player[],day:Day){return day.roster.filter(r=>players.find(p=>p.id===r.id)?.active!==false);}
export type ReadyDay = Day&{opening:[Team,Team];firstExit:Team};
export const isReady=(day:Day):day is ReadyDay=>!!day.opening&&!!day.firstExit;
export function nextMatch(day:ReadyDay):{a:Team;b:Team;waiting:Team;incumbent:Team} {
  const last=day.rounds.at(-1);
  if(!last){const [a,b]=day.opening;return {a,b,waiting:TEAMS.find(t=>t!==a&&t!==b)!,incumbent:day.firstExit};}
  const survivor=last.a===last.exit?last.b:last.a;
  const waiting=TEAMS.find(t=>t!==last.a&&t!==last.b)!;
  return {a:survivor,b:waiting,waiting:last.exit,incumbent:survivor};
}
// The team that had stayed on longer when round `index` was played: the first draw exit for the opening game,
// otherwise whichever of that round's teams also played the game before it. Stored teams never change, so this
// holds even after an earlier result is corrected.
export function incumbentAt(day:ReadyDay,index:number):Team {
  const round=day.rounds[index],previous=day.rounds[index-1];
  if(!previous)return day.firstExit;
  return round.a===previous.a||round.a===previous.b?round.a:round.b;
}
export const snapshot=({a,b,scoreA,scoreB,winner,exit,goals,keepers}:Round):RoundSnapshot=>({a,b,scoreA,scoreB,winner,exit,goals,keepers});
// A played matchday is deleted only through approvals; an unplayed one can simply be cancelled.
export const isPlayed=(day:Day)=>day.rounds.length>0||day.poll!=='ready';
export function result(a:Team,b:Team,scoreA:number,scoreB:number,incumbent:Team){
  const winner=scoreA===scoreB?null:scoreA>scoreB?a:b;
  return {winner,exit:winner?(winner===a?b:a):incumbent};
}
// League table: 3 points a win, 1 a draw; ranked by points, then goal difference, then goals scored.
export function teamStats(days:Day[]){
  const stats=TEAMS.map(team=>({team,played:0,points:0,wins:0,losses:0,draws:0,gf:0,ga:0,gd:0,form:[] as string[]}));
  for(const d of [...days].sort((a,b)=>a.date.localeCompare(b.date)))for(const r of d.rounds)for(const s of stats){
    if(r.a!==s.team&&r.b!==s.team)continue;
    const f=r.a===s.team?r.scoreA:r.scoreB, a=r.a===s.team?r.scoreB:r.scoreA;
    s.played++;s.gf+=f;s.ga+=a;s.gd=s.gf-s.ga;
    if(f>a)s.wins++;else if(f<a)s.losses++;else s.draws++;s.points=3*s.wins+s.draws;
    s.form.push(f>a?'W':f<a?'L':'D');
  }
  return stats.sort((a,b)=>b.points-a.points||b.gd-a.gd||b.gf-a.gf);
}
// Team points each player earned in the games they played: 3 for a win and 1 for a draw for the team they were on that day,
// in each league and across all of them, highest total first. teams lists the teams they earned them for in each league,
// so a player who moved or went on loan keeps the points they won for their old team.
export type PlayerTeamPointsLine = {candidate:string;byLeague:Record<string,number>;teams:Record<string,Team[]>;total:number};
export function teamPointsByPlayer(leagues:League[],days:Day[]):PlayerTeamPointsLine[]{
  const lines=new Map<string,PlayerTeamPointsLine>();
  for(const d of days){const league=leagueOf(leagues,d.date).id;
    for(const r of d.rounds)for(const pid of r.lineup){const team=d.roster.find(x=>x.id===pid)?.team;if(team!==r.a&&team!==r.b)continue;
      const f=team===r.a?r.scoreA:r.scoreB,o=team===r.a?r.scoreB:r.scoreA,points=f>o?3:f===o?1:0;
      const line=lines.get(pid)??{candidate:pid,byLeague:Object.fromEntries(leagues.map(l=>[l.id,0])),teams:Object.fromEntries(leagues.map(l=>[l.id,[] as Team[]])),total:0};
      line.byLeague[league]+=points;line.total+=points;if(!line.teams[league].includes(team))line.teams[league].push(team);lines.set(pid,line);}}
  return [...lines.values()].sort((a,b)=>b.total-a.total);
}
// A team's place in a ranked table, shared by teams level on points, goal difference and goals; null before it has played.
export function tablePosition(table:ReturnType<typeof teamStats>,team:Team){const s=table.find(x=>x.team===team);return s?.played?table.findIndex(x=>x.points===s.points&&x.gd===s.gd&&x.gf===s.gf)+1:null;}
// attended counts played matchdays (at least one round) the player was marked attending; attendance is that share as a whole percent.
export function playerStats(players:Player[],days:Day[]){
  const playedDays=days.filter(d=>d.rounds.length);
  return players.map(p=>{
    let played=0,wins=0,goals=0,assists=0;const attended=playedDays.filter(d=>d.roster.some(x=>x.id===p.id)).length;
    for(const d of days){const team=d.roster.find(x=>x.id===p.id)?.team;
      for(const r of d.rounds){if(r.lineup.includes(p.id)){played++;if(r.winner===team)wins++;}
        for(const g of r.goals){if(!g.ownGoal&&g.scorer===p.id)goals++;if(!g.ownGoal&&g.assist===p.id)assists++;}}
    }
    return {...p,played,wins,goals,assists,attended,attendance:playedDays.length?Math.round(attended/playedDays.length*100):0};
  }).sort((a,b)=>b.goals-a.goals||b.assists-a.assists||b.wins-a.wins||a.name.localeCompare(b.name));
}
// The keepers a new game starts with: each team's keeper from the last game it played, if that game had one.
export function carriedKeepers(rounds:Round[],a:Team,b:Team):Keepers{
  const keepers:Keepers={};
  for(const t of [a,b]){const keeper=rounds.findLast(r=>r.a===t||r.b===t)?.keepers?.[t];if(keeper)keepers[t]=keeper;}
  return keepers;
}
export function dateLabel(date:string,short=false){return new Intl.DateTimeFormat('en-CA',{month:short?'short':'long',day:'numeric',...(short?{}:{year:'numeric'}),timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));}
// A game being played pitch-side, kept on the organiser's device until it is saved as a round.
export type GameDraft = {lineup:string[];goals:Goal[];keepers:Keepers;elapsed:number;startedAt:number|null};
export const GAME_MS=10*60*1000;
export const freshDraft=(lineup:string[],keepers:Keepers={}):GameDraft=>({lineup,goals:[],keepers,elapsed:0,startedAt:null});
export const draftKey=(dayId:string,game:number)=>`hrsc-game:${dayId}:${game}`;
export function gameClock(draft:GameDraft,now:number){return Math.max(0,GAME_MS-draft.elapsed-(draft.startedAt===null?0:now-draft.startedAt));}
export function roundPayload(draft:GameDraft,a:Team,b:Team){return {scoreA:draft.goals.filter(g=>g.team===a).length,scoreB:draft.goals.filter(g=>g.team===b).length,goals:draft.goals,lineup:draft.lineup,keepers:draft.keepers};}
export const MAX_SERIES_DAYS=52;
export function validDate(date:string){const d=new Date(date+'T12:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(date)&&!isNaN(d.valueOf())&&d.toISOString().slice(0,10)===date;}
// Every date from `from` to `to` inclusive that falls on from's weekday.
export function weeklyDates(from:string,to:string){const dates:string[]=[];for(const d=new Date(from+'T12:00:00Z');d.toISOString().slice(0,10)<=to;d.setUTCDate(d.getUTCDate()+7))dates.push(d.toISOString().slice(0,10));return dates;}
// Whole years since a birth year and month (1-12) as of `today` (YYYY-MM-DD). Only the month is known, so the birthday counts as reached from the first of its month.
export function ageFrom(year:number|null|undefined,month:number|null|undefined,today:string){if(!year||!month)return null;const [y,m]=today.split('-').map(Number);return y-year-(m<month?1:0);}
export function isBirthMonth(p:Pick<Player,'birthMonth'>,today:string){return !!p.birthMonth&&Number(today.slice(5,7))===p.birthMonth;}
// A captain who leaves their team or the active roster stops being its captain.
export function dropCaptaincy(club:Pick<Club,'teams'>,p:Player){for(const t of TEAMS)if(club.teams[t].captain===p.id&&(p.active===false||p.team!==t))delete club.teams[t].captain;}
// Sends every player whose loan ended before `today` back to their home team, and returns how many went back.
export function returnLoans(club:Pick<Club,'teams'|'players'>,today:string){
  let returned=0;
  for(const p of club.players)if(p.loan&&p.loan.until<today){p.team=p.loan.home;delete p.loan;dropCaptaincy(club,p);returned++;}
  return returned;
}
export function clubToday(){return new Date().toLocaleDateString('en-CA',{timeZone:'America/Edmonton'});}
// Today's match day, else the next upcoming one, else the most recent.
export function currentDay(days:Day[],today:string){const sorted=[...days].sort((a,b)=>a.date.localeCompare(b.date));return sorted.find(d=>d.date>=today)??sorted.at(-1);}
// Played matchdays (at least one round) before today, newest first.
export function pastMatchdays(days:Day[],today:string){return days.filter(d=>d.date<today&&d.rounds.length).sort((a,b)=>b.date.localeCompare(a.date));}
// The matchday page's sections. Live is the admins' scoring board, from the day itself on, so games can still be recorded after the session.
export type MatchdaySection='results'|'live'|'vote';
export function matchdaySections(day:Day,today:string,isAdmin:boolean):MatchdaySection[]{return isAdmin&&day.date<=today?['live','vote','results']:['vote','results'];}
// The section a matchday opens on: Live for admins during the session, Vote while voting is open, otherwise Results.
export function defaultSection(day:Day,today:string,isAdmin:boolean):MatchdaySection{return isAdmin&&day.date===today&&day.poll!=='closed'&&!day.ended?'live':day.poll==='open'?'vote':'results';}
// Every matchday oldest first, marked past, today or upcoming; live is today's set-up session before voting closes or the day is ended.
export function dateStrip(days:Day[],today:string){return [...days].sort((a,b)=>a.date.localeCompare(b.date)).map(day=>({day,when:day.date<today?'past' as const:day.date===today?'today' as const:'upcoming' as const,live:day.date===today&&isReady(day)&&day.poll!=='closed'&&!day.ended}));}
// Home's one button for a matchday: Vote now while voting is open, Follow it live during today's set-up session,
// See results once it is played, otherwise a preview of the day.
export function homeAction(day:Day,today:string):'vote'|'live'|'results'|'preview'{return day.poll==='open'?'vote':day.date===today&&isReady(day)&&day.poll!=='closed'&&!day.ended?'live':isPlayed(day)?'results':'preview';}
// The teams at the top of a matchday's own table; level teams share the day.
export function dayWinners(day:Day){const table=teamStats([day]);return table.filter(s=>tablePosition(table,s.team)===1).map(s=>s.team);}
// Scoring values: a goal or an assist is worth the average of its scorer's position value and tier value. Tier 1 is the
// strongest group, so its goals are worth least. Keepers and defenders start from a base and lose points per goal conceded.
const POSITION_POINTS:Record<ScoringPosition,{goal:number;assist:number}>={Goalkeeper:{goal:15,assist:10},Defender:{goal:12,assist:8},Midfielder:{goal:8,assist:5},Forward:{goal:5,assist:4}};
const TIER_POINTS:Record<Tier,{goal:number;assist:number}>={1:{goal:5,assist:4},2:{goal:7,assist:5},3:{goal:10,assist:7},4:{goal:13,assist:10},5:{goal:15,assist:10}};
const DEFENCE_BASE:Partial<Record<ScoringPosition,number>>={Goalkeeper:20,Defender:15};
const CONCEDED_PENALTY=2,GAME_POINTS=1,DEFAULT_TIER:Tier=3;
// A player's scoring until an admin sets it: tier 3, and the position from their profile, with an all-rounder counted as a midfielder.
export function scoringOf(p:Player):{position:ScoringPosition;tier:Tier}{return {position:p.scoringPosition??(SCORING_POSITIONS.find(x=>x===p.position)??'Midfielder'),tier:p.tier??DEFAULT_TIER};}
// Each active attending player's combined score for a day, highest first: stat points and votes, each divided by the day's
// highest and worth 50, out of 100. Goals conceded are those against the player's team in the games they played; own goals
// count against the conceding team but earn nobody points. A defensive score can go below zero.
// A closed day uses the positions and tiers frozen on it when voting closed; any other day, the current ones.
export function dayScores(day:Day,players:Player[],tally:{candidate:string;votes:number}[]){
  const lines=voteCandidates(players,day).map(r=>{
    const p=players.find(x=>x.id===r.id)!,{position,tier}=day.scoring?.[p.id]??scoringOf(p);let goals=0,assists=0,games=0,conceded=0;
    for(const round of day.rounds){
      if(round.lineup.includes(p.id)){games++;conceded+=round.goals.filter(g=>g.team!==r.team).length;}
      for(const g of round.goals)if(!g.ownGoal){if(g.scorer===p.id)goals++;if(g.assist===p.id)assists++;}
    }
    const goal=(POSITION_POINTS[position].goal+TIER_POINTS[tier].goal)/2,assist=(POSITION_POINTS[position].assist+TIER_POINTS[tier].assist)/2,base=DEFENCE_BASE[position];
    const points=goals*goal+assists*assist+games*GAME_POINTS+(base===undefined?0:base-CONCEDED_PENALTY*conceded);
    return {id:p.id,position,goals,assists,games,conceded,concededCounts:base!==undefined,goalValue:goal,assistValue:assist,base,points,votes:tally.find(t=>t.candidate===p.id)?.votes??0};
  });
  const maxPoints=Math.max(0,...lines.map(l=>l.points)),maxVotes=Math.max(0,...lines.map(l=>l.votes));
  return lines.map(l=>{const statScore=maxPoints?50*l.points/maxPoints:0,voteScore=maxVotes?50*l.votes/maxVotes:0;return {...l,statScore,voteScore,score:statScore+voteScore}}).sort((a,b)=>b.score-a.score);
}
// The score lines everyone sees for a closed day, highest first, with scores and stat points to one decimal. Tiers stay out.
export function scoreLines(day:Day,players:Player[],tally:{candidate:string;votes:number}[]):CombinedScore[]{
  const tenth=(n:number)=>Math.round(n*10)/10;
  return dayScores(day,players,tally).map(l=>({candidate:l.id,score:tenth(l.score),games:l.games,goals:l.goals,assists:l.assists,conceded:l.concededCounts?l.conceded:null,points:tenth(l.points),votes:l.votes}));
}
// A player's stat points as the working that reaches them: the points for their goals and assists as one total (the
// per-goal and per-assist weights would show the player's tier), the game points, and for keepers and defenders the
// base minus the penalty per goal conceded.
export function pointsFormula(line:Pick<ReturnType<typeof dayScores>[number],'goals'|'assists'|'games'|'goalValue'|'assistValue'|'base'|'conceded'|'points'>){
  const count=(n:number,noun:string)=>n+' '+noun+(n===1?'':'s'),num=(n:number)=>String(Math.round(n*10)/10);
  const scoring=num(line.goals*line.goalValue+line.assists*line.assistValue)+' ('+count(line.goals,'goal')+', '+count(line.assists,'assist')+')';
  const terms=[scoring,count(line.games,'game')+' × '+GAME_POINTS];
  if(line.base!==undefined)terms.push(line.base+' base − '+line.conceded+' conceded × '+CONCEDED_PENALTY);
  return terms.join(' + ')+' = '+num(line.points);
}
// Player of the season: on each closed day the top three combined scores earn 3, 2 and 1 points. Tied scores share a place,
// so two joint winners both earn 3 and the next player is third. A score of zero earns nothing.
export const SEASON_POINTS=[3,2,1] as const;
export type SeasonLine = {candidate:string;points:number;first:number;second:number;third:number};
export function playerOfTheSeason(days:Pick<Day,'id'|'poll'>[],polls:Record<string,{scores?:CombinedScore[]}>):SeasonLine[]{
  const lines=new Map<string,SeasonLine>();
  for(const day of days.filter(d=>d.poll==='closed')){const scores=polls[day.id]?.scores??[];
    for(const s of scores){const place=scores.filter(x=>x.score>s.score).length;if(s.score<=0||place>=SEASON_POINTS.length)continue;
      const line=lines.get(s.candidate)??{candidate:s.candidate,points:0,first:0,second:0,third:0};
      line.points+=SEASON_POINTS[place];line[(['first','second','third'] as const)[place]]++;lines.set(s.candidate,line);}}
  return [...lines.values()].sort((a,b)=>b.points-a.points||b.first-a.first||b.second-a.second||b.third-a.third);
}
// Each player's stat points averaged over the closed matchdays in the period they were scored on, highest first.
export type AverageLine = {candidate:string;matchdays:number;average:number};
export function averageStatPoints(days:Pick<Day,'id'|'poll'>[],polls:Record<string,{scores?:CombinedScore[]}>):AverageLine[]{
  const totals=new Map<string,{matchdays:number;points:number}>();
  for(const day of days.filter(d=>d.poll==='closed'))for(const s of polls[day.id]?.scores??[]){
    const total=totals.get(s.candidate)??{matchdays:0,points:0};total.matchdays++;total.points+=s.points;totals.set(s.candidate,total);}
  return [...totals].map(([candidate,t])=>({candidate,matchdays:t.matchdays,average:t.points/t.matchdays})).sort((a,b)=>b.average-a.average||b.matchdays-a.matchdays);
}
// Each player's stat points added up over the closed matchdays of each league, with a total across all of them, highest
// total first. A league a player was never scored in counts as 0.
export type LeaguePointsLine = {candidate:string;byLeague:Record<string,number>;total:number};
export function pointsByLeague(leagues:League[],days:Pick<Day,'id'|'date'|'poll'>[],polls:Record<string,{scores?:CombinedScore[]}>):LeaguePointsLine[]{
  const lines=new Map<string,LeaguePointsLine>();
  for(const day of days.filter(d=>d.poll==='closed')){const league=leagueOf(leagues,day.date).id;
    for(const s of polls[day.id]?.scores??[]){
      const line=lines.get(s.candidate)??{candidate:s.candidate,byLeague:Object.fromEntries(leagues.map(l=>[l.id,0])),total:0};
      line.byLeague[league]+=s.points;line.total+=s.points;lines.set(s.candidate,line);}}
  return [...lines.values()].sort((a,b)=>b.total-a.total);
}
// A player's stat points on each closed matchday they were scored on, oldest first.
export function pointsByMatchday(days:Pick<Day,'id'|'date'|'poll'>[],polls:Record<string,{scores?:CombinedScore[]}>,player:string){
  return days.filter(d=>d.poll==='closed').sort((a,b)=>a.date.localeCompare(b.date)).flatMap(d=>{const line=polls[d.id]?.scores?.find(s=>s.candidate===player);return line?[{date:d.date,points:line.points}]:[];});
}
// Player of the day: everyone tied on the highest combined score, if it is above zero. Scores arrive highest first.
export function bestPlayers(scores:CombinedScore[]){const top=scores[0]?.score??0;return top>0?scores.filter(s=>s.score===top):[];}
// The fair play award: everyone tied on the most votes. A closed poll's tally arrives sorted by votes, highest first.
export function awardWinners(tally:{candidate:string;votes:number}[]){const max=tally[0]?.votes||0;return tally.filter(x=>x.votes===max);}
export function timeLabel(day:Day){return clockLabel(day.start)+'–'+clockLabel(day.end);}
export const VIDEO_HOSTS=['youtube.com','www.youtube.com','youtu.be','vimeo.com','www.vimeo.com','drive.google.com'];
export function isVideoUrl(url:string){try{const u=new URL(url);return u.protocol==='https:'&&VIDEO_HOSTS.includes(u.hostname);}catch{return false;}}
export function embedVideo(url:string){try{const u=new URL(url),youtube=youtubeId(url);if(youtube)return 'https://www.youtube-nocookie.com/embed/'+youtube;
  if(['vimeo.com','www.vimeo.com'].includes(u.hostname)&&/^\d+$/.test(u.pathname.slice(1)))return 'https://player.vimeo.com/video/'+u.pathname.slice(1);
  return null;}catch{return null;}}
function clockLabel(time:string){const [h,m]=time.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');}
const LIGHT_INK='#fffef9',DARK_INK='#173322',PAGE='#fffefa';
// Text drawn on a team-coloured fill: whichever of the club's light or dark ink reads better.
export function teamInk(color:string){return contrast(color,LIGHT_INK)>=contrast(color,DARK_INK)?LIGHT_INK:DARK_INK;}
// CSS variables for a team: its fill, legible ink on that fill, and a text colour legible on the page.
export function teamStyle(t:TeamInfo):Record<string,string>{return {'--team-color':t.color,'--team-ink':teamInk(t.color),'--team-text':contrast(t.color,PAGE)>=3?t.color:`color-mix(in srgb,${t.color} 45%,${DARK_INK})`};}
function luminance(hex:string){const [r,g,b]=[1,3,5].map(i=>{const c=parseInt(hex.slice(i,i+2),16)/255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;});return 0.2126*r+0.7152*g+0.0722*b;}
function contrast(a:string,b:string){const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+0.05)/(lo+0.05);}
