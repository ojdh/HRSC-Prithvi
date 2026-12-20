'use client';
import { createContext,useCallback,useContext,useEffect,useState,useRef,type CSSProperties,type ClipboardEvent as ReactClipboardEvent,type KeyboardEvent as ReactKeyboardEvent,type PointerEvent as ReactPointerEvent,type ReactNode } from 'react';
import { ChartColumn,CircleQuestionMark,Settings2,UserMinus,UserRoundCheck,MapPin,Sparkles,Activity,CalendarDays,Trophy,Users,UserRound,Vote,Shield,ArrowUpRight,ArrowRight,Plus,ChevronRight,House,Clock3,Check,Upload,Download,LogIn,LogOut,Link2,Undo2,ArrowLeftRight,Info,Target,Goal,Flag,Pencil,Loader2,CheckCircle2,Timer,Cake,Trash2,ZoomIn,History,MessagesSquare,MessageCircle,Bell,BellOff,ImagePlus,RefreshCw,Send,X,Shirt,Share2,Save,Eraser,ShieldCheck,CalendarCheck,Play,Crown,ArrowUp,ArrowDown,ArrowUpDown,ListPlus } from 'lucide-react';
import { SidebarProvider,Sidebar,SidebarContent,SidebarHeader,SidebarFooter,SidebarMenu,SidebarMenuItem,SidebarMenuButton,SidebarTrigger,useSidebar } from '@/components/ui/sidebar';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuSeparator,DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover,PopoverTrigger,PopoverContent } from '@/components/ui/popover';
import { Table,TableHeader,TableRow,TableHead,TableBody,TableCell } from '@/components/ui/table';
import { Empty,EmptyHeader,EmptyTitle,EmptyDescription } from '@/components/ui/empty';
import { AlertDialog,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction } from '@/components/ui/alert-dialog';
import PhoneApp from './phone-app';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import Cropper from 'react-easy-crop';
import { compressPhoto,cropPhoto,type CropArea } from '@/lib/photo-compression';
import { splitLinks,youtubeIds } from '@/lib/links';
import { parseRoute,routeSearch,normalizeRoute,type Route,type View } from '@/lib/routes';
import { FORMATION_LIMITS,LONG_PRESS,PITCH,PITCH_MARKINGS,RUN_KINDS,addSlot,aimStart,canAdd,clearRuns,hasRuns,initials,nudge,pointerSpot,pressIntent,removeSlot,runArrow,setRun,shareFileName,unplaced,type Formation,type FormationSlot,type PitchPoint,type RunKind } from '@/lib/formation';
import { formationImage } from './formation-image';
import { TEAMS,DEFAULT_TEAMS,TIERS,SCORING_POSITIONS,voteCandidates,dayScores,pointsFormula,scoringOf,bestPlayers,playerOfTheSeason,averageStatPoints,pointsByMatchday,pointsByLeague,teamPointsByPlayer,type ScoringPosition,type Tier,type CombinedScore,teamStyle,emptyClub,teamStats,playerStats,nextMatch,dateLabel,timeLabel,isReady,currentDay,clubToday,ageFrom,isBirthMonth,embedVideo,weeklyDates,validDate,teamsWithout,MAX_SERIES_DAYS,freshDraft,draftKey,gameClock,roundPayload,carriedKeepers,type Keepers,isPlayed,DELETION_APPROVALS,leaguesOf,leagueOf,leagueDays,type League,awardWinners,pastMatchdays,homeAction,dayWinners,tablePosition,matchdaySections,defaultSection,dateStrip,type MatchdaySection,BOARD_LIMITS,BOARD_REACTIONS,type BoardPage,type BoardPost,type BoardReaction,type BoardReactions,ADMIN_CHAT,CHAT_LIMITS,type ChatRoom,type ChatMessage,type ChatPage,type GameDraft,type LogEntry,type LogAction,type RoundSnapshot,type Team,type TeamInfo,type Player,type Round,type ReadyDay,type Goal as GoalEntry,type PublicClub,type Day } from '@/lib/club';

// The league table's columns as [heading, full name]; short headings keep the table within a phone's width.
const NAV:readonly (readonly [View,string,typeof House])[]=[['overview','Home',House],['matchdays','Matchdays',CalendarDays],['standings','Table',Trophy],['stats','Stats',ChartColumn],['teams','Teams',Shield],['profile','Me',UserRound]];
// The page the address bar shows now.
const here=()=>parseRoute(location.search);
// Opens a page as a new history entry; replace swaps a section or filter in place. The current route is read from
// the address, so callbacks registered once never act on a stale page. Returns the route now shown.
type RouteOptions={replace?:boolean;state?:{player:true}|null};
function routeTo(next:Route,{replace=false,state=null}:RouteOptions={}):Route{const from=here(),to=normalizeRoute(next),url=location.pathname+routeSearch(to)+location.hash;if(replace)history.replaceState(state,'',url);else if(url!==location.pathname+location.search+location.hash)history.pushState(state,'',url);if(to.view!==from.view)window.scrollTo({top:0,behavior:'smooth'});return to}
// Leaving a formation with unsaved changes asks first. unsaved is set by the formation builder.
// changesPage: whether going to `next` leaves the page or section shown at `from`, as opposed to opening a player card over it.
function changesPage(from:Route,next:Route){const to=normalizeRoute(next);return to.view!==from.view||to.team!==from.team||to.tab!==from.tab}
function leaveFormation(unsaved:{current:boolean},confirm:Confirm,proceed:()=>void){confirm({title:'Leave without saving?',description:'Your changes to this formation have not been saved and will be lost.',action:()=>{unsaved.current=false;proceed()}})}
// Opens a route as routeTo does, after asking when it would leave unsaved formation changes.
function openRoute(next:Route,options:RouteOptions,unsaved:{current:boolean},confirm:Confirm,show:(route:Route)=>void){const open=()=>show(routeTo(next,options));if(unsaved.current&&changesPage(here(),next))leaveFormation(unsaved,confirm,open);else open()}
type Action=(action:string,body?:Record<string,unknown>)=>Promise<Record<string,any>|null>;
function AnimatedNumber({value,pad=0}:{value:number;pad?:number}){
  const [shown,setShown]=useState(0),[moving,setMoving]=useState(false);
  const previous=useRef(0);
  useEffect(()=>{
    const from=previous.current;previous.current=value;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||from===value){setShown(value);return;}
    let frame=0,start=0;setMoving(true);
    const tick=(time:number)=>{if(!start)start=time;const progress=Math.min((time-start)/650,1);setShown(Math.round(from+(value-from)*(1-Math.pow(1-progress,3))));if(progress<1)frame=requestAnimationFrame(tick);else setMoving(false);};
    frame=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(frame);
  },[value]);
  return <span className={'animated-number'+(moving?' is-changing':'')} aria-label={String(value)}><span aria-hidden="true">{String(shown).padStart(pad,'0')}</span></span>;
}
function Avatar({p,size=''}:{p?:Player;size?:string}){return <span className={'avatar '+size}>{p?.photo?<img src={'/api/photo?key='+encodeURIComponent(p.photo)} alt={p.name}/>:p?.name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase()||'HP'}</span>}
const TeamsCtx=createContext(DEFAULT_TEAMS);
// Opens a team page or a player card from anywhere in the app.
const LinksCtx=createContext<{team:(team:Team)=>void;player:(id:string)=>void}>({team:()=>{},player:()=>{}});
// Whether the open formation has unsaved changes, so the app asks before leaving it.
const UnsavedCtx=createContext<(dirty:boolean)=>void>(()=>{});
function TeamLink({team,className='',children}:{team:Team;className?:string;children?:ReactNode}){const teamInfo=useContext(TeamsCtx),open=useContext(LinksCtx);return <button type="button" className={'team-link team-name '+className} style={teamVars(teamInfo[team])} onClick={()=>open.team(team)}>{children??teamInfo[team].name}</button>}
// A player's name that opens their card; a player no longer on the roster stays plain text.
function PlayerLink({id,players,fallback='Club player'}:{id:string|null;players:Player[];fallback?:string}){const open=useContext(LinksCtx),p=players.find(x=>x.id===id);return p?<button type="button" className="player-link" onClick={()=>open.player(p.id)}>{p.name}</button>:<>{fallback}</>}
const teamVars=(t:TeamInfo)=>teamStyle(t) as CSSProperties;
function Crest({team}:{team:Team}){const teamInfo=useContext(TeamsCtx),photo=teamInfo[team].photo;return <span className={'team-crest'+(photo?' has-photo':'')} data-team={team} style={teamVars(teamInfo[team])}>{photo?<img src={'/api/photo?key='+encodeURIComponent(photo)} alt={teamInfo[team].name}/>:teamInfo[team].letter}</span>}
function Picker({value,onChange,options,label,className='',disabled=false}:{value:string;onChange:(v:string)=>void;options:{value:string;label:string}[];label:string;className?:string;disabled?:boolean}){return <Select value={value} onValueChange={onChange} disabled={disabled}><SelectTrigger aria-label={label} className={className}><SelectValue placeholder={label}/></SelectTrigger><SelectContent>{options.map(o=><SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent></Select>}
const teamOptions=(teamInfo:Record<Team,TeamInfo>)=>TEAMS.map(t=>({value:t,label:teamInfo[t].name}));
function NoData({title,children}:{title:string;children?:ReactNode}){return <Empty className="empty-state"><Flag/><EmptyHeader><EmptyTitle>{title}</EmptyTitle><EmptyDescription>{children}</EmptyDescription></EmptyHeader></Empty>}
function SideNav({view,navigate}:{view:View;navigate:(v:View)=>void}){const {setOpenMobile}=useSidebar();return <Sidebar className="club-sidebar" style={{'--sidebar-width':'238px'} as CSSProperties}><SidebarHeader className="p-0"><a className="brand" href="/" aria-label="Prithvi FC homepage"><span className="brand-mark"><span>HR</span><small>SC</small></span><div><div className="brand-title">HRSC–PRITHVI</div><div className="brand-sub">THE WINTER LEAGUE</div></div></a></SidebarHeader><SidebarContent className="overflow-x-hidden"><SidebarMenu>{NAV.map(([id,label,Icon])=><SidebarMenuItem key={id}><SidebarMenuButton className="nav-button" isActive={view===id} onClick={()=>{navigate(id);setOpenMobile(false)}}><Icon/><span>{label}</span></SidebarMenuButton></SidebarMenuItem>)}</SidebarMenu></SidebarContent></Sidebar>}

export default function ClubApp({identity,signInUrl}:{identity:{name:string}|null;signInUrl:string}){
  const [data,setData]=useState<PublicClub>(emptyClub),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [editingRound,setEditingRound]=useState<Round|null>(null);
  // The open page lives in the address bar; this mirrors it so Back, Forward and shared links restore it.
  const [route,setRoute]=useState<Route>({view:'overview'}),[scope,setScope]=useState('');
  const {view}=route,dayId=route.day??'';
  const [modal,setModal]=useState(''),[editing,setEditing]=useState<Player|null>(null),[editingTeam,setEditingTeam]=useState<Team>('red'),[invite,setInvite]=useState(''),[setupKey,setSetupKey]=useState(''),[copyValue,setCopyValue]=useState(''),[copyNote,setCopyNote]=useState('');
  const [cropping,setCropping]=useState<File|null>(null);
  const [confirm,setConfirm]=useState<{title:string;description:string;action:()=>void}|null>(null);
  const stateRef=useRef(data);stateRef.current=data;const teamInfo=data.teams;
  const sortedDays=[...data.days].sort((a,b)=>b.date.localeCompare(a.date));const day=data.days.find(d=>d.id===dayId)||currentDay(data.days,clubToday());const playedDays=sortedDays.filter(d=>d.rounds.length),today=clubToday();
  const activePlayers=data.players.filter(p=>p.active!==false),selectedPlayer=route.player?data.players.find(p=>p.id===route.player):undefined;
  // Stats cover one league, the current one unless another is picked, or one of its matchdays.
  const leagues=leaguesOf(data.leagues),current=leagues[leagues.length-1],currentDays=leagueDays(leagues,current,data.days);
  const scopedDay=data.days.find(d=>d.id===scope),statsLeague=scopedDay?leagueOf(leagues,scopedDay.date):leagues.find(l=>'league:'+l.id===scope)??current;
  const statsDays=scopedDay?[scopedDay]:leagueDays(leagues,statsLeague,data.days),statsTeams=statsLeague.teams??teamInfo;
  // Team pages show the current league: a past league's players were on other teams.
  const teamDays=statsLeague===current?statsDays:currentDays;
  const teams=teamStats(statsDays),players=playerStats(activePlayers,statsDays),me=data.players.find(p=>p.id===data.me);
  const currentTable=teamStats(currentDays);
  const member=!!me&&me.active!==false||data.isOwner;
  // Teams without a team named opens the visitor's own team; visitors without one see all three.
  const team=route.team??(view==='teams'&&member?me?.team:undefined);
  // Me's sections; Club admin is for admins only.
  const meSections:MeSection[]=data.isAdmin?['profile','guide','admin']:['profile','guide'],meSection=meSections.find(s=>s===route.tab)??'profile';
  // The formation builder marks unsaved changes here; leaving its section, team or page then asks first.
  const unsaved=useRef(false),shownRoute=useRef(route),markUnsaved=useCallback((dirty:boolean)=>{unsaved.current=dirty},[]);
  useEffect(()=>{shownRoute.current=route},[route]);
  async function refresh(){try{const r=await fetch('/api/club',{cache:'no-store'});const j=await r.json() as PublicClub & {error?:string};if(!r.ok)throw new Error(j.error);setData(j);setError('');return j as PublicClub;}catch(e){setError(e instanceof Error?e.message:'Unable to load club.');return null;}finally{setLoading(false)}}
  useEffect(()=>{const q=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.slice(1));if(h.get('invite')||q.get('invite')){location.replace('/join?invite='+encodeURIComponent(h.get('invite')||q.get('invite')!));return;}if(q.get('invite_error'))toast.error('This link has been used or is unavailable. Sign in if you already joined, or ask the organiser for your current invite.');if(h.get('setup')){setSetupKey(h.get('setup')!);setModal('setup')}
    // Back or Forward away from a formation with unsaved changes puts its address back and asks first.
    const show=()=>{const next=parseRoute(location.search),from=shownRoute.current;if(unsaved.current&&changesPage(from,next)){history.pushState(history.state,'',location.pathname+routeSearch(from)+location.hash);leaveFormation(unsaved,setConfirm,()=>setRoute(routeTo(next)));return}setRoute(next)};
    show();history.replaceState(history.state,'',location.pathname+routeSearch(parseRoute(location.search))+location.hash);
    window.addEventListener('popstate',show);void refresh();return ()=>window.removeEventListener('popstate',show);},[]);
  const go=(next:Route,options:RouteOptions={})=>openRoute(next,options,unsaved,setConfirm,setRoute);
  function navigate(v:View,id?:string){openRoute({view:v,day:id??here().day},{},unsaved,setConfirm,setRoute)}
  function openPlayer(id:string){go({...here(),player:id},{state:{player:true}})}
  const links={team:(t:Team)=>go({view:'teams',team:t}),player:openPlayer};
  // A card opened in the app closes by going back, so Back never reopens it; one opened from a shared link is dropped from the address.
  function closePlayer(){if((history.state as {player?:boolean}|null)?.player)history.back();else go({...here(),player:undefined},{replace:true})}
  const action:Action=async(a,b={})=>{if(busy)return null;if(!navigator.onLine){toast.error('Reconnect to save changes or vote.');return null;}setBusy(true);try{const r=await fetch('/api/club',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:a,revision:stateRef.current.revision,...b})});const j=await r.json() as Record<string,any>;if(!r.ok){if(r.status===409)await refresh();throw new Error(j.error)}await refresh();return j;}catch(e){toast.error(e instanceof Error?e.message:'Please try again.');return null;}finally{setBusy(false)}};
  useEffect(()=>{const context=(document as unknown as {modelContext?:any}).modelContext;if(!context?.registerTool)return;const life=new AbortController();
    for(const t of [
      {name:'get_club_summary',title:'Read club stats',description:'Read the loaded HRSC–Prithvi standings and recorded match-day totals.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:(input:any)=>{if(input&&Object.keys(input).length)throw new Error('No arguments accepted.');const d=stateRef.current;return {standings:teamStats(d.days),players:d.players.length,days:d.days.map(x=>({date:x.date,rounds:x.rounds.length,voting:x.poll}))}}},
      {name:'open_match_day',title:'Open a match day',description:'Navigate to an existing match day. This does not create or change records.',inputSchema:{type:'object',properties:{dayId:{type:'string'}},required:['dayId'],additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:false},execute:(input:any)=>{if(typeof input?.dayId!=='string'||Object.keys(input).length!==1)throw new Error('Supply dayId.');const d=stateRef.current.days.find(x=>x.id===input.dayId);if(!d)throw new Error('Match day not found.');navigate('matchdays',d.id);return {date:d.date,opened:true}}}
    ]){try{Promise.resolve(context.registerTool(t,{signal:life.signal})).catch(()=>{})}catch{}}
    return ()=>life.abort();},[]);
  async function share(url:string,title:string){try{if(navigator.share){await navigator.share({title,text:title,url});return}await navigator.clipboard.writeText(url);toast.success('Link copied. Paste it into your team chat.');}catch(e){if((e as Error).name!=='AbortError'){setCopyValue(url);setCopyNote('');setModal('copy')}}}
  function toggleAdmin(p:Player){const making=!data.admins.includes(p.id);setConfirm({title:(making?'Make ':'Remove ')+p.name+(making?' an admin?':' as admin?'),description:making?'Admins can manage the roster, teams, match days, scores, voting and videos. Only you can add or remove admins.':'They keep their player profile and stats but lose the admin controls.',action:async()=>{if(await action('setAdmin',{playerId:p.id,admin:making}))toast.success(making?p.name+' is now an admin.':p.name+' is no longer an admin.')}})}
  async function invitePlayer(p:Player){const r=await action('invite',{playerId:p.id});if(r){setCopyValue(location.origin+'/join?invite='+encodeURIComponent(r.invite));setCopyNote(r.access==='added'?p.email+' was added to the club sign-in list.':r.access==='already'?p.email+' is already on the club sign-in list.':'This player has no email, so nobody was added to the club sign-in list. Add their email to give them sign-in access.');setModal('copy')}}
  function voteLink(d:Day){return location.origin+'/winterleague'+routeSearch({view:'matchdays',day:d.id,tab:'vote'})}
  function start(){if(!identity)return;setModal(data.initialized?'day':'setup')}
  function exportStats(){const safe={club:'HRSC–Prithvi',exportedAt:new Date().toISOString(),teams:teamInfo,leagues,players:data.players,matchDays:data.days,teamStats:teamStats(data.days),playerStats:playerStats(data.players,data.days),awards:Object.entries(data.polls).filter(([id])=>data.days.find(d=>d.id===id)?.poll==='closed').map(([id,p])=>({dayId:id,tally:p.tally}))};const url=URL.createObjectURL(new Blob([JSON.stringify(safe,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='hrsc-prithvi-stats.json';a.click();URL.revokeObjectURL(url)}
  function authLink(){return location.pathname+location.search+location.hash}
  function SignIn(){return <a className="primary-btn" href={signInUrl} onClick={e=>{e.currentTarget.href=authLink()}} target="_top"><LogIn/>Sign in</a>}
  // The leagues, newest first (all of them only where past leagues can be shown), then the chosen league's played matchdays.
  function Scope({pastLeagues=true}:{pastLeagues?:boolean}){const league=pastLeagues?statsLeague:current,shown=pastLeagues?[...leagues].reverse():[current];
    const value=pastLeagues||statsLeague===current?scope:'';
    return <Picker label="Stats period" className="day-selector" value={value===''?'league:'+current.id:value} onChange={v=>setScope(v==='league:'+current.id?'':v)} options={[...shown.map(l=>({value:'league:'+l.id,label:'All '+l.name})),...leagueDays(leagues,league,playedDays).map(d=>({value:d.id,label:dateLabel(d.date,true)}))]}/>}
  function TeamsGrid(){return <div className="team-grid">{currentTable.map((s,i)=><button className={'team-card rise delay-'+(i+1)} data-team={s.team} style={teamVars(teamInfo[s.team])} key={s.team} onClick={()=>links.team(s.team)}><div className="team-top"><div className="team-title"><Crest team={s.team}/><div><h3>{teamInfo[s.team].name}</h3>{teamInfo[s.team].motto&&<p className="team-motto">{teamInfo[s.team].motto}</p>}</div></div><span className="rank">{s.played?'#'+tablePosition(currentTable,s.team):'—'}</span></div><div className="team-numbers"><div><strong><AnimatedNumber value={s.points} pad={2}/></strong><span>PTS</span></div><div><strong><AnimatedNumber value={s.gf} pad={2}/></strong><span>GOALS</span></div><div><strong><AnimatedNumber value={s.played} pad={2}/></strong><span>PLAYED</span></div></div><div className="team-foot"><span>{activePlayers.filter(p=>p.team===s.team).length} players</span><span>{s.form.length?s.form.slice(-5).map((f,i)=><span className={'form-dot '+f} key={i}>{f}</span>):'—'} <ArrowUpRight className="inline ml-2" size={14}/></span></div></button>)}</div>}

  return <TeamsCtx.Provider value={teamInfo}><LinksCtx.Provider value={links}><UnsavedCtx.Provider value={markUnsaved}><SidebarProvider style={{'--sidebar-width':'238px'} as CSSProperties}><SideNav view={view} navigate={navigate}/><div className="main-shell"><header className="topbar"><div className="breadcrumb"><SidebarTrigger className="mobile-menu"/><span>HRSC–Prithvi</span><ChevronRight size={14}/><strong>{NAV.find(n=>n[0]===view)?.[1]}</strong></div><div className="top-right"><PhoneApp/>{identity?<button className="user-button" onClick={()=>navigate('profile')}><Avatar p={me}/><span className="user-name">{me?.name.split(' ')[0]||identity.name.split(' ')[0]}<small>{data.isOwner?'Club owner':data.isAdmin?'Club admin':'Club member'}</small></span></button>:<a className="secondary-btn" href={signInUrl} onClick={e=>{e.currentTarget.href=authLink()}} target="_top"><LogIn size={15}/>Sign in</a>}</div></header><main className="content" key={view}>
    {error&&<div className="banner error" role="alert"><span>{error}</span><button className="secondary-btn" onClick={()=>refresh()}>Retry</button></div>}
    {!loading&&!error&&!data.initialized&&identity&&modal!=='setup'&&<div className="banner"><span>Welcome, organiser. Set up your club, then add the three squads.</span><button className="primary-btn" onClick={()=>setModal('setup')}>Set up club<ArrowRight/></button></div>}
    {!loading&&data.initialized&&!identity&&<div className="banner guest-banner"><span><strong>Winter league is here.</strong> Sign in to open your player profile and club stats.</span><SignIn/></div>}
    {!loading&&data.initialized&&identity&&!data.me&&<div className="banner guest-banner"><span>Welcome to HRSC–Prithvi. Open your personal player invitation to join the squad.</span><button className="primary-btn" onClick={()=>navigate('profile')}>My invitation<ArrowRight/></button></div>}
    {loading&&<div className="banner" role="status"><span className="flex gap-2 items-center"><Loader2 className="animate-spin" size={16}/>Loading your club…</span></div>}
    {view==='overview'&&<div className="rise"><div className="page-heading"><div><div className="eyebrow">WINTER LEAGUE</div><h1>HRSC–Prithvi</h1><p className="page-intro">Your next matchday, the last result, and your team’s board and chat.</p></div></div>
      <NextUp day={currentDay(data.days,today)} today={today} onOpen={(d,tab)=>go({view:'matchdays',day:d.id,tab})}/>
      <div className="two-columns mt-5"><LastMatchday data={data} day={pastMatchdays(data.days,today)[0]} onOpen={d=>go({view:'matchdays',day:d.id,tab:'results'})}/>{member&&me&&<BoardPreview data={data} team={me.team} onOpen={()=>go({view:'teams',team:me.team,tab:'board'})}/>}{member&&me&&<ChatPreview data={data} room={me.team} onOpen={()=>go({view:'teams',team:me.team,tab:'chat'})}/>}{member&&me&&data.isAdmin&&<ChatPreview data={data} room={ADMIN_CHAT} onOpen={()=>go({view:'profile',tab:'admin'})}/>}</div></div>}
    {view==='standings'&&<TeamsCtx.Provider value={statsTeams}><div className="rise"><div className="page-heading"><div><div className="eyebrow">{statsLeague.name.toUpperCase()} / STANDINGS</div><h1>Team standings</h1><p className="page-intro">Follow the race across the season or a single matchday.</p></div><Scope/></div><TableSection title="The league table"><LeagueTable teams={teams}/></TableSection><TableSection title="Player of the season"><SeasonTable data={data} days={statsDays}/></TableSection><TableSection title="Average stat points"><AverageTable data={data} days={statsDays}/></TableSection><div className="two-columns"><div className="panel"><div className="panel-head"><h2>Golden boot</h2><Goal size={20}/></div><Leaders players={players}/></div><div className="panel"><div className="panel-head"><h2>The playmakers</h2><Target size={20}/></div><Leaders players={players} kind="assists"/></div></div></div></TeamsCtx.Provider>}
    {view==='stats'&&<StatsPage data={data}/>}
    {view==='teams'&&!team&&<div className="rise"><div className="page-heading"><div><div className="eyebrow">WINTER LEAGUE / TEAMS</div><h1>The three sides</h1><p className="page-intro">{'The players behind '+TEAMS.map(t=>teamInfo[t].name).join(', ')+'.'}</p></div></div><TeamsGrid/></div>}
    {view==='teams'&&team&&<TeamPage key={team} data={data} team={team} requested={route.tab} players={playerStats(activePlayers,teamDays)} table={teamStats(teamDays)} season={currentTable} scope={<Scope pastLeagues={false}/>} member={member} busy={busy} action={action} confirm={setConfirm}
      onSection={tab=>go({...here(),tab},{replace:true})} onEditTeam={()=>{setEditingTeam(team);setModal('team')}} onAddPlayer={()=>{setEditing(null);setEditingTeam(team);setModal('player')}} onEditPlayer={p=>{setEditing(p);setModal('player')}} onInvite={invitePlayer} onToggleAdmin={toggleAdmin}/>}
    {view==='matchdays'&&<TeamsCtx.Provider value={(day&&leagueOf(leagues,day.date).teams)||teamInfo}><MatchdayPage data={data} day={day} requested={route.tab} today={today} identity={!!identity} busy={busy} action={action} refresh={refresh} confirm={setConfirm} signIn={<SignIn/>}
      onDay={id=>go({view:'matchdays',day:id})} onSection={tab=>go({...here(),tab},{replace:true})} onModal={setModal} onEditRound={setEditingRound}
      onShare={d=>share(voteLink(d),'HRSC–Prithvi · Vote for player of the day')} onDeleted={()=>go({view:'matchdays'},{replace:true})} onProfile={()=>navigate('profile')}/></TeamsCtx.Provider>}
    {view==='profile'&&<div className="rise"><div className="page-heading"><div><div className="eyebrow">WINTER LEAGUE / ME</div><h1>{ME_SECTIONS[meSection][2]}</h1><p className="page-intro">{ME_SECTIONS[meSection][3]}</p></div>{identity&&<a className="secondary-btn" href="/cdn-cgi/access/logout" target="_top"><LogOut/>Sign out</a>}</div>
      <div className="control-switch" role="group" aria-label="Me sections">{meSections.map(s=>{const [label,Icon]=ME_SECTIONS[s];return <button type="button" key={s} aria-pressed={meSection===s} onClick={()=>go({...here(),tab:s},{replace:true})}><Icon size={18}/>{label}</button>})}</div>
      {meSection==='guide'&&<ClubGuide/>}
      {meSection==='admin'&&data.isAdmin&&<ClubAdmin data={data} busy={busy} action={action} confirm={setConfirm} onNewMatchday={start} onExport={exportStats} onToggleAdmin={toggleAdmin}/>}
      {meSection==='profile'&&(!identity?<div className="panel"><NoData title="Your club identity starts here">Sign in with your email, then use the personal invitation from your organiser to connect your player profile.</NoData><div className="flex justify-center"><SignIn/></div></div>:!me?<div className="panel"><NoData title={(data.invitation||invite)?'Join '+(data.invitation?.name||'your club profile'):'You’re signed in'}>{(data.invitation||invite)?'Connect this player profile to your account.':'Ask your organiser for your personal player invitation. Each invite connects one account to one player.'}</NoData>{(data.invitation||invite)&&<button className="primary-btn mx-auto flex" disabled={busy} onClick={async()=>{if(await action('claim',invite?{token:invite}:{})){setInvite('');history.replaceState(null,'','/winterleague?view=profile');toast.success('Welcome to the club!')}}}>Connect my player profile<ArrowRight/></button>}</div>:<><ProfileStats p={me} data={data} refresh={refresh} confirm={setConfirm}/><div className="player-detail-layout"><div className="panel"><div className="panel-head"><h2>Your player details</h2><UserRound/></div><p className="subtle mb-5">Make this yours. Your team and match stats are managed by the organiser.</p><PlayerForm player={me} admin={false} busy={busy} onSave={async b=>{if(await action('profile',b))toast.success('Your profile is updated.')}}/></div><div className="panel"><div className="panel-head"><h2>Your player photo</h2><Upload/></div><p className="subtle mb-5">JPG, PNG or WebP. Drag and zoom to frame a square portrait; large photos are compressed automatically.</p><div className="action-row"><label className="secondary-btn cursor-pointer"><Upload/>{me.photo?'Replace profile photo':'Upload profile photo'}<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)setCropping(file)}}/></label>{me.photo&&<RemovePhotoButton player={me} onRemoved={refresh}/>}</div></div></div><PhoneNotifications admin={data.isAdmin}/></>)}</div>}
    <footer className="footer"><span>HRSC–PRITHVI <span className="mx-2">/</span> WINTER LEAGUE 2026–27.</span><span><button className="underline" onClick={()=>go({view:'profile',tab:'guide'})}>Club guide</button></span></footer>
  </main><nav className="mobile-dock" aria-label="Main navigation">{NAV.map(([id,label,Icon])=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={20}/><span>{label}</span></button>)}</nav></div>
  <Dialog open={!!modal} onOpenChange={v=>{if(!v&&!busy)setModal('')}}><DialogContent className={'dialog-panel '+(['day','setupDay'].includes(modal)?'wide':'')}><DialogHeader><DialogTitle>{({setup:'Welcome to Winter league.',player:editing?'Edit player':'Add a teammate',day:'Schedule matchdays.',setupDay:'Set up the matchday.',editDay:'Move the matchday.',team:'Edit team.',copy:'Your link is ready.'} as Record<string,string>)[modal]}</DialogTitle><DialogDescription>{({setup:'Use your organiser code once to create your club account.',player:editing?'Admins control all roster details. Use Transfer on the team page to move a player to another team.':'Admins control all roster details and team assignments.',day:'Pick a date and time, or repeat weekly for the season. Attendance is set on the day.',setupDay:'Every active player is marked as attending. Remove anyone who didn’t come under Manage → Attendance.',editDay:'Change the date or time before the matchday is played.',team:'Every admin and player sees the new name and colour.',copy:'Personal invitations belong to one player. Voting links can go in the group chat.'} as Record<string,string>)[modal]}</DialogDescription></DialogHeader>
    {modal==='setup'&&(identity?<SetupForm keyValue={setupKey} name={identity.name} busy={busy} onSave={async b=>{if(await action('initialize',b)){setModal('');history.replaceState(null,'','/winterleague');toast.success('Your club is ready. Add your teammates next.');navigate('teams')}}}/>:<SignIn/>)}
    {modal==='player'&&editing?.photo&&<div className="action-row mb-4"><Avatar p={editing} size="lg"/><RemovePhotoButton player={editing} onRemoved={async()=>{await refresh();setEditing({...editing,photo:null})}}/></div>}
    {modal==='player'&&<PlayerForm player={editing} team={editingTeam} admin busy={busy} onSave={async b=>{if(await action(editing?'editPlayer':'addPlayer',b)){setModal('');toast.success('Player profile saved.')}}}/>}
    {modal==='day'&&<ScheduleForm busy={busy} onSave={async b=>{const r=await action('addDays',b);if(r){setModal('');go({view:'matchdays',day:(r.dayIds as string[])[0]});toast.success((r.dayIds as string[]).length+' matchday'+((r.dayIds as string[]).length>1?'s':'')+' scheduled.'+((r.skipped as string[]).length?' Skipped '+(r.skipped as string[]).map(d=>dateLabel(d,true)).join(', ')+' (already scheduled).':''))}}}/>}
    {modal==='setupDay'&&day&&<SetupDayForm day={day} players={activePlayers} busy={busy} onSave={async b=>{if(await action('setupDay',{dayId:day.id,...b})){setModal('');toast.success('Matchday set up. You can open voting and enter rounds.')}}}/>}
    {modal==='editDay'&&day&&<EditDayForm day={day} busy={busy} onSave={async b=>{if(await action('editDay',{dayId:day.id,...b})){setModal('');toast.success('Matchday moved.')}}}/>}
    {modal==='team'&&<TeamForm team={editingTeam} info={teamInfo[editingTeam]} busy={busy} refresh={refresh} onSave={async b=>{if(await action('editTeam',{team:editingTeam,...b})){setModal('');toast.success('Team updated.')}}}/>}
    {modal==='copy'&&<div className="form-stack">{copyNote&&<p className="help">{copyNote}</p>}<label className="field">Share this link<input value={copyValue} readOnly onFocus={e=>e.currentTarget.select()}/></label><button className="primary-btn" onClick={async()=>{try{await navigator.clipboard.writeText(copyValue);toast.success('Copied.')}catch{toast.info('Select the link above and copy it.')}}}><Link2/>Copy link</button></div>}
  </DialogContent></Dialog>
  {cropping&&<PhotoCropDialog file={cropping} onClose={()=>setCropping(null)} onUploaded={refresh}/>}
  <Dialog open={!!selectedPlayer} onOpenChange={v=>{if(!v)closePlayer()}}><DialogContent className="dialog-panel wide"><DialogHeader><DialogTitle>Player profile</DialogTitle><DialogDescription>Season statistics · HRSC–Prithvi</DialogDescription></DialogHeader>{selectedPlayer&&<ProfileStats p={selectedPlayer} data={data} refresh={refresh} confirm={setConfirm}/>}</DialogContent></Dialog>
  {data.isAdmin&&view==='matchdays'&&day&&isReady(day)&&editingRound&&day.rounds.some(r=>r.id===editingRound.id)&&<EditRoundDialog key={editingRound.id} day={day} round={editingRound} players={data.players} busy={busy} action={action} onClose={()=>setEditingRound(null)}/>}
  <AlertDialog open={!!confirm} onOpenChange={v=>!v&&setConfirm(null)}><AlertDialogContent className="dialog-panel"><AlertDialogHeader><AlertDialogTitle>{confirm?.title}</AlertDialogTitle><AlertDialogDescription>{confirm?.description}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={()=>{confirm?.action();setConfirm(null)}}>Confirm</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog><Toaster position="bottom-right" richColors/>
  </SidebarProvider></UnsavedCtx.Provider></LinksCtx.Provider></TeamsCtx.Provider>
}

function SetupForm({keyValue,name,busy,onSave}:{keyValue:string;name:string;busy:boolean;onSave:(b:Record<string,unknown>)=>void}){const teamInfo=useContext(TeamsCtx);const [key,setKey]=useState(keyValue),[n,setN]=useState(name.includes('@')?'':name),[team,setTeam]=useState<Team>('red');return <form className="form-stack" onSubmit={e=>{e.preventDefault();onSave({key,name:n,team})}}><label className="field">Organiser setup code<input type="password" required value={key} onChange={e=>setKey(e.target.value)} autoComplete="off"/></label><label className="field">Your player name<input required maxLength={60} value={n} onChange={e=>setN(e.target.value)}/></label><label className="field">Your team<Picker label="Your team" value={team} onChange={v=>setTeam(v as Team)} options={teamOptions(teamInfo)}/></label><button disabled={busy} className="primary-btn">{busy?'Creating club…':'Set up my club'}<ArrowRight/></button></form>}
const NOT_SET='none',MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
function ageLabel(p:Player){const age=ageFrom(p.birthYear,p.birthMonth,clubToday());return age===null?'':' · Age '+age}
function BirthdayCake({p}:{p:Player}){return isBirthMonth(p,clubToday())?<span className="birthday-cake" title="Birthday this month"><Cake aria-hidden="true"/><span className="sr-only">Birthday this month</span></span>:null}
function RemovePhotoButton({player,onRemoved}:{player:Player;onRemoved:()=>Promise<unknown>}){
  const [removing,setRemoving]=useState(false);
  async function remove(){setRemoving(true);try{const r=await fetch('/api/photo?player='+encodeURIComponent(player.id),{method:'DELETE'});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'The photo could not be removed. Please try again.');await onRemoved();toast.success('Photo removed.')}catch(err){toast.error((err as Error).message)}finally{setRemoving(false)}}
  return <button type="button" className="text-btn inline-flex items-center gap-1" disabled={removing} onClick={remove}><Trash2 size={16}/>{removing?'Removing…':'Remove photo'}</button>
}
// Frames a chosen photo as a square portrait, then compresses and uploads it as the signed-in player's photo.
function PhotoCropDialog({file,onClose,onUploaded}:{file:File;onClose:()=>void;onUploaded:()=>Promise<unknown>}){
  const [source]=useState(()=>URL.createObjectURL(file)),[crop,setCrop]=useState({x:0,y:0}),[zoom,setZoom]=useState(1),[area,setArea]=useState<CropArea|null>(null),[saving,setSaving]=useState(false);
  function close(){if(saving)return;URL.revokeObjectURL(source);onClose()}
  async function save(){if(!area)return;setSaving(true);try{const form=new FormData();form.set('photo',await compressPhoto(await cropPhoto(file,area)));const r=await fetch('/api/photo',{method:'POST',body:form});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'The photo did not save. Please try again.');await onUploaded();toast.success('Profile photo updated.');URL.revokeObjectURL(source);onClose()}catch(err){toast.error((err as Error).message);setSaving(false)}}
  return <Dialog open onOpenChange={v=>{if(!v)close()}}><DialogContent className="dialog-panel"><DialogHeader><DialogTitle>Frame your photo.</DialogTitle><DialogDescription>Drag to move the photo and zoom to fit your face in the square.</DialogDescription></DialogHeader>
    <div className="photo-cropper"><Cropper image={source} crop={crop} zoom={zoom} maxZoom={4} aspect={1} showGrid={false} onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_,pixels)=>setArea(pixels)}/></div>
    <label className="field photo-zoom"><span className="inline-flex items-center gap-2"><ZoomIn size={16}/>Zoom</span><input type="range" min={1} max={4} step={0.01} value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
    <div className="action-row justify-end"><button type="button" className="secondary-btn" disabled={saving} onClick={close}>Cancel</button><button type="button" className="primary-btn" disabled={saving||!area} onClick={save}>{saving?'Saving photo…':'Save photo'}<Check/></button></div>
  </DialogContent></Dialog>
}
async function teamPhotoForm(team:Team,file:File){const form=new FormData();form.set('target','team');form.set('team',team);form.set('photo',await compressPhoto(file));return form}
function TeamForm({team,info,busy,refresh,onSave}:{team:Team;info:TeamInfo;busy:boolean;refresh:()=>Promise<PublicClub|null>;onSave:(b:TeamInfo)=>void}){
  const [uploading,setUploading]=useState(false);
  async function changePhoto(file:File|null){setUploading(true);try{const r=file?await fetch('/api/photo',{method:'POST',body:await teamPhotoForm(team,file)}):await fetch('/api/photo?team='+team,{method:'DELETE'});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'The photo did not save. Please try again.');await refresh();toast.success(file?'Team photo saved.':'Team photo removed.')}catch(err){toast.error((err as Error).message)}finally{setUploading(false)}}
  const [name,setName]=useState(info.name),[letter,setLetter]=useState(info.letter),[color,setColor]=useState(info.color),[motto,setMotto]=useState(info.motto);
  return <form className="form-grid" onSubmit={e=>{e.preventDefault();onSave({name,letter,color,motto})}}>
    <div className="field full team-preview"><TeamsCtx.Provider value={{...DEFAULT_TEAMS,[team]:{name,letter:letter.toUpperCase()||'?',color,motto,photo:info.photo}}}><Crest team={team}/></TeamsCtx.Provider><strong>{name||'Team name'}</strong></div>
    <div className="field full action-row"><label className="secondary-btn upload-control"><Upload/>{uploading?'Saving photo…':info.photo?'Replace team photo':'Upload team photo'}<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)changePhoto(file)}}/></label>{info.photo&&<button type="button" className="text-btn" disabled={uploading} onClick={()=>changePhoto(null)}>Remove photo</button>}</div>
    <label className="field full">Team name<input required maxLength={30} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="field">Crest letter<input required maxLength={2} value={letter} onChange={e=>setLetter(e.target.value)}/></label>
    <label className="field">Colour<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>
    <label className="field full">Motto<input maxLength={60} value={motto} onChange={e=>setMotto(e.target.value)} placeholder="Optional"/></label>
    <button className="primary-btn full" disabled={busy}>{busy?'Saving…':'Save team'}<Check/></button>
  </form>
}
function PlayerForm({player,team:newTeam='red',admin,busy,onSave}:{player:Player|null;team?:Team;admin:boolean;busy:boolean;onSave:(b:Record<string,unknown>)=>void}){
  const teamInfo=useContext(TeamsCtx);
  const [name,setName]=useState(player?.name||''),[team,setTeam]=useState<Team>(player?.team||newTeam),[position,setPosition]=useState(player?.position||'All-rounder');
  const [birthYear,setBirthYear]=useState(player?.birthYear?String(player.birthYear):NOT_SET),[birthMonth,setBirthMonth]=useState(player?.birthMonth?String(player.birthMonth):NOT_SET);
  const latestYear=Number(clubToday().slice(0,4))-5,picked=(v:string)=>v===NOT_SET?null:Number(v);
  return <form className="form-grid" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const num=(k:string)=>f.get(k)===''?null:Number(f.get(k));onSave({...(admin?{id:player?.id,team}:{}),...(admin&&!player?.linked?{email:String(f.get('email')||'').trim()||null}:{}),name,position,birthYear:picked(birthYear),birthMonth:picked(birthMonth),height:num('height'),district:String(f.get('district')||'').trim()||null})}}>
    <label className="field full">Player name<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
    {admin&&!player&&<label className="field full">Team<Picker label="Team" value={team} onChange={v=>setTeam(v as Team)} options={teamOptions(teamInfo)}/></label>}
    {admin&&!player?.linked&&<label className="field full">Email<input name="email" type="email" maxLength={254} defaultValue={player?.email??''} placeholder="Optional · gets sign-in access when invited"/></label>}
    <label className="field">Birth year<Picker label="Birth year" value={birthYear} onChange={setBirthYear} options={[{value:NOT_SET,label:'Not set'},...Array.from({length:latestYear-1939},(_,i)=>String(latestYear-i)).map(y=>({value:y,label:y}))]}/></label>
    <label className="field">Birth month<Picker label="Birth month" value={birthMonth} onChange={setBirthMonth} options={[{value:NOT_SET,label:'Not set'},...MONTHS.map((m,i)=>({value:String(i+1),label:m}))]}/></label>
    <label className="field full">Height (cm)<input name="height" type="number" min="70" max="250" defaultValue={player?.height??''} placeholder="Optional"/></label>
    <label className="field full">District<input name="district" maxLength={60} defaultValue={player?.district??''} placeholder="e.g. Kathmandu"/></label>
    <label className="field full">Position<Picker label="Position" value={position} onChange={setPosition} options={['Goalkeeper','Defender','Midfielder','Forward','All-rounder'].map(x=>({value:x,label:x}))}/></label>
    <button className="primary-btn full" disabled={busy}>{busy?'Saving…':admin?'Save player':'Save my profile'}<Check/></button>
  </form>
}
function Attendance({players,selected,setSelected}:{players:Player[];selected:string[];setSelected:(s:string[])=>void}){const teamInfo=useContext(TeamsCtx);return <div className="attendance-list">{TEAMS.map(t=><div key={t}><p className="eyebrow mb-2 team-name" style={teamVars(teamInfo[t])}>{teamInfo[t].name}</p>{players.filter(p=>p.team===t).map(p=><label className="checkbox-label" key={p.id}><Checkbox checked={selected.includes(p.id)} onCheckedChange={v=>setSelected(v?[...selected,p.id]:selected.filter(x=>x!==p.id))}/>{p.name}</label>)}{!players.some(p=>p.team===t)&&<p className="help">No players added yet.</p>}</div>)}</div>}
function ScheduleForm({busy,onSave}:{busy:boolean;onSave:(b:Record<string,unknown>)=>void}){
  const today=clubToday();
  const [from,setFrom]=useState(today),[repeat,setRepeat]=useState(false),[to,setTo]=useState(today),[start,setStart]=useState('07:00'),[end,setEnd]=useState('08:30');
  const count=!repeat?1:validDate(from)&&validDate(to)&&to>=from?weeklyDates(from,to).length:0;
  return <form className="form-grid" onSubmit={e=>{e.preventDefault();onSave({from,start,end,...(repeat?{to}:{})})}}>
    <label className="field full">{repeat?'First matchday':'Match date'}<input type="date" required value={from} onChange={e=>{setFrom(e.target.value);if(to<e.target.value)setTo(e.target.value)}}/></label>
    <label className="field">Starts<input type="time" required value={start} onChange={e=>setStart(e.target.value)}/></label>
    <label className="field">Ends<input type="time" required value={end} onChange={e=>setEnd(e.target.value)}/></label>
    <label className="checkbox-label full"><Checkbox checked={repeat} onCheckedChange={v=>setRepeat(!!v)}/>Repeat every week</label>
    {repeat&&<label className="field full">Last matchday<input type="date" required min={from} value={to} onChange={e=>setTo(e.target.value)}/></label>}
    <p className="help full">{count>MAX_SERIES_DAYS?`A series can hold up to ${MAX_SERIES_DAYS} matchdays.`:`Creates ${count} matchday${count===1?'':'s'}. Dates that already have a matchday are skipped. Attendance and opening teams are set on the day.`}</p>
    <button className="primary-btn full" disabled={busy||!count||count>MAX_SERIES_DAYS||end<=start}>{busy?'Saving…':'Schedule'}<ArrowRight/></button>
  </form>
}
// Opening teams for a matchday. Setting it up marks every active player as attending; Manage → Attendance removes anyone who did not come.
function SetupDayForm({day,players,busy,onSave}:{day:Day;players:Player[];busy:boolean;onSave:(b:Record<string,unknown>)=>void}){const teamInfo=useContext(TeamsCtx);const [a,setA]=useState<Team>(day.opening?.[0]??'red'),[b,setB]=useState<Team>(day.opening?.[1]??'black'),[exit,setExit]=useState<Team>(day.firstExit??'red');const empty=isReady(day)?[]:teamsWithout(players.map(p=>p.id),players);return <form className="form-stack" onSubmit={e=>{e.preventDefault();onSave({a,b,firstExit:exit})}}>{!isReady(day)&&<p className="help">All {players.length} active players will be marked as attending. Remove anyone who isn’t here under Manage → Attendance.</p>}<div className="form-grid"><label className="field">Opening team 1<Picker label="Opening team 1" value={a} onChange={v=>{setA(v as Team);setExit(v as Team)}} options={teamOptions(teamInfo)}/></label><label className="field">Opening team 2<Picker label="Opening team 2" value={b} onChange={v=>setB(v as Team)} options={teamOptions(teamInfo).filter(t=>t.value!==a)}/></label><label className="field full">If the opening round is a draw, who exits?<Picker label="Opening draw exit" value={exit} onChange={v=>setExit(v as Team)} options={teamOptions(teamInfo).filter(t=>t.value===a||t.value===b)}/></label></div><p className="help">Opening teams lock when voting opens or the first result is saved. You can enter all scores later.</p>{empty.length>0&&<p className="form-blocker">Every team needs at least one player. Add a player to {empty.map(t=>teamInfo[t].name).join(', ')} on its team page.</p>}<button className="primary-btn" disabled={busy||empty.length>0}>{busy?'Saving…':'Save matchday'}<ArrowRight/></button></form>}
function EditDayForm({day,busy,onSave}:{day:Day;busy:boolean;onSave:(b:Record<string,unknown>)=>void}){const [date,setDate]=useState(day.date),[start,setStart]=useState(day.start),[end,setEnd]=useState(day.end);return <form className="form-grid" onSubmit={e=>{e.preventDefault();onSave({date,start,end})}}><label className="field full">Match date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><label className="field">Starts<input type="time" required value={start} onChange={e=>setStart(e.target.value)}/></label><label className="field">Ends<input type="time" required value={end} onChange={e=>setEnd(e.target.value)}/></label><button className="primary-btn full" disabled={busy||end<=start}>{busy?'Saving…':'Save'}<Check/></button></form>}
function Voting({data,day,busy,action,identity,signIn,share,onProfile,confirm}:{data:PublicClub;day:Day;busy:boolean;action:Action;identity:boolean;signIn:ReactNode;share:()=>void;onProfile:()=>void;confirm:(c:{title:string;description:string;action:()=>void})=>void}){const teamInfo=useContext(TeamsCtx);
  const [picks,setPicks]=useState<Partial<Record<Team,string>>>({});useEffect(()=>setPicks({}),[day.id]);const poll=data.polls[day.id];const voter=day.roster.find(p=>p.id===data.me);
  const fairPlayVoter=!!data.me&&data.fairPlayVoters.includes(data.me)&&data.players.find(p=>p.id===data.me)?.active!==false,fairPlayDue=fairPlayVoter&&!poll?.fairPlay.voted;
  // One player from every team that has another attending player, the voter's own team included; never the voter.
  const eligible=voteCandidates(data.players,day).filter(p=>p.id!==data.me);
  const groups=TEAMS.map(team=>({team,players:eligible.filter(p=>p.team===team)})).filter(g=>g.players.length),chosen=groups.flatMap(g=>picks[g.team]?[g.players.find(p=>p.id===picks[g.team])!]:[]);
  const today=playerStats(data.players,[day]),season=playerStats(data.players,leagueDays(leaguesOf(data.leagues),leagueOf(leaguesOf(data.leagues),day.date),data.days)),name=(pid:string)=>data.players.find(p=>p.id===pid)?.name;const winners=bestPlayers(poll?.scores||[]),fairPlayWinners=awardWinners(poll?.fairPlay.tally||[]);
  const recorded=<div className="panel text-center py-10"><CheckCircle2 className="text-primary mx-auto mb-4" size={42}/><h3 className="text-2xl font-bold">Vote recorded.</h3><p className="subtle mt-2">Your anonymous vote is saved. Results appear when voting closes.</p></div>;
  const fairPlay=<FairPlayBallot key={day.id} data={data} day={day} busy={busy} action={action} confirm={confirm} today={today} season={season}/>;
  return <div><div className="poll-intro"><Trophy className="text-primary" size={32}/><h2>Player of the day.</h2><p>A great goal, a sharp save, or the pass that made it happen. Choose one player from each team, your own included.</p></div>{day.poll==='ready'&&<div className="panel mt-5"><NoData title="Voting has not opened yet">{data.isAdmin?'Set up the matchday under Manage, then open voting. No scores are needed first.':'Come back once your organiser opens voting after the session.'}</NoData></div>}{day.poll==='closed'&&<>{winners.length?<>{winners.map(w=><AwardWinner key={w.candidate} winner={w} joint={winners.length>1} players={data.players}/>)}<ScoreList scores={poll!.scores!} players={data.players}/></>:<div className="panel mt-5"><NoData title="No player of the day">Nobody scored any points or votes in this session.</NoData></div>}{fairPlayWinners.length>0&&<>{fairPlayWinners.map(w=><FairPlayWinner key={w.candidate} winner={w} joint={fairPlayWinners.length>1} players={data.players}/>)}<Tally title="The fair play votes" tally={poll!.fairPlay.tally} players={data.players}/></>}</>}{day.poll==='open'&&<><div className="section-title"><h2>{(!voter||poll?.voted)&&!fairPlayDue?(voter||fairPlayVoter?'Your vote is in.':'Voting is open.'):'Pick your standout players.'}</h2><span className="subtle">{poll?.count||0} / {day.roster.length} votes</span></div>{!identity?<div className="panel"><p className="help mb-4">Sign in with your connected player account to vote.</p>{signIn}</div>:!data.me?<div className="panel"><p className="help mb-4">Use your personal invitation from the organiser to connect your player profile first.</p><button className="primary-btn" onClick={onProfile}>Connect my profile<ArrowRight/></button></div>:!voter?(fairPlayDue?fairPlay:fairPlayVoter?recorded:<div className="panel"><NoData title="You weren’t marked as attending">Only active players on this matchday’s attendance list can vote.</NoData></div>):poll?.voted?(fairPlayDue?<><p className="help mt-2"><CheckCircle2 className="inline mr-1 text-primary" size={16}/>Your player-of-the-day vote is saved. One more: the fair play award.</p>{fairPlay}</>:recorded):<><p className="help">Pick one player from each team. You cannot vote for yourself.</p>{groups.map(({team,players})=><section className="vote-group" key={team} style={teamVars(teamInfo[team])} aria-label={'Vote for a '+teamInfo[team].name+' player'}><h3 className="vote-group-title"><strong className="team-name">{teamInfo[team].name}</strong><span className="subtle">{picks[team]?name(picks[team]):'Pick one'}</span></h3><div className="voting-grid">{players.map(r=><Candidate key={r.id} id={r.id} team={team} players={data.players} today={today} season={season} picked={picks[team]===r.id} onPick={()=>setPicks(v=>({...v,[team]:r.id}))}/>)}</div></section>)}<p className="help">G goals · A assists · W games won</p><button className="primary-btn w-full" disabled={chosen.length!==groups.length||!groups.length||busy} onClick={()=>confirm({title:'Submit your votes?',description:'You are voting for '+chosen.map(p=>name(p.id)+' ('+teamInfo[p.team].name+')').join(', ')+'. Your votes are anonymous and cannot be changed.',action:async()=>{if(await action('vote',{dayId:day.id,candidates:chosen.map(p=>p.id)})){toast.success(fairPlayVoter?'Your votes are saved. Now the fair play award.':'Your votes are saved.');setPicks({})}}})}>Submit anonymous votes<Vote/></button></>}<div className="action-row mt-5"><button className="secondary-btn" onClick={share}><Link2/>Share voting link</button></div></>}</div>
}
// The fair play ballot, the next screen for the club's fair-play voters: one attending player from any team, never themselves.
function FairPlayBallot({data,day,busy,action,confirm,today,season}:{data:PublicClub;day:Day;busy:boolean;action:Action;confirm:Confirm;today:PlayerLine[];season:PlayerLine[]}){const teamInfo=useContext(TeamsCtx);
  const [pick,setPick]=useState('');const eligible=voteCandidates(data.players,day).filter(p=>p.id!==data.me),name=data.players.find(p=>p.id===pick)?.name;
  return <><div className="poll-intro mt-5"><ShieldCheck className="text-primary" size={32}/><h2>Fair play award.</h2><p>You are one of the club’s fair-play voters. Choose the one player who showed the best sportsmanship on this matchday.</p></div>
    {TEAMS.map(team=>{const players=eligible.filter(p=>p.team===team);return players.length>0&&<section className="vote-group" key={team} style={teamVars(teamInfo[team])} aria-label={'Fair play vote for a '+teamInfo[team].name+' player'}><h3 className="vote-group-title"><strong className="team-name">{teamInfo[team].name}</strong></h3><div className="voting-grid">{players.map(r=><Candidate key={r.id} id={r.id} team={team} players={data.players} today={today} season={season} picked={pick===r.id} onPick={()=>setPick(r.id)}/>)}</div></section>})}
    <button className="primary-btn w-full" disabled={!pick||busy} onClick={()=>confirm({title:'Submit your fair play vote?',description:'You are voting for '+name+'. Your vote is anonymous and cannot be changed.',action:async()=>{if(await action('fairPlayVote',{dayId:day.id,candidate:pick})){toast.success('Your fair play vote is saved.');setPick('')}}})}>Submit fair play vote<ShieldCheck/></button></>
}
function Candidate({id,team,players,today,season,picked,onPick}:{id:string;team:Team;players:Player[];today:PlayerLine[];season:PlayerLine[];picked:boolean;onPick:()=>void}){const p=players.find(x=>x.id===id)!,t=today.find(x=>x.id===id)!,s=season.find(x=>x.id===id)!;
  return <button className="candidate" data-team={team} aria-pressed={picked} onClick={onPick}><Avatar p={p}/><span className="candidate-info"><strong>{p.name}</strong><span className="candidate-stats">Today <b>{t.goals}</b> G · <b>{t.assists}</b> A · <b>{t.wins}</b> W</span><span className="candidate-stats subtle">Season {s.goals} G · {s.assists} A · {s.wins} W</span></span><span className="tick">{picked?<Check size={20}/>:null}</span></button>
}
// Every attending player's combined score for a closed matchday, out of 100. Players never see the votes or stat points behind it.
function ScoreList({scores,players}:{scores:CombinedScore[];players:Player[]}){
  return <div className="panel"><h3 className="text-xl font-bold mb-3">Combined scores</h3><p className="help mb-4">Half from the players’ votes, half from goals, assists, games played and defending, each measured against the day’s best. Out of 100.</p>{scores.map(s=><div key={s.candidate} className="mb-4"><div className="flex justify-between text-sm"><PlayerLink id={s.candidate} players={players}/><strong>{s.score.toFixed(1)}</strong></div><div className="progress-bar"><i style={{width:Math.max(0,s.score)+'%'}}/></div></div>)}</div>
}
function Tally({title,tally,players}:{title:string;tally:{candidate:string;votes:number}[];players:Player[]}){const max=tally[0]?.votes||0;
  return <div className="panel"><h3 className="text-xl font-bold mb-3">{title}</h3>{tally.map(t=><div key={t.candidate} className="mb-4"><div className="flex justify-between text-sm"><PlayerLink id={t.candidate} players={players}/><strong>{t.votes}</strong></div><div className="progress-bar"><i style={{width:(max?t.votes/max*100:0)+'%'}}/></div></div>)}</div>
}

const SECTION_ICONS={results:Flag,live:Timer,vote:Vote};
// One page per matchday: pick a date on the strip, then run it Live (admins), Vote or read its Results. Admins manage the day from the strip above the sections.
function MatchdayPage({data,day,requested,today,identity,busy,action,refresh,confirm,signIn,onDay,onSection,onModal,onEditRound,onShare,onDeleted,onProfile}:{data:PublicClub;day?:Day;requested?:string;today:string;identity:boolean;busy:boolean;action:Action;refresh:()=>Promise<PublicClub|null>;confirm:Confirm;signIn:ReactNode;onDay:(id:string)=>void;onSection:(section:MatchdaySection)=>void;onModal:(modal:'setupDay'|'editDay')=>void;onEditRound:(round:Round)=>void;onShare:(day:Day)=>void;onDeleted:()=>void;onProfile:()=>void}){
  const strip=dateStrip(data.days,today),live=!!strip.find(s=>s.day.id===day?.id)?.live;
  const sections=day?matchdaySections(day,today,data.isAdmin):[];
  const section=sections.find(s=>s===requested)??(day?defaultSection(day,today,data.isAdmin):'results');
  const status=!day?'':live?'Live':day.poll==='open'?'Voting open':isPlayed(day)?'Played':'Scheduled';
  const labels:Record<MatchdaySection,string>={results:'Results',live:day?.date===today?'Live':'Record games',vote:'Vote'};
  return <div className="rise"><div className="page-heading"><div><div className="eyebrow">WINTER LEAGUE / MATCHDAYS</div><h1>{day?dateLabel(day.date):'Matchdays'}</h1>{day&&<p className="page-intro">{timeLabel(day)} · {isReady(day)?day.roster.length+' attending':'teams are set on the day'}<span className={'day-status'+(live?' is-live':'')}>{status}</span></p>}</div></div>
    {strip.length>0&&<DateStrip strip={strip} selected={day?.id} onDay={onDay}/>}
    {!day?<div className="panel"><NoData title="No matchdays yet">{data.isAdmin?'Schedule a match day or a weekly series under Me → Club admin. Attendance and opening teams are set on the day.':'Your matchdays and every recorded result will appear here.'}</NoData></div>:<>
      {data.isAdmin&&<ManageDay data={data} day={day} today={today} busy={busy} action={action} confirm={confirm} onModal={onModal} onShare={onShare} onDeleted={onDeleted}/>}
      <div className="control-switch" role="group" aria-label="Matchday sections">{sections.map(s=>{const Icon=SECTION_ICONS[s];return <button type="button" key={s} aria-pressed={section===s} onClick={()=>onSection(s)}><Icon size={18}/>{labels[s]}</button>})}</div>
      {section==='results'&&<MatchResults data={data} day={day} busy={busy} action={action} refresh={refresh} confirm={confirm} onEditRound={onEditRound}/>}
      {section==='live'&&(day.ended?<div className="panel"><NoData title="This matchday has ended">{day.rounds.length} {day.rounds.length===1?'game':'games'} recorded. To add more, resume the matchday under Manage. Saved games can still be edited under Results.</NoData></div>:isReady(day)?<Gameday key={day.id+':'+day.rounds.length} day={day} players={data.players} busy={busy} action={action} confirm={confirm}/>
        :<div className="panel"><div className="panel-head"><h2>Who’s here?</h2><Users size={22}/></div><SetupDayForm key={day.id} day={day} players={data.players.filter(p=>p.active!==false)} busy={busy} onSave={async b=>{if(await action('setupDay',{dayId:day.id,...b}))toast.success('Attendance saved. Kick off when ready.')}}/></div>)}
      {section==='vote'&&<Voting data={data} day={day} busy={busy} action={action} identity={identity} signIn={signIn} share={()=>onShare(day)} onProfile={onProfile} confirm={confirm}/>}
    </>}
  </div>
}
const STRIP_MONTH=new Intl.DateTimeFormat('en-CA',{month:'short',timeZone:'UTC'});
// Every matchday as a scrolling row of dates; the selected one is kept in view.
function DateStrip({strip,selected,onDay}:{strip:ReturnType<typeof dateStrip>;selected?:string;onDay:(id:string)=>void}){
  const row=useRef<HTMLDivElement>(null);
  useEffect(()=>{row.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'center'})},[selected]);
  return <div className="date-strip" ref={row} role="group" aria-label="Matchdays">{strip.map(({day,when,live})=><button type="button" key={day.id} data-when={when} aria-pressed={day.id===selected} aria-label={dateLabel(day.date)+(when==='today'?', today':'')+(live?', live now':'')} onClick={()=>onDay(day.id)}>
    <small>{when==='today'?'Today':STRIP_MONTH.format(new Date(day.date+'T12:00:00Z'))}</small><strong>{Number(day.date.slice(8))}</strong>{live&&<i className="live-dot" aria-hidden="true"/>}</button>)}</div>
}
// What happened on a matchday: the award, the teams' day, the player scores, the film and every round.
function MatchResults({data,day,busy,action,refresh,confirm,onEditRound}:{data:PublicClub;day:Day;busy:boolean;action:Action;refresh:()=>Promise<PublicClub|null>;confirm:Confirm;onEditRound:(round:Round)=>void}){
  const winners=day.poll==='closed'?bestPlayers(data.polls[day.id]?.scores||[]):[],fairPlayWinners=day.poll==='closed'?awardWinners(data.polls[day.id]?.fairPlay.tally||[]):[];
  return <>
    {winners.map(w=><AwardWinner key={w.candidate} winner={w} joint={winners.length>1} players={data.players}/>)}
    {fairPlayWinners.map(w=><FairPlayWinner key={w.candidate} winner={w} joint={fairPlayWinners.length>1} players={data.players}/>)}
    <div className="panel"><div className="panel-head"><h2>The day</h2><CalendarDays size={22}/></div><p className="subtle">{isReady(day)?day.roster.length+' attending · '+day.rounds.length+' rounds recorded':'Scheduled · teams are set on the day'}</p><div className="mini-stats mt-5">{teamStats([day]).map(s=><div className="mini-stat" key={s.team}><TeamLink team={s.team}/><strong>{s.wins} wins</strong><span>{s.gf} goals · {s.draws} draws</span></div>)}</div></div>
    <div className="section-title"><h2>Player scores</h2></div><PlayerScores data={data} day={day}/>
    <MatchVideoPanel day={day} admin={data.isAdmin} busy={busy} action={action} refresh={refresh} confirm={confirm}/>
    <div className="section-title"><h2>Round by round</h2></div>
    {data.isAdmin&&<p className="help mb-4">Enter rounds in the order played, under Live. Edit any round to correct its score or scorers, or undo the latest round under Me → Club admin.</p>}
    {day.rounds.length?day.rounds.map((r,i)=><RoundCard key={r.id} day={day} round={r} index={i} players={data.players} admin={data.isAdmin} busy={busy} action={action} onEdit={data.isAdmin&&isReady(day)?()=>onEditRound(r):undefined}/>):<div className="panel"><NoData title="No results yet">Add scores later.</NoData></div>}
  </>
}
// Every admin action for one matchday, in one place: attendance, date, voting, late arrivals, resuming an ended day, the edit log and deletion.
function ManageDay({data,day,today,busy,action,confirm,onModal,onShare,onDeleted}:{data:PublicClub;day:Day;today:string;busy:boolean;action:Action;confirm:Confirm;onModal:(modal:'setupDay'|'editDay')=>void;onShare:(day:Day)=>void;onDeleted:()=>void}){
  const unplayed=day.poll==='ready'&&!day.rounds.length;
  return <section className="panel manage-day" aria-label="Manage this matchday"><span className="eyebrow">MANAGE · ADMINS ONLY</span>
    <div className="action-row">
      {unplayed&&<><button className={isReady(day)?'secondary-btn':'primary-btn'} onClick={()=>onModal('setupDay')}><Users size={14}/>{isReady(day)?'Update opening teams':'Set up matchday'}</button>
        <button className="secondary-btn" onClick={()=>onModal('editDay')}><Clock3 size={14}/>Edit date & time</button>
        <button className="secondary-btn remove-btn" disabled={busy} onClick={()=>confirm({title:'Cancel the '+dateLabel(day.date)+' matchday?',description:'It will be removed from the schedule. Nothing has been played or voted on yet.',action:async()=>{if(await action('deleteDay',{dayId:day.id})){onDeleted();toast.success('Matchday cancelled.')}}})}><UserMinus size={14}/>Cancel matchday</button></>}
      {day.poll==='ready'&&isReady(day)&&day.date<=today&&<button disabled={busy} className="primary-btn" onClick={()=>confirm({title:'Open player-of-the-day voting?',description:`${day.roster.length} attending players will be eligible. Attendance and teams for this day will be locked. You can keep recording games and enter results later.`,action:async()=>{if(await action('openPoll',{dayId:day.id}))toast.success('Voting is open. Share the link with your players.')}})}><Vote/>Open voting</button>}
      {day.poll==='open'&&<><button className="primary-btn" onClick={()=>onShare(day)}><Link2/>Share voting link</button><button className="secondary-btn" disabled={busy} onClick={()=>confirm({title:'Close voting and reveal the award?',description:'After closing, no more votes can be cast. The results will be shown to club members.',action:async()=>{if(await action('closePoll',{dayId:day.id}))toast.success('Voting closed. The award is ready.')}})}>Close voting & reveal</button></>}
      {data.isOwner&&day.poll!=='ready'&&<button className="secondary-btn remove-btn" disabled={busy} onClick={()=>confirm({title:'Reset voting for '+dateLabel(day.date)+'?',description:'Every player-of-the-day and fair-play vote for this day is deleted and voting goes back to not opened. Attendance and teams can then be changed; open voting again when ready. This cannot be undone.',action:async()=>{if(await action('resetVoting',{dayId:day.id}))toast.success('Voting reset. Open it again when ready.')}})}><Undo2/>Reset voting</button>}
      {day.ended&&<button className="secondary-btn" disabled={busy} onClick={()=>confirm({title:'Resume the '+dateLabel(day.date)+' matchday?',description:'Admins can record new games on this day again. Voting stays as it is.',action:async()=>{if(await action('resumeDay',{dayId:day.id}))toast.success('Matchday resumed. Record games under Live.')}})}><Play size={14}/>Resume matchday</button>}
    </div>
    {day.poll==='ready'&&!isReady(day)&&<p className="help">Set up attendance and opening teams before opening the vote.</p>}
    {day.poll==='ready'&&isReady(day)&&day.date>today&&<p className="help">Voting opens on the match day.</p>}
    {day.poll==='open'&&<p className="tiny-label">{data.polls[day.id]?.count??0} / {day.roster.length} votes received{data.fairPlayVoters.length>0&&` · ${data.polls[day.id]?.fairPlay.count??0} / ${data.fairPlayVoters.length} fair play`}</p>}
    {isReady(day)&&<LateArrival key={day.id} day={day} players={data.players} busy={busy} action={action}/>}
    {isReady(day)&&<details className="manage-more"><summary>Attendance · {day.roster.length} attending</summary><DayAttendance day={day} players={data.players} busy={busy} action={action} confirm={confirm}/></details>}
    <details className="manage-more"><summary>{isPlayed(day)?'Edit log and deletion':'Edit log'}</summary>
      <EditLog entries={(data.log??[]).filter(e=>'dayId' in e&&e.dayId===day.id)} players={data.players}/>
      {isPlayed(day)&&<DayDeletion day={day} data={data} busy={busy} action={action} confirm={confirm} onDeleted={onDeleted}/>}
    </details>
  </section>
}
// Who attended a set-up matchday, by team. Admins remove anyone who did not come, even after voting opens or games are saved.
function DayAttendance({day,players,busy,action,confirm}:{day:Day;players:Player[];busy:boolean;action:Action;confirm:Confirm}){const teamInfo=useContext(TeamsCtx);
  return <>{TEAMS.map(t=><div key={t}><h3 className="manage-subhead team-name" style={teamVars(teamInfo[t])}>{teamInfo[t].name} · {day.roster.filter(r=>r.team===t).length}</h3>{day.roster.filter(r=>r.team===t).map(r=>{const p=players.find(x=>x.id===r.id),name=p?.name??'Former player';
    return <div className="roster-row" key={r.id}><Avatar p={p}/><div className="roster-name"><strong>{name}</strong></div><button className="secondary-btn remove-btn" disabled={busy} onClick={()=>confirm({title:`Remove ${name} from attendance?`,description:(isPlayed(day)?'They are taken out of this day’s games and no longer count as attending. A vote they already cast stays counted.':'They will not be able to vote on this matchday.')+' Add them back as a late arrival if this was a mistake.',action:async()=>{if(await action('removeAttendee',{dayId:day.id,playerId:r.id}))toast.success(name+' removed from attendance.')}})}><UserMinus size={14}/>Remove</button></div>})}</div>)}</>
}
type PlayerLine=ReturnType<typeof playerStats>[number];
function Leaders({players,kind='goals'}:{players:PlayerLine[];kind?:'goals'|'assists'|'wins'}){const teamInfo=useContext(TeamsCtx),open=useContext(LinksCtx);const ranked=[...players].sort((a,b)=>b[kind]-a[kind]).filter(p=>p[kind]>0).slice(0,5);return ranked.length?<div>{ranked.map((p,i)=><button className="leader-row w-full text-left" key={p.id} onClick={()=>open.player(p.id)}><span className="tiny-label w-4">{i+1}</span><Avatar p={p}/><div className="grow"><strong>{p.name}</strong><small>{teamInfo[p.team].name} · {p.position}</small></div><span className="leader-value">{p[kind]}</span></button>)}</div>:<NoData title="No stats yet">The leaderboard fills in as match results are added.</NoData>}
// The player card: season stats and highlights, with a link to the player's team.
// A player's card opens on the current league; each past league, and all of them together, are a pick away.
function ProfileStats({p,data,refresh,confirm}:{p:Player;data:PublicClub;refresh:()=>Promise<PublicClub|null>;confirm:Confirm}){const leagues=leaguesOf(data.leagues),[pick,setPick]=useState(leagues[leagues.length-1].id),league=leagues.find(l=>l.id===pick),days=league?leagueDays(leagues,league,data.days):data.days,s=playerStats([p],days)[0],captain=useContext(TeamsCtx)[p.team].captain===p.id;return <><div className="profile-top"><Avatar p={p} size="xl"/><div><span className="eyebrow"><TeamLink team={p.team}/> · {p.loan&&<>On loan from <TeamLink team={p.loan.home}/> until {dateLabel(p.loan.until,true)} · </>}{captain&&'Captain · '}{p.position}</span><h2>{p.name}<BirthdayCake p={p}/></h2><div className="profile-meta"><span>{ageFrom(p.birthYear,p.birthMonth,clubToday())??'—'} years</span><span>{p.height??'—'} cm</span><span><MapPin className="inline mr-1" size={14}/>{p.district||'District not set'}</span></div></div></div>{leagues.length>1&&<div className="flex justify-end mb-3"><Picker label="League" className="day-selector" value={pick} onChange={setPick} options={[...[...leagues].reverse().map(l=>({value:l.id,label:l.name})),{value:'all',label:'All leagues'}]}/></div>}<div className="metric-strip">{[[s.attended,'Matchdays'],[s.played,'Games played'],[s.wins,'Games won'],[s.goals,'Goals scored'],[s.assists,'Assists']].map(([v,l])=><div className="metric" key={l}><div><span className="metric-label">{l}</span><strong><AnimatedNumber value={Number(v)}/></strong></div></div>)}</div><PointsChart points={pointsByMatchday(days,data.polls,p.id)}/><p className="help"></p><HighlightGallery player={p} editable={data.isAdmin&&p.active!==false} canRemove={data.isAdmin} onUpdate={refresh} confirm={confirm}/></>}
// A player's stat points on each closed matchday as columns from a zero line, oldest first. Each column shows its
// value and date on hover or focus; the extremes and zero are marked on the left.
function PointsChart({points}:{points:{date:string;points:number}[]}){
  if(!points.length)return <section className="points-chart"><h3>Stat points by matchday</h3><p className="help">The graph starts once a matchday this player played has closed its voting.</p></section>;
  const top=Math.max(0,...points.map(p=>p.points)),bottom=Math.min(0,...points.map(p=>p.points)),range=top-bottom||1,at=(v:number)=>(top-v)/range*100;
  const average=points.reduce((sum,p)=>sum+p.points,0)/points.length,ticks=[0,...[top,bottom].filter(t=>t!==0&&Math.abs(at(t)-at(0))>=12)];
  return <section className="points-chart"><h3>Stat points by matchday</h3><p className="subtle">Average {average.toFixed(1)} over {points.length} matchday{points.length===1?'':'s'}</p>
    <div className="points-frame">{ticks.map(t=><span className="points-tick" key={t} style={{'--at':at(t)+'%'} as CSSProperties}>{Math.round(t*10)/10}</span>)}
      <ol className="points-plot" aria-label="Stat points by matchday">{points.map(p=>{const label=dateLabel(p.date,true);
        return <li key={p.date} className="points-slot" tabIndex={0} aria-label={label+': '+p.points+' stat points'}><i className={'points-bar'+(p.points<0?' negative':'')} style={{'--top':at(Math.max(p.points,0))+'%','--height':Math.abs(p.points)/range*100+'%'} as CSSProperties}/>
          <span className="points-tip" aria-hidden="true" style={{'--top':at(Math.max(p.points,0))+'%'} as CSSProperties}><strong>{p.points}</strong>{label}</span></li>})}</ol>
      <div className="points-zero" style={{'--at':at(0)+'%'} as CSSProperties}/></div>
    <div className="points-dates" aria-hidden="true"><span>{dateLabel(points[0].date,true)}</span>{points.length>1&&<span>{dateLabel(points.at(-1)!.date,true)}</span>}</div>
  </section>
}
const PLAYER_COLUMNS=[['MD','Matchdays attended'],['W','Games won'],['G','Goals'],['A','Assists'],['G+A','Goals plus assists']] as const;
// Players as rows of matchdays, wins, goals, assists and goals plus assists: by name, or ranked by goals plus assists, then goals.
function PlayerList({players,ranked=false}:{players:PlayerLine[];ranked?:boolean}){const teamInfo=useContext(TeamsCtx),open=useContext(LinksCtx);
  const rows=[...players].sort(ranked?(a,b)=>b.goals+b.assists-(a.goals+a.assists)||b.goals-a.goals||a.name.localeCompare(b.name):(a,b)=>a.name.localeCompare(b.name));
  return <div className="table-wrap"><Table className="player-table"><TableHeader><TableRow>{ranked&&<TableHead>#</TableHead>}<TableHead className="player-cell">Player</TableHead>{PLAYER_COLUMNS.map(([short,full])=><TableHead key={short}><abbr title={full}>{short}</abbr></TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map((p,i)=><TableRow key={p.id} className="row-link" onClick={()=>open.player(p.id)}>{ranked&&<TableCell>{i+1}</TableCell>}<TableCell className="player-cell"><div className="cell-player"><Avatar p={p}/><div><PlayerLink id={p.id} players={rows}/><BirthdayCake p={p}/><small>{teamInfo[p.team].captain===p.id&&'Captain · '}{p.position}{ageLabel(p)}</small></div></div></TableCell><TableCell>{p.attended}</TableCell><TableCell>{p.wins}</TableCell><TableCell>{p.goals}</TableCell><TableCell>{p.assists}</TableCell><TableCell className="wins-cell">{p.goals+p.assists}</TableCell></TableRow>)}</TableBody></Table></div>
}
type TeamSection='squad'|'stats'|'board'|'chat'|'formation';
const TEAM_SECTIONS:Record<TeamSection,[string,typeof Users]>={squad:['Squad',Users],stats:['Stats',Trophy],board:['Board',MessagesSquare],chat:['Chat',MessageCircle],formation:['Formation',Shirt]};
// One team's page: its header, then Squad, Stats and, for its own players only, its private Board, Chat and Formation. Admins manage the team from the strip above.
function TeamPage({data,team,requested,players,table,season,scope,member,busy,action,confirm,onSection,onEditTeam,onAddPlayer,onEditPlayer,onInvite,onToggleAdmin}:{data:PublicClub;team:Team;requested?:string;players:PlayerLine[];table:ReturnType<typeof teamStats>;season:ReturnType<typeof teamStats>;scope:ReactNode;member:boolean;busy:boolean;action:Action;confirm:Confirm;onSection:(section:TeamSection)=>void;onEditTeam:()=>void;onAddPlayer:()=>void;onEditPlayer:(p:Player)=>void;onInvite:(p:Player)=>void;onToggleAdmin:(p:Player)=>void}){
  const teamInfo=useContext(TeamsCtx),info=teamInfo[team],me=data.players.find(p=>p.id===data.me);
  // The API also refuses a board, chat or formation to anyone but that team's own players, admins included.
  const sections:TeamSection[]=member&&me?.team===team?['squad','stats','board','chat','formation']:['squad','stats'];
  const section=sections.find(s=>s===requested)??'squad';
  const record=season.find(s=>s.team===team)!,stats=table.find(s=>s.team===team)!,position=tablePosition(season,team),squad=players.filter(p=>p.team===team),captain=data.players.find(p=>p.id===info.captain);
  return <div className="rise">
    <section className="team-hero" data-team={team} style={teamVars(info)}><Crest team={team}/><div className="team-hero-name"><span className="eyebrow">WINTER LEAGUE / TEAMS</span><h1>{info.name}</h1>{info.motto&&<p>{info.motto}</p>}{captain&&<p className="team-hero-captain">Captain · {captain.name}</p>}</div>
      <div className="team-hero-numbers"><div><strong>{position?ordinal(position):'—'}</strong><span>TABLE</span></div><div><strong>{record.points}</strong><span>POINTS</span></div><div><strong className="team-hero-form">{record.form.length?record.form.slice(-5).map((f,i)=><span className={'form-dot '+f} key={i}>{f}</span>):'—'}</strong><span>FORM</span></div></div></section>
    {data.isAdmin&&<ManageTeam data={data} team={team} busy={busy} action={action} confirm={confirm} onEditTeam={onEditTeam} onAddPlayer={onAddPlayer} onEditPlayer={onEditPlayer} onInvite={onInvite} onToggleAdmin={onToggleAdmin}/>}
    <div className="control-switch" role="group" aria-label="Team sections">{sections.map(s=>{const [label,Icon]=TEAM_SECTIONS[s];return <button type="button" key={s} aria-pressed={section===s} onClick={()=>onSection(s)}><Icon size={18}/>{label}</button>})}</div>
    {section==='squad'&&(squad.length?<PlayerList players={squad}/>:<div className="panel"><NoData title="No players yet">{data.isAdmin?'Add players to this team under Manage.':'The organiser will add this squad before the first game.'}</NoData></div>)}
    {section==='stats'&&<><div className="flex justify-end mb-4">{scope}</div>
      <div className="metric-strip">{[[stats.played,'PLAYED'],[stats.points,'POINTS'],[stats.wins+'–'+stats.draws+'–'+stats.losses,'W–D–L'],[stats.gf,'GOALS FOR'],[stats.ga,'GOALS AGAINST'],[(stats.gd>0?'+':'')+stats.gd,'GOAL DIFFERENCE']].map(([v,l])=><div className="metric" key={l}><div><span className="metric-label">{l}</span><strong>{v}</strong></div></div>)}</div>
      {squad.length?<PlayerList players={squad} ranked/>:<div className="panel"><NoData title="No players yet">Player stats appear once this team has players.</NoData></div>}</>}
    {section==='board'&&<TeamBoard data={data} team={team} confirm={confirm}/>}
    {section==='chat'&&<ChatPanel data={data} room={team} confirm={confirm}/>}
    {section==='formation'&&<TeamFormation data={data} team={team} confirm={confirm}/>}
  </div>
}
const ORDINAL=new Intl.PluralRules('en-CA',{type:'ordinal'}),SUFFIX:Record<string,string>={one:'st',two:'nd',few:'rd',other:'th'};
function ordinal(n:number){return n+SUFFIX[ORDINAL.select(n)]}
// Admin controls for one team: edit it, add players, and every roster action, including restoring removed players.
function ManageTeam({data,team,busy,action,confirm,onEditTeam,onAddPlayer,onEditPlayer,onInvite,onToggleAdmin}:{data:PublicClub;team:Team;busy:boolean;action:Action;confirm:Confirm;onEditTeam:()=>void;onAddPlayer:()=>void;onEditPlayer:(p:Player)=>void;onInvite:(p:Player)=>void;onToggleAdmin:(p:Player)=>void}){
  const teamInfo=useContext(TeamsCtx),roster=data.players.filter(p=>p.team===team),active=roster.filter(p=>p.active!==false),removed=roster.filter(p=>p.active===false),captain=teamInfo[team].captain,current=data.players.find(p=>p.id===captain);
  const [moving,setMoving]=useState<Player|null>(null),[removing,setRemoving]=useState<Player|null>(null),[keepSignIn,setKeepSignIn]=useState(false);
  function endLoan(p:Player,home:Team){confirm({title:`End ${p.name}’s loan?`,description:`${p.name} goes back to ${teamInfo[home].name} now. Past matchdays keep the team they played for.`,action:async()=>{if(await action('transferPlayer',{playerId:p.id,team:home,until:null}))toast.success(`${p.name} is back with ${teamInfo[home].name}.`)}})}
  function setCaptain(p:Player){const making=p.id!==captain;confirm({title:making?`Make ${p.name} captain of ${teamInfo[team].name}?`:`Remove ${p.name} as captain?`,description:making?(current?current.name+' stops being captain. ':'')+'The captain is shown on the team page and their player card.':teamInfo[team].name+' will have no captain until an admin names one.',action:async()=>{if(await action('setCaptain',{team,playerId:making?p.id:null}))toast.success(making?p.name+' is now captain.':teamInfo[team].name+' has no captain.')}})}
  return <section className="panel manage-day" aria-label="Manage this team"><span className="eyebrow">MANAGE · ADMINS ONLY</span>
    <div className="action-row"><button className="secondary-btn" onClick={onEditTeam}><Pencil/>Edit team</button><button className="primary-btn" onClick={onAddPlayer}><Plus/>Add player</button></div>
    <details className="manage-more"><summary>Roster · {active.length} active · {active.filter(p=>!p.linked).length} still to connect</summary>
      {active.length?active.map(p=><div className="roster-row" key={p.id}><Avatar p={p}/><div className="roster-name"><strong>{p.name}{p.id===data.owner?<span className="role-tag">Owner</span>:data.admins.includes(p.id)&&<span className="role-tag">Admin</span>}{p.id===captain&&<span className="role-tag">Captain</span>}</strong><span>{p.position}{p.district?' · '+p.district:''}{p.loan&&` · On loan from ${teamInfo[p.loan.home].name} until ${dateLabel(p.loan.until,true)}`} · {p.linked?'Account connected':'Invite pending'}{!p.linked&&p.email?(p.accessEmail?' · Sign-in added':' · Sign-in not added yet'):''}</span></div><div className="roster-actions"><button className="secondary-btn" onClick={()=>onEditPlayer(p)}><Pencil/>Edit</button><button className="secondary-btn" onClick={()=>setMoving(p)}><ArrowLeftRight/>Transfer</button>{p.loan&&<button className="secondary-btn" disabled={busy} onClick={()=>endLoan(p,p.loan!.home)}><Undo2/>End loan</button>}<button className="secondary-btn" disabled={busy} onClick={()=>setCaptain(p)}><Crown/>{p.id===captain?'Remove captain':'Make captain'}</button>{!p.linked&&<button className="secondary-btn" onClick={()=>onInvite(p)}><Link2/>Invite</button>}{data.isOwner&&p.linked&&p.id!==data.owner&&<button className="secondary-btn" onClick={()=>onToggleAdmin(p)}><Shield/>{data.admins.includes(p.id)?'Remove admin':'Make admin'}</button>}{(data.isOwner||!data.admins.includes(p.id))&&p.id!==data.owner&&<button className="secondary-btn remove-btn" onClick={()=>{setKeepSignIn(false);setRemoving(p)}}><UserMinus/>Remove</button>}</div></div>):<NoData title="No active players yet">Add a player to this team from the button above.</NoData>}
      {removed.length>0&&<><h3 className="manage-subhead">Removed players</h3><p className="help">Past statistics stay intact.</p>{removed.map(p=><div className="roster-row" key={p.id}><Avatar p={p}/><div className="roster-name"><strong>{p.name}</strong><span>Archived profile{p.accessEmail?' · Can still sign in':''}</span></div><button className="secondary-btn" disabled={busy} onClick={async()=>{if(await action('restorePlayer',{playerId:p.id}))toast.success('Player restored to their squad.')}}><UserRoundCheck/>Restore</button></div>)}</>}
    </details>
    <Dialog open={!!removing} onOpenChange={v=>{if(!v&&!busy)setRemoving(null)}}><DialogContent className="dialog-panel"><DialogHeader><DialogTitle>Remove {removing?.name} from the roster?</DialogTitle><DialogDescription>This takes the player off every squad and future matchday. Past scores, assists, wins, votes, account link and invitation stay saved, and you can restore the player later.</DialogDescription></DialogHeader>
      {removing&&<form className="form-stack" onSubmit={async e=>{e.preventDefault();if(await action('archivePlayer',{playerId:removing.id,keepSignIn})){setRemoving(null);toast.success(keepSignIn?removing.name+' is off the squad and can still sign in.':'Player removed from the active squad.')}}}>
        {removing.linked&&<label className="checkbox-label"><Checkbox checked={keepSignIn} onCheckedChange={v=>setKeepSignIn(!!v)}/>Keep their sign-in, so they can still see club stats</label>}
        <button className="primary-btn remove-btn" disabled={busy}>{busy?'Removing…':'Remove player'}<UserMinus/></button>
      </form>}
    </DialogContent></Dialog>
    <Dialog open={!!moving} onOpenChange={v=>{if(!v&&!busy)setMoving(null)}}><DialogContent className="dialog-panel"><DialogHeader><DialogTitle>Transfer {moving?.name}</DialogTitle><DialogDescription>Move the player for good, or on loan until a last day.</DialogDescription></DialogHeader>
      {moving&&<TransferForm player={moving} busy={busy} onSave={async b=>{if(await action('transferPlayer',{playerId:moving.id,...b})){setMoving(null);toast.success(b.until?`${moving.name} is on loan to ${teamInfo[b.team].name} until ${dateLabel(b.until,true)}.`:`${moving.name} now plays for ${teamInfo[b.team].name}.`)}}}/>}
    </DialogContent></Dialog>
  </section>
}
// The day after a club-local date (YYYY-MM-DD), plus `days` more.
function dateAfter(date:string,days=0){return new Date(Date.parse(date+'T12:00:00Z')+(days+1)*864e5).toISOString().slice(0,10)}
// A transfer for good, or a loan through a last day, after which the player returns to their home team. A loaned player can
// also stay with their current team for good, have the loan's last day changed, or go back to their home team now.
function TransferForm({player,busy,onSave}:{player:Player;busy:boolean;onSave:(b:{team:Team;until:string|null})=>void}){
  const teamInfo=useContext(TeamsCtx),home=player.loan?.home??player.team,today=clubToday();
  const [team,setTeam]=useState<Team>(TEAMS.find(t=>t!==player.team)!),[loan,setLoan]=useState(false),[until,setUntil]=useState(player.loan?.until??dateAfter(today,26));
  const onLoan=loan&&team!==home,name=teamInfo[team].name;
  const outcome=onLoan?`${player.name} plays for ${name} through ${dateLabel(until)} and returns to ${teamInfo[home].name} on ${dateLabel(dateAfter(until))}.`
    :team===player.team?`${player.name} stays with ${name} for good.`:team===home?`The loan ends: ${player.name} goes back to ${name} now.`:`${player.name} joins ${name} for good.`;
  return <form className="form-stack" onSubmit={e=>{e.preventDefault();onSave({team,until:onLoan?until:null})}}>
    <label className="field">Team<Picker label="Team" value={team} onChange={v=>setTeam(v as Team)} options={TEAMS.filter(t=>t!==player.team||player.loan).map(t=>({value:t,label:teamInfo[t].name+(t===player.team?' (current team)':'')}))}/></label>
    <label className="field">Transfer<Picker label="Transfer" value={onLoan?'loan':'permanent'} disabled={team===home} onChange={v=>setLoan(v==='loan')} options={[{value:'permanent',label:'Permanent'},{value:'loan',label:'Loan until a set day'}]}/></label>
    {onLoan&&<label className="field">Last day on loan<input type="date" required min={today} value={until} onChange={e=>setUntil(e.target.value)}/></label>}
    <p className="help">{outcome} Past matchdays keep the team the player played for.</p>
    <button className="primary-btn" disabled={busy}>{busy?'Saving…':'Transfer player'}<Check/></button>
  </form>
}
const HOME_BUTTONS={vote:['Vote now',Vote],live:['Follow it live',Timer],results:['See results',Flag],preview:['See matchday',CalendarDays]} as const;
// Home's first card: today's or the next matchday, else the latest, with the one thing to do about it.
function NextUp({day,today,onOpen}:{day?:Day;today:string;onOpen:(day:Day,tab?:MatchdaySection)=>void}){
  if(!day)return <div className="panel"><NoData title="No matchdays yet">Matchdays appear here once the organiser schedules them.</NoData></div>;
  const next=homeAction(day,today),[label,Icon]=HOME_BUTTONS[next];
  return <section className="next-up"><span className="eyebrow">{day.date===today?'NEXT UP · TODAY':day.date>today?'NEXT UP':'LATEST MATCHDAY'}</span><h2>{dateLabel(day.date)}</h2><p>{timeLabel(day)}{isReady(day)?' · '+day.roster.length+' attending':''}{day.poll==='open'?' · voting is open':''}</p>
    <button className="primary-btn" onClick={()=>onOpen(day,next==='vote'?'vote':next==='results'?'results':undefined)}><Icon/>{label}</button></section>
}
// Home's second card: who took the last played matchday, and its player of the day.
function LastMatchday({data,day,onOpen}:{data:PublicClub;day?:Day;onOpen:(day:Day)=>void}){
  if(!day)return <div className="panel"><div className="panel-head"><h2>Last matchday</h2><Trophy size={20}/></div><p className="help">Results appear here after the first matchday.</p></div>;
  const winners=dayWinners(day),record=teamStats([day]).find(s=>s.team===winners[0]),award=day.poll==='closed'?bestPlayers(data.polls[day.id]?.scores||[]):[];
  return <div className="panel"><div className="panel-head"><h2>Last matchday</h2><Trophy size={20}/></div><p className="subtle">{dateLabel(day.date)}</p>
    <div className="home-line">{winners.map(t=><Crest key={t} team={t}/>)}<span>{winners.map((t,i)=><span key={t}>{i?' and ':''}<TeamLink team={t}/></span>)} {winners.length>1?'shared the day':'took the day'}{record&&<small> · {record.wins} W · {record.draws} D</small>}</span></div>
    {award.length>0&&<div className="home-line"><Trophy size={16}/><span>Player of the day: {award.map((w,i)=><span key={w.candidate}>{i?' & ':''}<PlayerLink id={w.candidate} players={data.players}/></span>)}</span></div>}
    <button className="text-btn mt-3" onClick={()=>onOpen(day)}>See results<ArrowRight size={14}/></button></div>
}
const BOARD_PREVIEW_POSTS=2;
// Home's third card: the newest posts on the visitor's team board, text only, so it costs no photo reads, and a box to post from Home.
function BoardPreview({data,team,onOpen}:{data:PublicClub;team:Team;onOpen:()=>void}){
  const teamInfo=useContext(TeamsCtx);const [posts,setPosts]=useState<BoardPost[]|null>(null),[failed,setFailed]=useState(''),[posted,setPosted]=useState(0);
  useEffect(()=>{let live=true;(async()=>{try{const r=await fetch('/api/board?team='+team,{cache:'no-store'});const j=await r.json() as BoardPage&{error?:string};if(!r.ok)throw new Error(j.error||'The team board could not load.');if(live){setPosts(j.posts.slice(0,BOARD_PREVIEW_POSTS));setFailed('')}}catch(e){if(live)setFailed((e as Error).message)}})();return ()=>{live=false}},[team,posted]);
  async function post(body:string,photos:File[]){try{await boardRequest({action:'createPost',team,body,images:photos});toast.success('Posted to the board.');setPosted(n=>n+1);return true}catch(e){toast.error((e as Error).message);return false}}
  return <div className="panel"><div className="panel-head"><h2>{teamInfo[team].name} board</h2><MessagesSquare size={20}/></div>
    <BoardComposer key={team} home onPost={post}/>
    {failed?<p className="help">{failed}</p>:posts===null?<p className="help">Loading the board…</p>:!posts.length?<p className="help">Nothing posted yet.</p>
      :posts.map(post=><div className="board-preview-post" key={post.id}><Avatar p={data.players.find(p=>p.id===post.author)}/><div><strong><PlayerLink id={post.author} players={data.players} fallback="Former player"/></strong> <small>{postedAgo(post.createdAt)}</small><p><LinkedParts text={post.body}/></p></div></div>)}
    <button className="text-btn mt-3" onClick={onOpen}>Open the board<ArrowRight size={14}/></button></div>
}
const CHAT_PREVIEW_MESSAGES=3;
// Home's chat cards: the latest messages in the visitor's team chat, and for admins the admin chat, kept current
// like the full chat, with a box to reply.
function ChatPreview({data,room,onOpen}:{data:PublicClub;room:ChatRoom;onOpen:()=>void}){
  const copy=useChatCopy(room),chat=useChat(room),recent=chat.messages?.slice(0,CHAT_PREVIEW_MESSAGES).reverse();
  return <div className="panel"><div className="panel-head"><h2>{copy.name}</h2>{room===ADMIN_CHAT?<Shield size={20}/>:<MessageCircle size={20}/>}</div>
    {recent===undefined?(!chat.failed&&<p className="help">Loading the chat…</p>):!recent.length?<p className="help">No messages yet. Say hello to {copy.to}.</p>
      :<div className="chat-log is-preview" role="log" aria-label={copy.name+', latest messages'}>{recent.map(m=><ChatBubble key={m.id} message={m} data={data}/>)}</div>}
    {chat.failed&&<p className="help">{chat.failed}</p>}
    <ChatComposer key={room} to={copy.to} onSend={chat.send} onTyping={chat.typing}/>
    <button className="text-btn mt-3" onClick={onOpen}>Open the chat<ArrowRight size={14}/></button></div>
}
type MeSection='profile'|'guide'|'admin';
const ME_SECTIONS:Record<MeSection,[string,typeof Users,string,string]>={profile:['Profile',UserRound,'My player profile','Your season so far, with the moments worth replaying.'],guide:['Club guide',Info,'How matchdays work.','The rules of the Winter league and how the app runs a matchday.'],admin:['Club admin',Settings2,'Club admin','New matchdays, exports, undoing rounds and adding missed games; the admins and their chat; player scoring and fair-play voters; and the full edit log. Only admins see this.']};
function ClubGuide(){return <><div className="rules-grid">{[['01','The winter ritual','Organisers schedule matchdays, usually as a weekly series. Two teams play; the third waits.'],['02','Win and stay','Each game lasts 10 minutes, whatever the score. The winner stays and the waiting team comes in. In the table a win is worth 3 points, a draw 1.'],['03','Keep things moving','On a draw, the team that has been on longest leaves. For a draw in the first game, the organiser picks who leaves when setting up the day.']].map(([n,t,p])=><div className="rule" key={n}><b>{n}</b><h3>{t}</h3><p>{p}</p></div>)}</div><div className="two-columns mt-6"><div className="panel"><h2 className="text-xl font-bold mb-3">The matchday routine</h2><ol className="space-y-4 pl-5 list-decimal text-sm text-muted-foreground"><li>Set up the squads and send each player their personal invitation once.</li><li>On the day, set up the matchday: everyone is marked as attending, so remove anyone who didn’t come.</li><li>Open voting and share the voting link in the team chat. No scores are needed.</li><li>At home, enter each round’s score, goals, assists and players who took part.</li><li>Close voting when you’re ready. The club can then see the winning player or joint winners.</li></ol></div><div className="panel"><h2 className="text-xl font-bold mb-3">Fair votes. Real stats.</h2><p className="help">One ballot per attending player, naming one player from each team, your own included. You cannot vote for yourself or change your team yourself. A vote cannot be changed after submission.</p><p className="help mt-4">The player of the day has the best combined score: half from the votes, half from goals, assists, games played and defending, each measured against the day’s best. The Table page shows each closed matchday’s games, goals, assists, goals conceded, stat points, votes and combined score for every player.</p><p className="help mt-4">Fair-play voters, chosen by the admins, also pick one player for the fair play award. They don’t need to have attended.</p><p className="help mt-4">Votes are anonymous to club members: the ballot is stored separately from the record that says you voted. Only combined totals are shown, after voting closes. Small groups may still be able to infer a choice.</p><p className="help mt-4">Team wins count match results. Individual wins count only selected round participants. Own goals count for the team score, not a player’s goal tally. No result is invented.</p></div></div><div className="panel mt-6"><h2 className="text-xl font-bold mb-3">Getting everyone in</h2><p className="help">Open your personal invite, sign in with your own email, then tap Connect my player profile. Send personal invitations privately; use the shared voting link after every game.</p></div></>}
// Club-wide admin tools: the admin list, scheduling, export and the full edit log.
// The owner ends the current league and starts the next: its name, its first matchday, and every active player's team in it.
function StartLeague({data,busy,action,confirm}:{data:PublicClub;busy:boolean;action:Action;confirm:Confirm}){
  const teamInfo=useContext(TeamsCtx),leagues=leaguesOf(data.leagues),ending=leagues[leagues.length-1],first=!data.leagues?.length,today=clubToday();
  const active=data.players.filter(p=>p.active!==false).sort((a,b)=>a.name.localeCompare(b.name));
  const nextDay=data.days.filter(d=>d.date>=today&&!isReady(d)&&!d.rounds.length&&d.poll==='ready').map(d=>d.date).sort()[0]??today;
  const [previousName,setPreviousName]=useState(ending.name),[name,setName]=useState('League '+(leagues.length+1)),[start,setStart]=useState(nextDay),[teams,setTeams]=useState<Record<string,Team>>({});
  const teamOf=(p:Player)=>teams[p.id]??p.team,counts=TEAMS.map(t=>active.filter(p=>teamOf(p)===t).length);
  return <section className="panel"><div className="panel-head"><h2>Start a new league</h2><Trophy size={20}/></div>
    <p className="subtle mb-4">Ends {first?'the current league':ending.name}. Its table, awards and player stats stay as they are, and everyone can still open them under Table and on player cards. The new league starts from zero with the matchdays from its first date on.</p>
    <form className="form-stack" onSubmit={e=>{e.preventDefault();confirm({title:`Start ${name} on ${dateLabel(start)}?`,description:'Every player moves to the team chosen here, loans end and the three captaincies are cleared. Past stats stay as they are. This cannot be undone.',action:async()=>{if(await action('startLeague',{name,start,teams:Object.fromEntries(active.map(p=>[p.id,teamOf(p)])),...(first?{previousName}:{})}))toast.success(name+' has started. Name the captains on the team pages.')}})}}>
      {first&&<label className="field">Name of the league that is ending<input required maxLength={40} value={previousName} onChange={e=>setPreviousName(e.target.value)}/></label>}
      <label className="field">New league name<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="field">First matchday<input type="date" required min={today} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <p className="eyebrow">Teams in the new league · {TEAMS.map((t,i)=>teamInfo[t].name+' '+counts[i]).join(' · ')}</p>
      <div>{active.map(p=><div className="roster-row" key={p.id}><Avatar p={p}/><div className="roster-name"><strong>{p.name}</strong><span>Now {teamInfo[p.team].name}</span></div><Picker label={'Team for '+p.name} value={teamOf(p)} onChange={v=>setTeams({...teams,[p.id]:v as Team})} options={teamOptions(teamInfo)}/></div>)}</div>
      <button className="primary-btn" disabled={busy||counts.some(c=>!c)}>Start {name}<ArrowRight/></button>
    </form></section>
}
function ClubAdmin({data,busy,action,confirm,onNewMatchday,onExport,onToggleAdmin}:{data:PublicClub;busy:boolean;action:Action;confirm:Confirm;onNewMatchday:()=>void;onExport:()=>void;onToggleAdmin:(p:Player)=>void}){
  const admins=data.players.filter(p=>p.id===data.owner||data.admins.includes(p.id));
  return <div className="form-stack">
    <section><div className="section-title"><h2>Matchdays</h2></div><div className="two-columns">
      <section className="panel"><div className="panel-head"><h2>Schedule and export</h2><CalendarDays size={20}/></div><p className="subtle mb-4">Schedule one matchday or a weekly series. Attendance and opening teams are set on the day.</p>
        <div className="action-row"><button className="primary-btn" onClick={onNewMatchday}><Plus/>New matchday</button><button className="secondary-btn" onClick={onExport}><Download/>Export stats</button></div></section>
      <UndoRound data={data} busy={busy} action={action} confirm={confirm}/>
      <InsertRound data={data} busy={busy} action={action} confirm={confirm}/></div></section>
    {data.isOwner&&<section><div className="section-title"><h2>Leagues</h2></div><StartLeague data={data} busy={busy} action={action} confirm={confirm}/></section>}
    <section><div className="section-title"><h2>Admins and chat</h2></div><div className="two-columns">
      <section className="panel"><div className="panel-head"><h2>Admins</h2><Shield size={20}/></div>
      {admins.map(p=><div className="roster-row" key={p.id}><Avatar p={p}/><div className="roster-name"><strong><PlayerLink id={p.id} players={data.players}/><span className="role-tag">{p.id===data.owner?'Owner':'Admin'}</span></strong></div>{data.isOwner&&p.id!==data.owner&&<button className="secondary-btn" onClick={()=>onToggleAdmin(p)}><Shield/>Remove admin</button>}</div>)}
      <p className="help mt-3">Only the owner adds or removes admins. Make someone an admin from their row under Manage on their team page.</p></section>
      <ChatPanel data={data} room={ADMIN_CHAT} confirm={confirm}/></div></section>
    <section><div className="section-title"><h2>Scoring and awards</h2></div><div className="form-stack">
      <PlayerScoring data={data} busy={busy} action={action}/>
      <FairPlayVoters data={data} busy={busy} action={action}/></div></section>
    <section><div className="section-title"><h2>History</h2></div>
      <section className="panel"><div className="panel-head"><h2>Edit log</h2><History size={22}/></div><p className="subtle">Every corrected, undone or added game, every player added to or removed from attendance, every matchday deletion, every player transfer and every board post or comment an admin removed, newest first.</p><EditLog entries={data.log??[]} players={data.players} showDay/></section></section>
  </div>
}
const POSITION_LABELS:Record<ScoringPosition,string>={Goalkeeper:'Goalkeepers',Defender:'Defenders',Midfielder:'Midfielders',Forward:'Forwards'};
// Each active player's scoring position and tier, grouped by position. Only admins see these; a change leaves closed days' scores alone.
function PlayerScoring({data,busy,action}:{data:PublicClub;busy:boolean;action:Action}){const teamInfo=useContext(TeamsCtx);
  const active=data.players.filter(p=>p.active!==false).sort((a,b)=>a.name.localeCompare(b.name));
  async function save(p:Player,change:{tier?:Tier;scoringPosition?:ScoringPosition}){const current=scoringOf(p);if(await action('setScoring',{playerId:p.id,tier:current.tier,scoringPosition:current.position,...change}))toast.success(p.name+'’s scoring updated.')}
  return <section className="panel"><div className="panel-head"><h2>Player scoring</h2><Target size={20}/></div><p className="subtle mb-4">Position and tier set how much each goal and assist is worth in the combined score. Tier 1 is the strongest group, so its goals count least. Players without a setting count as tier 3 at their profile position. A change applies to matchdays whose voting has not closed; closed ones keep the values players had when voting closed. Only admins see this.</p>
    {SCORING_POSITIONS.map(position=>{const group=active.filter(p=>scoringOf(p).position===position);return <div key={position}><h3 className="manage-subhead">{POSITION_LABELS[position]} · {group.length}</h3>
      {group.map(p=>{const current=scoringOf(p);return <div className="roster-row" key={p.id}><Avatar p={p}/><div className="roster-name"><strong>{p.name}</strong><span>{teamInfo[p.team].name}{p.tier?'':' · Not set yet'}</span></div><div className="roster-actions">
        <Picker label={'Scoring position for '+p.name} value={current.position} disabled={busy} onChange={v=>save(p,{scoringPosition:v as ScoringPosition})} options={SCORING_POSITIONS.map(x=>({value:x,label:x}))}/>
        <Picker label={'Tier for '+p.name} value={String(current.tier)} disabled={busy} onChange={v=>save(p,{tier:Number(v) as Tier})} options={TIERS.map(t=>({value:String(t),label:'Tier '+t}))}/></div></div>})}
      {!group.length&&<p className="help">Nobody yet.</p>}</div>})}
  </section>
}
// A section of the Table page that the visitor can fold away.
function TableSection({title,children}:{title:string;children:ReactNode}){return <details className="table-section" open><summary className="section-title"><h2>{title}</h2><ChevronRight className="table-section-icon" size={22}/></summary>{children}</details>}
type SortValue=number|string;
// Rows in the order of the header the visitor last clicked: numbers start highest first and text A to Z; a second click reverses.
// Ties keep the table's own order. head() renders a clickable header for a column with a sort value.
function useSortedRows<T>(rows:T[],values:Record<string,(row:T)=>SortValue>){
  const [sort,setSort]=useState<{key:string;desc:boolean}|null>(null),value=sort?values[sort.key]:undefined;
  const sorted=sort&&value?[...rows].sort((a,b)=>{const x=value(a),y=value(b),order=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y));return sort.desc?-order:order}):rows;
  function head(key:string,short:ReactNode,full?:string,className?:string){const active=sort?.key===key,Icon=active?(sort.desc?ArrowDown:ArrowUp):ArrowUpDown;
    return <TableHead key={key} className={className} aria-sort={active?(sort.desc?'descending':'ascending'):'none'}><button type="button" className="sort-btn" onClick={()=>setSort(active?{key,desc:!sort.desc}:{key,desc:typeof (rows[0]&&values[key](rows[0]))==='number'})}>{full?<abbr title={full}>{short}</abbr>:short}<Icon size={12} aria-hidden="true"/></button></TableHead>}
  return {rows:sorted,head};
}
// Rank with ties sharing a place: one more than the number of rows strictly ahead.
function rankOf<T>(rows:T[],row:T,value:(row:T)=>number){return rows.filter(r=>value(r)>value(row)).length+1}
function LeagueTable({teams}:{teams:ReturnType<typeof teamStats>}){const teamInfo=useContext(TeamsCtx),open=useContext(LinksCtx);
  const position=(s:typeof teams[number])=>tablePosition(teams,s.team)??Infinity;
  const {rows,head}=useSortedRows(teams,{rank:position,team:s=>teamInfo[s.team].name,played:s=>s.played,points:s=>s.points,wins:s=>s.wins,draws:s=>s.draws,losses:s=>s.losses,gf:s=>s.gf,ga:s=>s.ga,gd:s=>s.gd});
  return <><div className="table-wrap"><Table className="league-table"><TableHeader><TableRow>{head('rank','#')}{head('team','Team')}{head('played','P','Played')}{head('points','Pts','Points')}{head('wins','W','Wins')}{head('draws','D','Draws')}{head('losses','L','Losses')}{head('gf','GF','Goals for')}{head('ga','GA','Goals against')}{head('gd','GD','Goal difference')}<TableHead><abbr title="Last five games">Form</abbr></TableHead><TableHead/></TableRow></TableHeader>
    <TableBody>{rows.map(s=><TableRow key={s.team} className="row-link" onClick={()=>open.team(s.team)}><TableCell>{tablePosition(teams,s.team)??'—'}</TableCell><TableCell><div className="cell-team"><Crest team={s.team}/><TeamLink team={s.team}/></div></TableCell><TableCell>{s.played}</TableCell><TableCell className="wins-cell">{s.points}</TableCell><TableCell>{s.wins}</TableCell><TableCell>{s.draws}</TableCell><TableCell>{s.losses}</TableCell><TableCell>{s.gf}</TableCell><TableCell>{s.ga}</TableCell><TableCell>{s.gd>0?'+':''}{s.gd}</TableCell><TableCell><div className="whitespace-nowrap">{s.form.slice(-5).map((f,i)=><span className={'form-dot '+f} key={i}>{f}</span>)}{!s.form.length?'—':''}</div></TableCell><TableCell><ChevronRight className="row-chevron" size={16} aria-hidden="true"/></TableCell></TableRow>)}</TableBody></Table></div>
    <p className="table-note">Points (3 for a win, 1 for a draw), then goal difference, then goals scored.</p></>
}
// Every league's points in one place: the team points and stat points each player earned, per league and in total.
function StatsPage({data}:{data:PublicClub}){const leagues=leaguesOf(data.leagues);
  return <div className="rise"><div className="page-heading"><div><div className="eyebrow">ALL LEAGUES / STATS</div><h1>Club stats</h1><p className="page-intro">Points from this league and the ones before it.</p></div></div>
    <TableSection title="Team points by player"><TeamPointsTable data={data} leagues={leagues}/></TableSection>
    <TableSection title="Points by league"><LeaguePointsTable data={data} leagues={leagues}/></TableSection></div>
}
// The team points each player earned in the games they played, per league with the team they played for, and in total.
function TeamPointsTable({data,leagues}:{data:PublicClub;leagues:League[]}){
  const stats=playerStats(data.players,data.days),season=playerOfTheSeason(data.days,data.polls);
  const lines=teamPointsByPlayer(leagues,data.days).map(l=>{const s=stats.find(x=>x.id===l.candidate);return {...l,goals:s?.goals??0,assists:s?.assists??0,season:season.find(x=>x.candidate===l.candidate)?.points??0}}),name=(id:string)=>data.players.find(p=>p.id===id)?.name??'';
  const teamName=(league:League,team:Team)=>(league.teams??data.teams)[team].name;
  const {rows,head}=useSortedRows(lines,{rank:l=>rankOf(lines,l,x=>x.total),player:l=>name(l.candidate),...Object.fromEntries(leagues.map(lg=>['league:'+lg.id,(l:typeof lines[number])=>l.byLeague[lg.id]])),total:l=>l.total,goals:l=>l.goals,assists:l=>l.assists,season:l=>l.season});
  return <section className="panel"><p className="subtle mb-4">The points each player won for their team in the games they played: 3 for a win and 1 for a draw. Points stay with the player when they move team, and each league shows the team they won them for. Goals, assists and player of the season points are across all leagues.</p>
    {lines.length?<div className="table-wrap"><Table className="player-table league-points-table"><TableHeader><TableRow>{head('rank','#')}{head('player','Player',undefined,'player-cell')}{leagues.map(lg=>head('league:'+lg.id,<><span className="wide-label">{lg.name}</span><span className="narrow-label">{leagueInitials(lg.name)}</span></>,lg.name+' team points'))}{head('total',<><span className="wide-label">All leagues</span><span className="narrow-label">All</span></>,'Team points across all leagues')}{head('goals','G','Goals, all leagues')}{head('assists','A','Assists, all leagues')}{head('season','POTS','Player of the season points, all leagues')}</TableRow></TableHeader>
      <TableBody>{rows.map(l=><TableRow key={l.candidate}><TableCell>{rankOf(lines,l,x=>x.total)}</TableCell><TableCell className="player-cell"><PlayerLink id={l.candidate} players={data.players} fallback="Former player"/></TableCell>{leagues.map(lg=><TableCell key={lg.id}>{l.teams[lg.id].length?<>{l.byLeague[lg.id]}<span className="score-sub">{l.teams[lg.id].map(t=>teamName(lg,t)).join(' / ')}</span></>:'—'}</TableCell>)}<TableCell><span className="wins-cell">{l.total}</span></TableCell><TableCell>{l.goals}</TableCell><TableCell>{l.assists}</TableCell><TableCell>{l.season}</TableCell></TableRow>)}</TableBody></Table></div>
      :<p className="help">Points appear once a game is played.</p>}
  </section>
}
// A league's name shortened for a phone's column header: each word's first letter, numbers kept whole (League 2 → L2).
const leagueInitials=(name:string)=>name.split(/\s+/).map(w=>/^\d+$/.test(w)?w:w[0]).join('').toUpperCase();
// Each player's stat points added up in each league, oldest league first, and their total, highest total first.
function LeaguePointsTable({data,leagues}:{data:PublicClub;leagues:League[]}){
  const stats=playerStats(data.players,data.days),season=playerOfTheSeason(data.days,data.polls),num=(n:number)=>(Math.round(n*10)/10).toFixed(1);
  const lines=pointsByLeague(leagues,data.days,data.polls).map(l=>{const s=stats.find(x=>x.id===l.candidate);return {...l,goals:s?.goals??0,assists:s?.assists??0,season:season.find(x=>x.candidate===l.candidate)?.points??0}}),name=(id:string)=>data.players.find(p=>p.id===id)?.name??'';
  const {rows,head}=useSortedRows(lines,{rank:l=>rankOf(lines,l,x=>x.total),player:l=>name(l.candidate),...Object.fromEntries(leagues.map(lg=>['league:'+lg.id,(l:typeof lines[number])=>l.byLeague[lg.id]])),total:l=>l.total,goals:l=>l.goals,assists:l=>l.assists,season:l=>l.season});
  return <section className="panel"><p className="subtle mb-4">Each player’s stat points added up over every matchday of each league whose voting has closed, and their total across all leagues, with their goals, assists and player of the season points across all leagues.</p>
    {lines.length?<div className="table-wrap"><Table className="player-table league-points-table"><TableHeader><TableRow>{head('rank','#')}{head('player','Player',undefined,'player-cell')}{leagues.map(lg=>head('league:'+lg.id,<><span className="wide-label">{lg.name}</span><span className="narrow-label">{leagueInitials(lg.name)}</span></>,lg.name+' stat points'))}{head('total','Total','Total stat points')}{head('goals','G','Goals, all leagues')}{head('assists','A','Assists, all leagues')}{head('season','POTS','Player of the season points, all leagues')}</TableRow></TableHeader>
      <TableBody>{rows.map(l=><TableRow key={l.candidate}><TableCell>{rankOf(lines,l,x=>x.total)}</TableCell><TableCell className="player-cell"><PlayerLink id={l.candidate} players={data.players} fallback="Former player"/></TableCell>{leagues.map(lg=><TableCell key={lg.id}>{num(l.byLeague[lg.id])}</TableCell>)}<TableCell><span className="wins-cell">{num(l.total)}</span></TableCell><TableCell>{l.goals}</TableCell><TableCell>{l.assists}</TableCell><TableCell>{l.season}</TableCell></TableRow>)}</TableBody></Table></div>
      :<p className="help">Points appear once a matchday’s voting closes.</p>}
  </section>
}
// Each player's stat points averaged over the closed matchdays in the period, highest first.
function AverageTable({data,days}:{data:PublicClub;days:Day[]}){
  const lines=averageStatPoints(days,data.polls),name=(id:string)=>data.players.find(p=>p.id===id)?.name??'';
  const {rows,head}=useSortedRows(lines,{rank:l=>rankOf(lines,l,x=>x.average),player:l=>name(l.candidate),matchdays:l=>l.matchdays,average:l=>l.average});
  return <section className="panel"><p className="subtle mb-4">Each player’s stat points averaged over the matchdays they played, counted once each matchday’s voting closes.</p>
    {lines.length?<div className="table-wrap"><Table className="player-table"><TableHeader><TableRow>{head('rank','#')}{head('player','Player',undefined,'player-cell')}{head('matchdays','MD','Matchdays counted')}{head('average','Avg PTS','Average stat points')}</TableRow></TableHeader>
      <TableBody>{rows.map(l=><TableRow key={l.candidate}><TableCell>{rankOf(lines,l,x=>x.average)}</TableCell><TableCell className="player-cell"><PlayerLink id={l.candidate} players={data.players} fallback="Former player"/></TableCell><TableCell>{l.matchdays}</TableCell><TableCell><span className="wins-cell">{l.average.toFixed(1)}</span></TableCell></TableRow>)}</TableBody></Table></div>
      :<p className="help">Averages appear once a matchday’s voting closes.</p>}
  </section>
}
// Points from each closed matchday in the period: 3 for the best combined score, 2 for second and 1 for third.
function SeasonTable({data,days}:{data:PublicClub;days:Day[]}){
  const lines=playerOfTheSeason(days,data.polls),name=(id:string)=>data.players.find(p=>p.id===id)?.name??'';
  const {rows,head}=useSortedRows(lines,{rank:l=>rankOf(lines,l,x=>x.points),player:l=>name(l.candidate),points:l=>l.points,first:l=>l.first,second:l=>l.second,third:l=>l.third});
  return <section className="panel"><p className="subtle mb-4">After each matchday’s voting closes, the best combined score earns 3 points, the second best 2 and the third 1. Tied players share the place.</p>
    {lines.length?<div className="table-wrap"><Table className="player-table"><TableHeader><TableRow>{head('rank','#')}{head('player','Player',undefined,'player-cell')}{head('points','Pts','Points')}{head('first','1st','Best score of the day')}{head('second','2nd','Second best score')}{head('third','3rd','Third best score')}</TableRow></TableHeader>
      <TableBody>{rows.map(l=><TableRow key={l.candidate}><TableCell>{rankOf(lines,l,x=>x.points)}</TableCell><TableCell className="player-cell"><PlayerLink id={l.candidate} players={data.players} fallback="Former player"/></TableCell><TableCell><span className="wins-cell">{l.points}</span></TableCell><TableCell>{l.first}</TableCell><TableCell>{l.second}</TableCell><TableCell>{l.third}</TableCell></TableRow>)}</TableBody></Table></div>
      :<p className="help">Points appear once a matchday’s voting closes.</p>}
  </section>
}
// A closed matchday's score line for every player. Admins also see each player's scoring position on that day, never their tier, and how their stat points add up.
function PlayerScores({data,day}:{data:PublicClub;day:Day}){
  const lines=day.poll==='closed'?data.polls[day.id]?.scores??[]:[],working=data.isAdmin&&day.poll==='closed'?dayScores(day,data.players,data.polls[day.id]?.tally??[]):[],player=(id:string)=>data.players.find(p=>p.id===id)!;
  const {rows,head}=useSortedRows(lines,{rank:l=>rankOf(lines,l,x=>x.score),player:l=>player(l.candidate)?.name??'',games:l=>l.games,goals:l=>l.goals,assists:l=>l.assists,conceded:l=>l.conceded??-1,points:l=>l.points,votes:l=>l.votes,score:l=>l.score});
  if(!lines.length)return <div className="panel"><p className="help">{day.poll==='closed'?'No player scores for this matchday.':'Player scores appear once voting closes.'}</p></div>;
  return <section className="panel"><p className="subtle mb-4">Stat points value each goal and assist by position, plus points for games played and, for keepers and defenders, for defending. Stat points and votes are each scaled so the day’s best gets 50 of the 100.</p>
    <div className="table-wrap"><Table className="player-table score-table"><TableHeader><TableRow>{head('rank','#')}{head('player','Player',undefined,'player-cell')}{head('games','GP','Games played')}{head('goals','G','Goals')}{head('assists','A','Assists')}{head('conceded','GC','Goals conceded')}{head('points','PTS','Points')}{head('votes','Vote','Votes')}{head('score','Score','Score')}</TableRow></TableHeader>
      <TableBody>{rows.map(l=>{const admin=working.find(w=>w.id===l.candidate);return <TableRow key={l.candidate}><TableCell>{rankOf(lines,l,x=>x.score)}</TableCell><TableCell className="player-cell"><PlayerLink id={l.candidate} players={data.players}/>{admin&&<span className="score-sub">{admin.position}</span>}</TableCell><TableCell>{l.games}</TableCell><TableCell>{l.goals}</TableCell><TableCell>{l.assists}</TableCell><TableCell>{l.conceded??<span aria-label="Doesn’t count">–</span>}</TableCell><TableCell><span className="stat-points">{l.points}{admin&&<Popover><PopoverTrigger className="points-help" aria-label={'How '+player(l.candidate).name+'’s stat points add up'}><CircleQuestionMark size={15}/></PopoverTrigger><PopoverContent className="points-working">{pointsFormula(admin)}</PopoverContent></Popover>}</span></TableCell><TableCell>{l.votes}</TableCell><TableCell><span className="wins-cell">{l.score.toFixed(1)}</span></TableCell></TableRow>})}</TableBody></Table></div>
  </section>
}
// The players who vote for the fair play award after each matchday. Any admin adds or removes them; they need not attend.
function FairPlayVoters({data,busy,action}:{data:PublicClub;busy:boolean;action:Action}){
  const [playerId,setPlayerId]=useState(''),voters=data.players.filter(p=>data.fairPlayVoters.includes(p.id)),others=data.players.filter(p=>p.active!==false&&!data.fairPlayVoters.includes(p.id));
  return <section className="panel"><div className="panel-head"><h2>Fair play voters</h2><ShieldCheck size={20}/></div><p className="subtle mb-4">After their player-of-the-day vote, these players vote for one player for the fair play award. They don’t need to attend the matchday.</p>
    {voters.length?voters.map(p=><div className="roster-row" key={p.id}><Avatar p={p}/><div className="roster-name"><strong><PlayerLink id={p.id} players={data.players}/></strong><span>{p.active===false?'Removed from the roster':p.linked?'Account connected':'Invite pending'}</span></div><button className="secondary-btn remove-btn" disabled={busy} onClick={async()=>{if(await action('setFairPlayVoter',{playerId:p.id,voter:false}))toast.success(p.name+' no longer votes for fair play.')}}><UserMinus size={14}/>Remove</button></div>):<p className="help">No fair-play voters yet.</p>}
    {others.length>0&&<div className="action-row mt-4"><label className="field">Add a fair-play voter<Picker label="Add a fair-play voter" value={playerId} onChange={setPlayerId} options={others.map(p=>({value:p.id,label:p.name}))}/></label><button className="secondary-btn" disabled={busy||!playerId} onClick={async()=>{const name=others.find(p=>p.id===playerId)?.name;if(await action('setFairPlayVoter',{playerId,voter:true})){setPlayerId('');toast.success(name+' now votes for fair play.')}}}><Plus size={14}/>Add voter</button></div>}
  </section>
}
// Undo the latest round of any matchday that has one; earlier rounds are corrected with Edit on the matchday's Results.
function UndoRound({data,busy,action,confirm}:{data:PublicClub;busy:boolean;action:Action;confirm:Confirm}){const teamInfo=useContext(TeamsCtx);
  const days=[...data.days].filter(d=>d.rounds.length).sort((a,b)=>b.date.localeCompare(a.date));const [dayId,setDayId]=useState(days[0]?.id??'');
  const day=days.find(d=>d.id===dayId)??days[0],round=day?.rounds.at(-1),number=day?.rounds.length;
  return <section className="panel"><div className="panel-head"><h2>Undo a round</h2><Undo2 size={20}/></div><p className="subtle mb-4">Removes the latest round recorded on a matchday, with its goals, assists and win. Voting is unchanged. Correct earlier rounds with Edit on the matchday’s Results.</p>
    {day&&round?<div className="form-stack"><label className="field">Matchday<Picker label="Matchday" value={day.id} onChange={setDayId} options={days.map(d=>({value:d.id,label:dateLabel(d.date)}))}/></label>
      <p className="subtle">Round {number}: <strong className="team-name" style={teamVars(teamInfo[round.a])}>{teamInfo[round.a].name}</strong> {round.scoreA}–{round.scoreB} <strong className="team-name" style={teamVars(teamInfo[round.b])}>{teamInfo[round.b].name}</strong></p>
      <div className="action-row"><button className="secondary-btn remove-btn" disabled={busy} onClick={()=>confirm({title:'Undo round '+number+' on '+dateLabel(day.date)+'?',description:`${teamInfo[round.a].name} ${round.scoreA}–${round.scoreB} ${teamInfo[round.b].name} is removed with its goals, assists and win, and the live board goes back to that game. Voting is unchanged.`,action:async()=>{if(await action('undoRound',{dayId:day.id,roundId:round.id}))toast.success('Round '+number+' removed.')}})}><Undo2 size={14}/>Undo round {number}</button></div></div>
    :<p className="help">No rounds have been recorded yet.</p>}
  </section>
}
// Adds a game that was played but never recorded, before one of a finished matchday's games. Only once the session is over:
// inserting renumbers the later games, and the live board keeps an unsaved game under its number.
function InsertRound({data,busy,action,confirm}:{data:PublicClub;busy:boolean;action:Action;confirm:Confirm}){const teamInfo=useContext(TeamsCtx);
  const today=clubToday(),days=data.days.filter((d):d is ReadyDay=>isReady(d)&&d.rounds.length>0&&(d.date<today||!!d.ended||d.poll==='closed')).sort((a,b)=>b.date.localeCompare(a.date));
  const [dayId,setDayId]=useState(days[0]?.id??''),[game,setGame]=useState(1);
  const day=days.find(d=>d.id===dayId)??days[0],position=day?Math.min(game,day.rounds.length):1;
  return <section className="panel"><div className="panel-head"><h2>Add a missed game</h2><ListPlus size={20}/></div><p className="subtle mb-4">Adds a game that was played but never recorded, before one of a matchday’s games. Its teams follow from the game before it; later games keep their teams and results as played. Available once the matchday’s session is over.</p>
    {day?<div className="form-stack"><label className="field">Matchday<Picker label="Matchday" value={day.id} onChange={setDayId} options={days.map(d=>({value:d.id,label:dateLabel(d.date)}))}/></label>
      <label className="field">Add it<Picker label="Add it" value={String(position)} onChange={v=>setGame(Number(v))} options={day.rounds.map((r,i)=>({value:String(i+1),label:`Before game ${i+1}: ${teamInfo[r.a].name} ${r.scoreA}–${r.scoreB} ${teamInfo[r.b].name}`}))}/></label>
      <MissedGame key={day.id+':'+position} day={day} position={position} players={data.players} busy={busy} action={action} confirm={confirm}/></div>
    :<p className="help">No finished matchday has games yet.</p>}
  </section>
}
// The missed game's score sheet: its teams are the ones the live board would have chosen after the games before it.
function MissedGame({day,position,players,busy,action,confirm}:{day:ReadyDay;position:number;players:Player[];busy:boolean;action:Action;confirm:Confirm}){
  const teamInfo=useContext(TeamsCtx);const before=day.rounds.slice(0,position-1),n=nextMatch({...day,rounds:before});
  const inPlay=day.roster.filter(r=>r.team===n.a||r.team===n.b).map(r=>({...players.find(p=>p.id===r.id)!,team:r.team}));
  const fresh=()=>freshDraft(inPlay.map(p=>p.id),carriedKeepers(before,n.a,n.b)),[draft,setDraft]=useState<GameDraft>(fresh),payload=roundPayload(draft,n.a,n.b);
  const add=()=>confirm({title:'Add game '+position+' on '+dateLabel(day.date)+'?',description:`${teamInfo[n.a].name} ${payload.scoreA}–${payload.scoreB} ${teamInfo[n.b].name} is added as game ${position}. The games after it move up one number and keep their teams and results as played.`,action:async()=>{if(await action('insertRound',{dayId:day.id,position,...payload})){setDraft(fresh());toast.success('Game '+position+' added.')}}});
  return <><p className="subtle">Game {position}: <strong className="team-name" style={teamVars(teamInfo[n.a])}>{teamInfo[n.a].name}</strong> v <strong className="team-name" style={teamVars(teamInfo[n.b])}>{teamInfo[n.b].name}</strong>{position>1?', from game '+(position-1)+'’s result.':', the opening teams.'}</p>
    <div className="form-stack edit-round"><ScoreSheet a={n.a} b={n.b} players={inPlay} lineup={draft.lineup} goals={draft.goals} keepers={draft.keepers} emptyHint="No goals: a 0–0 draw." onChange={patch=>setDraft(d=>({...d,...patch}))}/></div>
    <div className="action-row"><button className="primary-btn" disabled={busy} onClick={add}><ListPlus size={14}/>Add as game {position}</button></div></>
}
function AwardWinner({winner,joint,players}:{winner:CombinedScore;joint:boolean;players:Player[]}){const p=players.find(x=>x.id===winner.candidate);return <div className="trophy-winner"><Avatar p={p} size="lg"/><div><div className="eyebrow">{joint?'JOINT PLAYER OF THE DAY':'PLAYER OF THE DAY'}</div><h3><PlayerLink id={winner.candidate} players={players}/></h3><p className="subtle">{winner.score.toFixed(1)} / 100 · Votes and stats</p></div></div>}
function FairPlayWinner({winner,joint,players}:{winner:{candidate:string;votes:number};joint:boolean;players:Player[]}){const p=players.find(x=>x.id===winner.candidate);return <div className="trophy-winner"><Avatar p={p} size="lg"/><div><div className="eyebrow">{joint?'JOINT FAIR PLAY AWARD':'FAIR PLAY AWARD'}</div><h3><PlayerLink id={winner.candidate} players={players}/></h3><p className="subtle">{winner.votes} votes · Chosen by the fair-play voters</p></div></div>}
function RoundCard({day,round:r,index,players,admin,busy,action,onEdit}:{day:Day;round:Round;index:number;players:Player[];admin:boolean;busy:boolean;action:Action;onEdit?:()=>void}){const teamInfo=useContext(TeamsCtx);return <article className="round-card"><div className="round-main"><span className="round-number">ROUND {String(index+1).padStart(2,'0')}</span><TeamLink team={r.a}/><span className="score"><AnimatedNumber value={r.scoreA}/> : <AnimatedNumber value={r.scoreB}/></span><TeamLink team={r.b} className="away"/></div><div className="round-goals">{r.goals.length?r.goals.map((g,k)=><span key={k}><Goal/>{g.ownGoal?'Own goal':<PlayerLink id={g.scorer} players={players} fallback="Scorer not recorded"/>}{g.assist&&<> · assist: <PlayerLink id={g.assist} players={players}/></>}</span>):<span>No goals</span>}<span className="ml-auto">{r.winner?teamInfo[r.winner].name+' stay on':'Draw · '+teamInfo[r.exit].name+' rotate off'}</span>{onEdit&&<button className="text-btn" disabled={busy} onClick={onEdit}><Pencil size={14}/>Edit</button>}</div>{(r.videoUrl||admin)&&<RoundVideo day={day} round={r} admin={admin} busy={busy} action={action}/>}</article>}

function VideoEmbed({url,title}:{url:string;title:string}){const embed=embedVideo(url);return <div className="video-frame">{embed?<iframe title={title} src={embed} allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen loading="lazy"/>:<a className="video-external" href={url} target="_blank" rel="noopener noreferrer"><span className="video-play">▶</span><strong>{title}</strong><small>Opens the shared video in a new tab</small></a>}</div>}
function Gameday({day,players,busy,action,confirm}:{day:ReadyDay;players:Player[];busy:boolean;action:Action;confirm:(c:{title:string;description:string;action:()=>void})=>void}){
  const teamInfo=useContext(TeamsCtx);const n=nextMatch(day),game=day.rounds.length+1,key=draftKey(day.id,game);
  const inPlay=day.roster.filter(r=>r.team===n.a||r.team===n.b).map(r=>({...players.find(p=>p.id===r.id)!,team:r.team}));
  const [draft,setDraft]=useState<GameDraft>(()=>loadDraft(key)??freshDraft(inPlay.map(p=>p.id),carriedKeepers(day.rounds,n.a,n.b))),[now,setNow]=useState(()=>Date.now());const buzzed=useRef(false);
  useEffect(()=>storeDraft(key,draft),[key,draft]);
  useEffect(()=>{if(draft.startedAt===null)return;const t=setInterval(()=>setNow(Date.now()),500);return ()=>clearInterval(t)},[draft.startedAt]);
  const left=gameClock(draft,now),{scoreA,scoreB}=roundPayload(draft,n.a,n.b);
  useEffect(()=>{if(left>0){buzzed.current=false;return}if(draft.startedAt!==null&&!buzzed.current){buzzed.current=true;navigator.vibrate?.([300,150,300])}},[left,draft.startedAt]);
  function toggleClock(){const t=Date.now();setNow(t);setDraft(d=>d.startedAt===null?{...d,startedAt:t}:{...d,elapsed:d.elapsed+t-d.startedAt,startedAt:null})}
  function endGame(){const winner=scoreA===scoreB?null:scoreA>scoreB?n.a:n.b;confirm({title:`End game ${game}: ${teamInfo[n.a].name} ${scoreA}–${scoreB} ${teamInfo[n.b].name}?`,description:(winner?teamInfo[winner].name+' stay on':'A draw: '+teamInfo[n.incumbent].name+' leave')+' and '+teamInfo[n.waiting].name+' come on. An admin can undo it under Me → Club admin.',action:async()=>{if(await action('addRound',{dayId:day.id,...roundPayload(draft,n.a,n.b)})){forgetDraft(key);toast.success('Game '+game+' saved. Stats updated.')}}})}
  const inProgress=draft.startedAt!==null||draft.elapsed>0||draft.goals.length>0;
  function endDay(){const played=day.rounds.length;confirm({title:'End the '+dateLabel(day.date)+' matchday?',description:`${played} ${played===1?'game':'games'} recorded. No more games can be added unless an admin resumes the matchday.${day.poll==='ready'?' Player-of-the-day voting opens now.':''} Saved games can still be edited.`,action:async()=>{if(await action('endDay',{dayId:day.id}))toast.success(day.poll==='ready'?'Matchday ended. Voting is open.':'Matchday ended.')}})}
  return <div className="gameday">
    <section className="panel live-board">
      <div className="live-head"><span className="eyebrow">GAME {game}</span><span className="subtle">{teamInfo[n.waiting].name} waiting · on a draw {teamInfo[n.incumbent].name} leave</span></div>
      <div className={'game-clock'+(left===0?' done':'')} role="timer">{left===0?'Time’s up':Math.floor(left/60000)+':'+String(Math.floor(left%60000/1000)).padStart(2,'0')}</div>
      <div className="action-row clock-controls"><button className="secondary-btn" onClick={toggleClock}>{draft.startedAt!==null?'Pause':draft.elapsed?'Resume':'Start 10 minutes'}</button><button className="text-btn" onClick={()=>setDraft(d=>({...d,elapsed:0,startedAt:null}))}>Reset clock</button></div>
      <ScoreSheet a={n.a} b={n.b} players={inPlay} lineup={draft.lineup} goals={draft.goals} keepers={draft.keepers} emptyHint="Tap Goal for each goal as it happens." onChange={patch=>setDraft(d=>({...d,...patch}))}/>
      <button className="primary-btn end-game" disabled={busy} onClick={endGame}><Flag/>End game {game}</button>
    </section>
    <section className="panel">
      <div className="panel-head"><h2>Today’s session</h2><CalendarDays size={22}/></div>
      <p className="subtle">{day.roster.length} attending · {day.rounds.length} games played</p>
      {day.rounds.length>0&&<ol className="session-results">{day.rounds.map((r,i)=><li key={r.id}><span className="tiny-label">G{i+1}</span><strong className="team-name" style={teamVars(teamInfo[r.a])}>{teamInfo[r.a].name}</strong> {r.scoreA}–{r.scoreB} <strong className="team-name" style={teamVars(teamInfo[r.b])}>{teamInfo[r.b].name}</strong></li>)}</ol>}
      <div className="end-day"><button className="secondary-btn" disabled={busy||inProgress} onClick={endDay}><CalendarCheck size={14}/>End matchday</button>
        <p className="help">{inProgress?`Save game ${game} with End game, or clear its clock and goals, before ending the matchday.`:'Wraps up the session: no more games can be added unless an admin resumes it.'}</p></div>
    </section>
  </div>
}
// Score buttons, the goal list and the lineup for one game: used live on Gameday and when an admin corrects a played game.
function ScoreSheet({a,b,players,lineup,goals,keepers,emptyHint,onChange}:{a:Team;b:Team;players:Player[];lineup:string[];goals:GoalEntry[];keepers:Keepers;emptyHint:string;onChange:(patch:{lineup?:string[];goals?:GoalEntry[];keepers?:Keepers})=>void}){
  const teamInfo=useContext(TeamsCtx);const [goalFor,setGoalFor]=useState<Team|null>(null);
  const {scoreA,scoreB}=roundPayload({...freshDraft(lineup),goals},a,b),name=(pid:string|null)=>players.find(p=>p.id===pid)?.name;
  // A keeper is one of their team's players in this game, so taking a player out of the lineup also clears them as keeper.
  const keeperFor=(t:Team,pid:string)=>{const next={...keepers};if(pid===NOT_SET)delete next[t];else next[t]=pid;onChange({keepers:next})};
  const changeLineup=(next:string[])=>onChange({lineup:next,keepers:Object.fromEntries(Object.entries(keepers).filter(([,pid])=>next.includes(pid)))});
  return <>
    <div className="live-score">{([[a,scoreA],[b,scoreB]] as const).map(([t,count])=><div className="live-side" key={t} style={teamVars(teamInfo[t])}><Crest team={t}/><strong>{teamInfo[t].name}</strong><span className="live-goals">{count}</span><button type="button" className="primary-btn goal-btn" onClick={()=>setGoalFor(t)}><Plus/>Goal</button><label className="keeper-field"><span>Goalkeeper</span><Picker label={teamInfo[t].name+' goalkeeper'} value={keepers[t]??NOT_SET} onChange={pid=>keeperFor(t,pid)} options={[{value:NOT_SET,label:'Not set'},...players.filter(p=>p.team===t&&lineup.includes(p.id)).map(p=>({value:p.id,label:p.name}))]}/></label></div>)}</div>
    {goals.length?<ol className="goal-log">{goals.map((g,i)=><li key={i}><span><strong className="team-name" style={teamVars(teamInfo[g.team])}>{teamInfo[g.team].name}</strong> · {g.ownGoal?'Own goal'+(g.scorer?' by '+name(g.scorer):''):name(g.scorer)||'Scorer not recorded'}{g.assist?' · assist '+name(g.assist):''}</span><button type="button" className="text-btn" onClick={()=>onChange({goals:goals.filter((_,k)=>k!==i)})}>Remove</button></li>)}</ol>:<p className="help">{emptyHint}</p>}
    <details><summary className="text-sm cursor-pointer text-primary">Players in this game · {lineup.length} selected</summary><Attendance players={players} selected={lineup} setSelected={changeLineup}/><p className="help mt-2">Deselect anyone who sat out. Players in the game get the appearance and, if their team wins, the win.</p></details>
    {goalFor&&<GoalDialog team={goalFor} against={goalFor===a?b:a} players={players.filter(p=>lineup.includes(p.id))} onClose={()=>setGoalFor(null)} onAdd={g=>{onChange({goals:[...goals,g]});setGoalFor(null)}}/>}
  </>
}
// Corrects a played game. Its teams stay fixed; the winner, and on a draw who rotates off, are recalculated on save.
function EditRoundDialog({day,round,players,busy,action,onClose}:{day:ReadyDay;round:Round;players:Player[];busy:boolean;action:Action;onClose:()=>void}){
  const teamInfo=useContext(TeamsCtx);const [lineup,setLineup]=useState(round.lineup),[goals,setGoals]=useState(round.goals),[keepers,setKeepers]=useState(round.keepers??{});
  const number=day.rounds.findIndex(r=>r.id===round.id)+1,payload=roundPayload({...freshDraft(lineup,keepers),goals},round.a,round.b);
  const inPlay=day.roster.filter(r=>r.team===round.a||r.team===round.b).map(r=>({...players.find(p=>p.id===r.id)!,team:r.team}));
  async function save(){if(await action('editRound',{dayId:day.id,roundId:round.id,...payload})){toast.success('Round '+number+' updated.');onClose()}}
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent className="dialog-panel wide"><DialogHeader><DialogTitle>Edit round {number}</DialogTitle><DialogDescription>{teamInfo[round.a].name} {payload.scoreA}–{payload.scoreB} {teamInfo[round.b].name}. The score follows the goal list. Later rounds stay as they were played.</DialogDescription></DialogHeader>
    <div className="form-stack edit-round"><ScoreSheet a={round.a} b={round.b} players={inPlay} lineup={lineup} goals={goals} keepers={keepers} emptyHint="No goals: a 0–0 draw." onChange={patch=>{if(patch.lineup)setLineup(patch.lineup);if(patch.goals)setGoals(patch.goals);if(patch.keepers)setKeepers(patch.keepers)}}/>
      <button type="button" className="primary-btn" disabled={busy} onClick={save}><Check/>Save round {number}</button></div>
  </DialogContent></Dialog>
}
// A played matchday is deleted by the owner alone or by three admins; approvals only count while their giver is an admin.
function DayDeletion({day,data,busy,action,confirm,onDeleted}:{day:Day;data:PublicClub;busy:boolean;action:Action;confirm:(c:{title:string;description:string;action:()=>void})=>void;onDeleted:()=>void}){
  const request=day.deletion,approved=!!data.me&&!!request?.approvals.includes(data.me);
  const counted=request?request.approvals.filter(pid=>pid===data.owner||data.admins.includes(pid)).length:0;
  const name=(pid:string)=>data.players.find(p=>p.id===pid)?.name??'A former admin';
  const done=(reply:Record<string,unknown>|null,pending:string)=>{if(!reply)return;if(reply.deleted){onDeleted();toast.success('Matchday deleted.')}else toast.success(pending)};
  const consequence='Its results, votes and uploaded clip are removed for everyone, and the standings are recalculated. This cannot be undone.';
  return <section className="panel day-deletion mt-5"><div className="panel-head"><h2>Delete matchday</h2><Trash2 size={22}/></div>
    {request?<>
      <p className="subtle">Requested by {name(request.requestedBy)} · <strong>{counted} of {DELETION_APPROVALS} admin approvals</strong></p>
      <p className="help">The matchday is deleted at {DELETION_APPROVALS} admin approvals, or as soon as the owner approves.</p>
      <div className="action-row">{!approved&&<button className="secondary-btn remove-btn" disabled={busy} onClick={()=>confirm({title:(data.isOwner?'Delete':'Approve deleting')+' the '+dateLabel(day.date)+' matchday?',description:consequence,action:async()=>done(await action('approveDayDeletion',{dayId:day.id}),'Approval recorded.')})}><Trash2 size={14}/>{data.isOwner?'Approve and delete':'Approve deletion'}</button>}
        <button className="text-btn" disabled={busy} onClick={async()=>{if(await action('cancelDayDeletion',{dayId:day.id}))toast.success('Deletion request withdrawn.')}}>Withdraw request</button></div>
    </>:<>
      <p className="help">{data.isOwner?'As the owner, you can delete this played matchday straight away.':'A played matchday is deleted once '+DELETION_APPROVALS+' admins approve, or the owner does. Your request counts as the first approval.'}</p>
      <button className="secondary-btn remove-btn" disabled={busy} onClick={()=>confirm({title:(data.isOwner?'Delete':'Request deleting')+' the '+dateLabel(day.date)+' matchday?',description:consequence,action:async()=>done(await action('requestDayDeletion',{dayId:day.id}),'Deletion requested. Other admins can now approve it.')})}><Trash2 size={14}/>Delete matchday</button>
    </>}
  </section>
}
const LOG_LABELS:Record<LogAction,string>={editRound:'Corrected a game',undoRound:'Undid a game',insertRound:'Added a missed game',addAttendee:'Added to attendance',removeAttendee:'Removed from attendance',requestDayDeletion:'Asked to delete the matchday',approveDayDeletion:'Approved deleting the matchday',cancelDayDeletion:'Withdrew the deletion request',deleteDay:'Matchday deleted',resetVoting:'Reset voting',removePost:'Removed a board post',removeComment:'Removed a board comment',removeMessage:'Removed a chat message',transferPlayer:'Transferred a player',startLeague:'Started a new league'};
const LOGGED_AT=new Intl.DateTimeFormat('en-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Edmonton'});
function EditLog({entries,players,showDay=false}:{entries:LogEntry[];players:Player[];showDay?:boolean}){
  const teamInfo=useContext(TeamsCtx);const name=(pid:string,missing='A former admin')=>players.find(p=>p.id===pid)?.name??missing;
  const game=(s:RoundSnapshot)=>teamInfo[s.a].name+' '+s.scoreA+'–'+s.scoreB+' '+teamInfo[s.b].name;
  if(!entries.length)return <p className="help">No corrections or deletions yet.</p>;
  return <ol className="edit-log">{entries.map(e=><li key={e.id}>{'dayId' in e?<>
    <strong>{LOG_LABELS[e.action]}{showDay&&<span> · {dateLabel(e.date)}</span>}</strong>
    {(e.before||e.after)&&<span>{e.before&&game(e.before)}{e.before&&e.after&&' → '}{e.after&&game(e.after)}</span>}
    {e.player&&<span>{name(e.player,'A former player')}</span>}
  </>:e.action==='transferPlayer'?<>
    <strong>{LOG_LABELS[e.action]}</strong>
    <span>{name(e.player,'A former player')} · {teamInfo[e.from].name} → {teamInfo[e.to].name}{e.until?', on loan until '+dateLabel(e.until,true):', permanent'}</span>
  </>:e.action==='startLeague'?<><strong>{LOG_LABELS[e.action]}</strong><span>{e.league}</span></>
  :<><strong>{LOG_LABELS[e.action]} · {teamInfo[e.team].name} board</strong><span>Written by {name(e.author,'a former player')}</span></>}
    <small>{name(e.by)} · {LOGGED_AT.format(new Date(e.at))}</small></li>)}</ol>
}
function GoalDialog({team,against,players,onClose,onAdd}:{team:Team;against:Team;players:Player[];onClose:()=>void;onAdd:(g:GoalEntry)=>void}){
  const teamInfo=useContext(TeamsCtx);const [ownGoal,setOwnGoal]=useState(false),[scorer,setScorer]=useState('unknown'),[assist,setAssist]=useState('none');
  const scorers=players.filter(p=>p.team===(ownGoal?against:team)),assists=players.filter(p=>p.team===team&&p.id!==scorer);
  return <Dialog open onOpenChange={v=>{if(!v)onClose()}}><DialogContent className="dialog-panel"><DialogHeader><DialogTitle>Goal for {teamInfo[team].name}</DialogTitle><DialogDescription>Record who scored. You can remove it from the game log.</DialogDescription></DialogHeader>
    <form className="form-stack" onSubmit={e=>{e.preventDefault();onAdd({team,scorer:scorer==='unknown'?null:scorer,assist:ownGoal||assist==='none'?null:assist,ownGoal})}}>
      <label className="checkbox-label"><Checkbox checked={ownGoal} onCheckedChange={v=>{setOwnGoal(!!v);setScorer('unknown');setAssist('none')}}/>Own goal by {teamInfo[against].name}</label>
      <label className="field">{ownGoal?'Own-goal scorer':'Goalscorer'}<Picker label="Goalscorer" value={scorer} onChange={v=>{setScorer(v);if(v===assist)setAssist('none')}} options={[{value:'unknown',label:'Not recorded'},...scorers.map(p=>({value:p.id,label:p.name}))]}/></label>
      {!ownGoal&&<label className="field">Assist<Picker label="Assist" value={assist} onChange={setAssist} options={[{value:'none',label:'No assist / not recorded'},...assists.map(p=>({value:p.id,label:p.name}))]}/></label>}
      <button className="primary-btn"><Check/>Add goal</button>
    </form></DialogContent></Dialog>
}
// A game in progress is a per-device convenience: storage may be unavailable (private browsing), so the board keeps working from memory.
// A draft saved before keepers existed has none.
function loadDraft(key:string):GameDraft|null{try{const saved=localStorage.getItem(key);return saved?{keepers:{},...JSON.parse(saved)} as GameDraft:null}catch{return null}}
function storeDraft(key:string,draft:GameDraft){try{localStorage.setItem(key,JSON.stringify(draft))}catch{/* storage unavailable: the draft stays in memory */}}
function forgetDraft(key:string){try{localStorage.removeItem(key)}catch{/* storage unavailable: nothing was saved */}}
function LateArrival({day,players,busy,action}:{day:Day;players:Player[];busy:boolean;action:Action}){
  const [playerId,setPlayerId]=useState(''),label=isPlayed(day)?'Add a missed player':'Late arrival';const absent=players.filter(p=>p.active!==false&&!day.roster.some(r=>r.id===p.id));
  if(!absent.length)return null;
  return <div className="action-row mt-4"><label className="field">{label}<Picker label={label} value={playerId} onChange={setPlayerId} options={absent.map(p=>({value:p.id,label:p.name}))}/></label><button className="secondary-btn" disabled={busy||!playerId} onClick={async()=>{const name=absent.find(p=>p.id===playerId)?.name;if(await action('addAttendee',{dayId:day.id,playerId})){setPlayerId('');toast.success(name+' added to attendance.'+(day.rounds.length?' Put them into their games with Edit under Results.':''))}}}><UserRoundCheck size={14}/>{isPlayed(day)?'Add to attendance':'Add late arrival'}</button></div>
}
function RoundVideo({day,round,admin,busy,action}:{day:Day;round:Round;admin:boolean;busy:boolean;action:Action}){
  const [url,setUrl]=useState(round.videoUrl||'');useEffect(()=>setUrl(round.videoUrl||''),[round.id,round.videoUrl]);
  return <div className="round-video">{round.videoUrl&&<details><summary>Watch this round</summary><VideoEmbed url={round.videoUrl} title="Round video"/></details>}
    {admin&&<div className="video-controls"><label className="field">Round link · YouTube, Vimeo or Google Drive<input type="url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="Paste a link to this round"/></label><button className="secondary-btn" disabled={busy||url===(round.videoUrl||'')} onClick={async()=>{if(await action('setRoundVideo',{dayId:day.id,roundId:round.id,videoUrl:url}))toast.success(url?'Round link saved.':'Round link removed.')}}>Save link</button></div>}
  </div>
}

function MatchVideoPanel({day,admin,busy,action,refresh,confirm}:{day:Day;admin:boolean;busy:boolean;action:Action;refresh:()=>Promise<PublicClub|null>;confirm:(c:{title:string;description:string;action:()=>void})=>void}){
  const [url,setUrl]=useState(day.videoUrl||''),[uploading,setUploading]=useState(false);
  useEffect(()=>setUrl(day.videoUrl||''),[day.id,day.videoUrl]);
  return <section className="match-video-panel"><div className="section-title"><h2>Matchday film</h2><span className="subtle"></span></div>
    {(day.videoKey||day.videoUrl)?<div className="match-video-grid">
      {day.videoKey&&<div className="video-frame"><video src={'/api/video?key='+encodeURIComponent(day.videoKey)} controls playsInline preload="metadata" aria-label="Matchday video clip"/></div>}
      {day.videoUrl&&<VideoEmbed url={day.videoUrl} title="Watch the full match"/>}
    </div>:<div className="video-empty"><span className="video-play">▶</span><div><strong>No video yet</strong><p>Add a match video.</p></div></div>}
    {admin&&<div className="video-controls"><label className="field">Full match link · YouTube, Vimeo or Google Drive<input type="url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="Paste a shareable full match video link"/></label><button className="secondary-btn" disabled={busy||url===(day.videoUrl||'')} onClick={async()=>{if(await action('setMatchVideo',{dayId:day.id,videoUrl:url}))toast.success('Match replay link saved.')}}>Save link</button><label className="secondary-btn upload-control"><Upload/>{uploading?'Uploading…':'Upload short match clip'}<input className="sr-only" type="file" accept="video/mp4,video/webm" disabled={uploading} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>20*1024*1024){toast.error('Choose a clip under 20 MB. For the full game, add a video link.');return}setUploading(true);try{const f=new FormData();f.set('target','matchday');f.set('dayId',day.id);f.set('video',file);const r=await fetch('/api/video',{method:'POST',body:f});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'Upload failed');await refresh();toast.success('Match clip uploaded.')}catch(err){toast.error((err as Error).message)}finally{setUploading(false);e.target.value=''}}}/></label>{day.videoKey&&<button className="text-btn" onClick={()=>confirm({title:'Remove the match clip?',description:'The uploaded clip will be deleted. The full match link and match statistics will stay saved.',action:async()=>{const r=await fetch('/api/video?key='+encodeURIComponent(day.videoKey!),{method:'DELETE'});if(r.ok){await refresh();toast.success('Match clip removed.')}else toast.error(((await r.json()) as {error?:string}).error)}})}>Remove clip</button>}<p className="help">Full-length games work best as a shared video link. Direct uploads are for short MP4 or WebM clips up to 20 MB.</p></div>}
  </section>;
}

function HighlightGallery({player,editable,canRemove,onUpdate,confirm}:{player:Player;editable:boolean;canRemove:boolean;onUpdate:()=>Promise<PublicClub|null>;confirm:(c:{title:string;description:string;action:()=>void})=>void}){
  const [kind,setKind]=useState('Goal'),[note,setNote]=useState(''),[uploading,setUploading]=useState(false);
  const items=player.highlights||[];
  return <section className="highlights-section"><div className="section-title"><h2>Personal highlights</h2><span className="subtle">Goals · assists · saves · fouls</span></div>
    {items.length?<div className="highlights-grid">{items.map(h=><article className="highlight-card" key={h.id}><div className="video-frame"><video controls playsInline preload="metadata" src={'/api/video?key='+encodeURIComponent(h.key)} aria-label={h.kind+' highlight by '+player.name}/></div><div className="highlight-caption"><div><strong>{h.kind}</strong>{h.note&&<p>{h.note}</p>}</div>{(editable||canRemove)&&<button className="text-btn" aria-label={'Remove '+h.kind+' clip'} onClick={()=>confirm({title:'Remove this highlight?',description:'This video will be deleted from the player profile. Goals, assists and game statistics remain saved.',action:async()=>{const r=await fetch('/api/video?key='+encodeURIComponent(h.key),{method:'DELETE'});if(r.ok){await onUpdate();toast.success('Highlight removed.')}else toast.error(((await r.json()) as {error?:string}).error)}})}><UserMinus size={16}/></button>}</div></article>)}</div>:<div className="video-empty"><span className="video-play">▶</span><div><strong>No highlights yet.</strong><p></p></div></div>}
    {editable&&<div className="highlight-upload"><Picker label="Highlight type" value={kind} onChange={setKind} options={['Goal','Assist','Save','Skill','Foul','Other'].map(v=>({value:v,label:v}))}/><label className="field"><span className="sr-only">Clip caption</span><input placeholder="A short caption (optional)" maxLength={100} value={note} onChange={e=>setNote(e.target.value)}/></label><label className="primary-btn upload-control"><Upload/>{uploading?'Uploading…':'Add highlight'}<input className="sr-only" type="file" accept="video/mp4,video/webm" disabled={uploading||items.length>=12} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>20*1024*1024){toast.error('Choose a short MP4 or WebM clip under 20 MB.');return}setUploading(true);try{const f=new FormData();f.set('target','profile');f.set('playerId',player.id);f.set('kind',kind);f.set('note',note);f.set('video',file);const r=await fetch('/api/video',{method:'POST',body:f});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'Upload failed');await onUpdate();setNote('');toast.success('Highlight added to your profile.')}catch(err){toast.error((err as Error).message)}finally{setUploading(false);e.target.value=''}}}/></label><p className="help">Up to twelve short clips per player, 20 MB each. The organiser posts clips to player profiles.</p></div>}
  </section>;
}

type Confirm=(c:{title:string;description:string;action:()=>void})=>void;
type Preview={file:File;url:string};
const BOARD_REFRESH_MS=60_000;
const RELATIVE=new Intl.RelativeTimeFormat('en-CA',{numeric:'auto'}),POSTED_ON=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'America/Edmonton'});
function postedAgo(at:number){const seconds=Math.round((at-Date.now())/1000);if(seconds<-7*86400)return POSTED_ON.format(new Date(at));for(const [unit,size] of [['day',86400],['hour',3600],['minute',60]] as const)if(Math.abs(seconds)>=size)return RELATIVE.format(Math.round(seconds/size),unit);return 'just now'}
const boardImage=(key:string)=>'/api/board/image?key='+encodeURIComponent(key);
async function boardRequest(fields:Record<string,string|File[]>){const form=new FormData();for(const [k,v] of Object.entries(fields))for(const item of [v].flat())form.append(k,item);const r=await fetch('/api/board',{method:'POST',body:form});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'The team board could not be updated. Please try again.');return j}
// A team's private discussion, shown on its team page only to its own players; admins on the team also moderate it.
function TeamBoard({data,team,confirm}:{data:PublicClub;team:Team;confirm:Confirm}){
  const teamInfo=useContext(TeamsCtx);
  const [posts,setPosts]=useState<BoardPost[]|null>(null),[next,setNext]=useState<string|null>(null),[loadingMore,setLoadingMore]=useState(false),[viewing,setViewing]=useState('');
  // What is on screen now, so a response that arrives after a team switch is dropped.
  const shown=useRef({team,posts});useEffect(()=>{shown.current={team,posts}});
  async function fetchPage(before?:string){const r=await fetch('/api/board?team='+team+(before?'&before='+encodeURIComponent(before):''),{cache:'no-store'});const j=await r.json() as BoardPage&{error?:string};if(!r.ok)throw new Error(j.error||'The team board could not load.');return j}
  // Reloads the newest page and keeps any older posts of this board already loaded beneath it.
  async function refresh(){const forTeam=team;try{const first=await fetchPage();if(shown.current.team!==forTeam)return;const oldest=first.posts.at(-1);
    const older=first.next&&oldest?(shown.current.posts??[]).filter(p=>p.team===forTeam&&(p.createdAt<oldest.createdAt||p.createdAt===oldest.createdAt&&p.id<oldest.id)):[];
    setPosts([...first.posts,...older]);if(!older.length)setNext(first.next)}catch(e){toast.error((e as Error).message)}}
  async function loadMore(){if(!next)return;setLoadingMore(true);try{const page=await fetchPage(next);setPosts(current=>[...(current??[]),...page.posts.filter(p=>!current?.some(c=>c.id===p.id))]);setNext(page.next)}catch(e){toast.error((e as Error).message)}finally{setLoadingMore(false)}}
  useEffect(()=>{void refresh();const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh()},BOARD_REFRESH_MS);return ()=>clearInterval(timer)},[team]); // eslint-disable-line react-hooks/exhaustive-deps
  async function act(fields:Record<string,string|File[]>,done?:string){try{await boardRequest(fields);if(done)toast.success(done);await refresh();return true}catch(e){toast.error((e as Error).message);return false}}
  function remove(kind:'post'|'comment',id:string,author:string){const others=author!==data.me;
    confirm({title:kind==='post'?'Delete this post?':'Delete this comment?',description:(kind==='post'?'Its photos, comments and reactions are removed for everyone.':'Its photo and reactions are removed for everyone.')+' This cannot be undone.'+(others?' The removal is recorded in the admin edit log, without the text.':''),
      action:()=>void act(kind==='post'?{action:'deletePost',postId:id}:{action:'deleteComment',commentId:id},kind==='post'?'Post deleted.':'Comment deleted.')})}
  const author=(id:string)=>data.players.find(p=>p.id===id);
  const react=(targetId:string,emoji:BoardReaction)=>void act({action:'react',targetId,emoji});
  return <div><div className="board-intro"><p className="help">Private: plans, photos and banter for your team only.</p><button type="button" className="secondary-btn" onClick={()=>void refresh()}><RefreshCw/>Refresh</button></div>
    <BoardComposer key={team} onPost={(body,photos)=>act({action:'createPost',team,body,images:photos},'Posted to the board.')}/>
    {posts===null?<div className="banner" role="status"><span className="flex gap-2 items-center"><Loader2 className="animate-spin" size={16}/>Loading the board…</span></div>
      :!posts.length?<div className="panel"><NoData title="Nothing posted yet">Start the conversation: share a plan, a photo or a shout-out.</NoData></div>
      :<div className="board-feed">{posts.map(post=>{const writer=author(post.author);return <article className="panel board-post" key={post.id}>
        <header className="board-head"><Avatar p={writer}/><div><strong><PlayerLink id={post.author} players={data.players} fallback="Former player"/></strong><small>{postedAgo(post.createdAt)}</small></div>{(post.author===data.me||data.isAdmin)&&<button type="button" className="text-btn remove-btn" aria-label="Delete post" onClick={()=>remove('post',post.id,post.author)}><Trash2 size={16}/></button>}</header>
        <LinkedText text={post.body}/>
        {post.images.length>0&&<div className="board-photos" data-count={post.images.length}>{post.images.map(key=><button type="button" key={key} onClick={()=>setViewing(key)} aria-label="Open photo full size"><img src={boardImage(key)} loading="lazy" alt="Shared on the team board"/></button>)}</div>}
        <ReactionBar reactions={post.reactions} me={data.me} players={data.players} onReact={emoji=>react(post.id,emoji)}/>
        <div className="board-comments">{post.comments.map(c=>{const commenter=author(c.author);return <div className="board-comment" key={c.id}><Avatar p={commenter}/><div className="board-comment-body">
          <div className="board-comment-head"><strong><PlayerLink id={c.author} players={data.players} fallback="Former player"/></strong><small>{postedAgo(c.createdAt)}</small>{(c.author===data.me||data.isAdmin)&&<button type="button" className="text-btn remove-btn" aria-label="Delete comment" onClick={()=>remove('comment',c.id,c.author)}><Trash2 size={14}/></button>}</div>
          <LinkedText text={c.body}/>
          {c.image&&<button type="button" className="board-comment-photo" onClick={()=>setViewing(c.image!)} aria-label="Open photo full size"><img src={boardImage(c.image)} loading="lazy" alt="Shared in a comment"/></button>}
          <ReactionBar reactions={c.reactions} me={data.me} players={data.players} onReact={emoji=>react(c.id,emoji)}/>
        </div></div>})}
          {post.comments.length<BOARD_LIMITS.comments?<BoardComposer comment onPost={(body,photos)=>act({action:'comment',postId:post.id,body,images:photos})}/>:<p className="help">This post has reached {BOARD_LIMITS.comments} comments.</p>}</div>
      </article>})}
      {next&&<button type="button" className="secondary-btn mx-auto flex" disabled={loadingMore} onClick={loadMore}>{loadingMore?'Loading…':'Load older posts'}</button>}</div>}
    <Dialog open={!!viewing} onOpenChange={v=>{if(!v)setViewing('')}}><DialogContent className="dialog-panel wide"><DialogHeader><DialogTitle>Photo</DialogTitle><DialogDescription>Shared on the {teamInfo[team].name} board.</DialogDescription></DialogHeader>{viewing&&<img className="board-full-photo" src={boardImage(viewing)} alt="Shared on the team board, full size"/>}</DialogContent></Dialog>
  </div>
}
function ReactionBar({reactions,me,players,onReact}:{reactions:BoardReactions;me:string|null;players:Player[];onReact:(emoji:BoardReaction)=>void}){
  return <div className="reaction-bar">{BOARD_REACTIONS.map(emoji=>{const who=reactions[emoji]??[],mine=!!me&&who.includes(me),names=who.map(id=>players.find(p=>p.id===id)?.name??'Former player').join(', ');
    return <button type="button" key={emoji} className="reaction" aria-pressed={mine} title={names||undefined} aria-label={emoji+(who.length?' '+who.length+': '+names:'')} onClick={()=>onReact(emoji)}><span aria-hidden="true">{emoji}</span>{who.length>0&&<small>{who.length}</small>}</button>})}</div>
}
// Writes a post (up to four photos) or a comment (one photo). Photos are compressed on the device before upload.
function BoardComposer({comment=false,home=false,onPost}:{comment?:boolean;home?:boolean;onPost:(body:string,photos:File[])=>Promise<boolean>}){
  const max=comment?BOARD_LIMITS.commentImages:BOARD_LIMITS.postImages,limit=comment?BOARD_LIMITS.comment:BOARD_LIMITS.post;
  const [body,setBody]=useState(''),[previews,setPreviews]=useState<Preview[]>([]),[busy,setBusy]=useState(false);
  const live=useRef(previews);useEffect(()=>{live.current=previews});
  useEffect(()=>()=>{for(const p of live.current)URL.revokeObjectURL(p.url)},[]);
  async function addPhotos(files:File[]){const room=max-previews.length;if(files.length>room)toast.error(comment?'A comment can hold one photo.':`A post can hold up to ${max} photos.`);
    setBusy(true);try{const added:Preview[]=[];for(const file of files.slice(0,room)){const small=await compressPhoto(file);added.push({file:small,url:URL.createObjectURL(small)})}setPreviews(current=>[...current,...added])}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
  function dropPhoto(index:number){URL.revokeObjectURL(previews[index].url);setPreviews(previews.filter((_,i)=>i!==index))}
  async function submit(){setBusy(true);if(await onPost(body,previews.map(p=>p.file))){for(const p of previews)URL.revokeObjectURL(p.url);setPreviews([]);setBody('')}setBusy(false)}
  return <form className={comment?'board-composer is-comment':home?'board-composer is-home':'panel board-composer'} onSubmit={e=>{e.preventDefault();void submit()}}>
    <textarea aria-label={comment?'Write a comment':'Write a post for your team'} value={body} maxLength={limit} rows={comment?1:3} placeholder={comment?'Write a comment…':'Share something with your team…'} onChange={e=>setBody(e.target.value)}/>
    {previews.length>0&&<div className="board-previews">{previews.map((p,i)=><span className="board-preview" key={p.url}><img src={p.url} alt={'Photo '+(i+1)+' to upload'}/><button type="button" aria-label={'Remove photo '+(i+1)} onClick={()=>dropPhoto(i)}><X size={14}/></button></span>)}</div>}
    <div className="board-composer-actions"><label className={'text-btn cursor-pointer'+(previews.length>=max||busy?' is-disabled':'')}><ImagePlus size={16}/>{comment?'Add photo':'Add photos'}<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple={!comment} disabled={previews.length>=max||busy} onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';if(files.length)void addPhotos(files)}}/></label>
      <button className="primary-btn" disabled={busy||!body.trim()}>{busy?'Sending…':comment?'Comment':'Post'}<Send/></button></div>
  </form>
}
const CHAT_TYPING_REFRESH_S=3,CHAT_TYPING_WINDOW_MS=10_000;
const chatCursor=(m:ChatMessage)=>m.createdAt+':'+m.id;
const chatImage=(key:string)=>'/api/chat/image?key='+encodeURIComponent(key);
// A message with a photo goes as form data; everything else as JSON.
async function chatRequest(body:Record<string,unknown>,photo?:File){const form=new FormData();if(photo){for(const [k,v] of Object.entries(body))form.append(k,String(v));form.append('image',photo)}
  const r=await fetch('/api/chat',photo?{method:'POST',body:form}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'The team chat could not be updated. Please try again.');return j}
// A chat kept current by polling at the pace the server sets (refreshIn): at least every 3 seconds while
// this person is typing, and not at all while the page is hidden. Used by the chat panels and Home's chat cards.
function useChat(room:ChatRoom){
  const [messages,setMessages]=useState<ChatMessage[]|null>(null),[next,setNext]=useState<string|null>(null),[failed,setFailed]=useState(''),[loadingOlder,setLoadingOlder]=useState(false);
  // The chat on screen, so a response that arrives after a chat switch or unmount is dropped.
  const active=useRef<ChatRoom|null>(room),version=useRef<number|null>(null),typingUntil=useRef(0),timer=useRef<ReturnType<typeof setTimeout>>(undefined);
  // The oldest message loaded once older pages are open, so a changed chat returns all of them and drops any deleted or expired.
  const since=useRef<string|null>(null);
  const schedule=useCallback((seconds:number,poll:()=>void)=>{clearTimeout(timer.current);if(document.visibilityState==='visible')timer.current=setTimeout(poll,seconds*1000)},[]);
  const poll=useCallback(async function poll(){
    const forRoom=room,asked=since.current;let wait=30;
    try{
      const r=await fetch('/api/chat?team='+forRoom+(version.current===null?'':'&version='+version.current)+(asked===null?'':'&since='+encodeURIComponent(asked)),{cache:'no-store'});
      const j=await r.json() as ChatPage&{error?:string};
      if(!r.ok)throw new Error(j.error||'The chat could not load.');
      if(active.current!==forRoom)return;
      wait=j.refreshIn;setFailed('');
      // An answer for a window that older messages have since extended is dropped; the next poll asks again.
      if(!j.unchanged&&(version.current===null||j.version>version.current)&&since.current===asked){
        version.current=j.version;
        const oldest=j.messages.at(-1);if(asked!==null)since.current=oldest?chatCursor(oldest):null;
        setMessages(j.messages);setNext(j.next);
      }
    }catch(e){if(active.current===forRoom)setFailed((e as Error).message)}
    if(active.current===forRoom)schedule(Date.now()<typingUntil.current?Math.min(wait,CHAT_TYPING_REFRESH_S):wait,()=>void poll());
  },[room,schedule]);
  useEffect(()=>{
    active.current=room;version.current=null;since.current=null;setMessages(null);setNext(null);setFailed('');void poll();
    const wake=()=>{if(document.visibilityState==='visible')void poll();else clearTimeout(timer.current)};
    document.addEventListener('visibilitychange',wake);
    return ()=>{active.current=null;clearTimeout(timer.current);document.removeEventListener('visibilitychange',wake)};
  },[room,poll]);
  const typing=useCallback(()=>{const idle=Date.now()>=typingUntil.current;typingUntil.current=Date.now()+CHAT_TYPING_WINDOW_MS;if(idle)schedule(CHAT_TYPING_REFRESH_S,()=>void poll())},[poll,schedule]);
  async function act(body:Record<string,unknown>,done?:string,photo?:File){try{await chatRequest(body,photo);if(done)toast.success(done);await poll();return true}catch(e){toast.error((e as Error).message);return false}}
  async function loadOlder(){if(!next)return;setLoadingOlder(true);try{const r=await fetch('/api/chat?team='+room+'&before='+encodeURIComponent(next),{cache:'no-store'});const j=await r.json() as ChatPage&{error?:string};if(!r.ok||j.unchanged)throw new Error(j.error||'Older messages could not load.');
    const oldest=j.messages.at(-1);if(oldest)since.current=chatCursor(oldest);
    setMessages(current=>[...(current??[]),...j.messages.filter(m=>!current?.some(c=>c.id===m.id))]);setNext(j.next)}catch(e){toast.error((e as Error).message)}finally{setLoadingOlder(false)}}
  return {messages,next,failed,loadingOlder,loadOlder,typing,
    send:(body:string,photo?:File)=>act({action:'send',team:room,body},undefined,photo),
    remove:(messageId:string)=>act({action:'delete',messageId},'Message deleted.')};
}
// What each chat is called and who it is for: a team's own players, or the admins and the owner.
function useChatCopy(room:ChatRoom){const teamInfo=useContext(TeamsCtx);return room===ADMIN_CHAT?{name:'Admin chat',audience:'admins and the owner',to:'the admins'}:{name:teamInfo[room].name+' chat',audience:'your team',to:'your team'}}
// A private, text-only chat: a team's, on its team page for its own players, where its admins can remove messages;
// or the admin chat, in Club admin, where everyone removes only their own.
function ChatPanel({data,room,confirm}:{data:PublicClub;room:ChatRoom;confirm:Confirm}){
  const copy=useChatCopy(room),chat=useChat(room),log=useRef<HTMLDivElement>(null),atBottom=useRef(true),[viewing,setViewing]=useState('');
  const ordered=chat.messages&&[...chat.messages].reverse();
  // Follows new messages while the reader is at the bottom, and leaves the view alone while they read back.
  useEffect(()=>{const el=log.current;if(el&&atBottom.current)el.scrollTop=el.scrollHeight},[chat.messages]);
  async function loadOlder(){const el=log.current,fromBottom=el?el.scrollHeight-el.scrollTop:0;await chat.loadOlder();requestAnimationFrame(()=>{if(el)el.scrollTop=el.scrollHeight-fromBottom})}
  function remove(m:ChatMessage){confirm({title:'Delete this message?',description:'It is removed for everyone. This cannot be undone.'+(m.author!==data.me?' The removal is recorded in the admin edit log, without the text.':''),action:()=>void chat.remove(m.id)})}
  return <div className="chat-panel panel">
    <p className="help">Private: messages for {copy.audience} only, kept for 90 days.</p>
    <div className="chat-log" ref={log} role="log" aria-label={copy.name} onScroll={e=>{const el=e.currentTarget;atBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<40}}>
      {chat.next&&<button type="button" className="secondary-btn mx-auto flex" disabled={chat.loadingOlder} onClick={()=>void loadOlder()}>{chat.loadingOlder?'Loading…':'Load older messages'}</button>}
      {ordered===null?(!chat.failed&&<p className="help flex gap-2 items-center"><Loader2 className="animate-spin" size={16}/>Loading the chat…</p>)
        :!ordered.length?<NoData title="No messages yet">Say hello to {copy.to}.</NoData>
        :ordered.map(m=><ChatBubble key={m.id} message={m} data={data} onOpenPhoto={setViewing} onDelete={m.author===data.me||data.isAdmin&&room!==ADMIN_CHAT?()=>remove(m):undefined}/>)}
    </div>
    {chat.failed&&<p className="form-blocker" role="alert">{chat.failed}</p>}
    <ChatComposer key={room} to={copy.to} onSend={chat.send} onTyping={chat.typing}/>
    <Dialog open={!!viewing} onOpenChange={v=>{if(!v)setViewing('')}}><DialogContent className="dialog-panel wide"><DialogHeader><DialogTitle>Photo</DialogTitle><DialogDescription>Shared in the {copy.name}.</DialogDescription></DialogHeader>{viewing&&<img className="board-full-photo" src={chatImage(viewing)} alt={'Shared in the '+copy.name+', full size'}/>}</DialogContent></Dialog>
  </div>
}
// Home's chat cards pass no onOpenPhoto: they say a photo was sent rather than loading it, since each view is an R2 read.
function ChatBubble({message:m,data,onDelete,onOpenPhoto}:{message:ChatMessage;data:PublicClub;onDelete?:()=>void;onOpenPhoto?:(key:string)=>void}){
  const mine=m.author===data.me;
  return <div className={'chat-message'+(mine?' is-mine':'')}>{!mine&&<Avatar p={data.players.find(p=>p.id===m.author)}/>}<div className="chat-bubble">
    <div className="chat-meta">{!mine&&<strong><PlayerLink id={m.author} players={data.players} fallback="Former player"/></strong>}<small>{postedAgo(m.createdAt)}</small>{onDelete&&<button type="button" className="text-btn remove-btn" aria-label="Delete message" onClick={onDelete}><Trash2 size={14}/></button>}</div>
    {m.image&&(onOpenPhoto?<button type="button" className="board-comment-photo" onClick={()=>onOpenPhoto(m.image!)} aria-label="Open photo full size"><img src={chatImage(m.image)} loading="lazy" alt="Shared in the chat"/></button>:<p className="chat-photo-note"><ImagePlus size={14} aria-hidden="true"/>Photo</p>)}
    {m.body&&<LinkedText text={m.body}/>}</div></div>
}
// Message or post text with its web links clickable, followed by a thumbnail for each YouTube video it links.
function LinkedText({text}:{text:string}){
  return <><p className="board-text"><LinkedParts text={text}/></p>
    {youtubeIds(text).map(id=><a key={id} className="video-thumb" href={'https://www.youtube.com/watch?v='+id} target="_blank" rel="noopener noreferrer" aria-label="Watch the linked video on YouTube"><img src={'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'} alt="" loading="lazy" referrerPolicy="no-referrer"/><span className="video-play"><Play size={20}/></span></a>)}</>
}
function LinkedParts({text}:{text:string}){return <>{splitLinks(text).map((part,i)=>part.url?<a key={i} className="text-link" href={part.url} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a>:part.text)}</>}
// Writes a chat message: Enter sends, Shift+Enter starts a new line. Pasting an image attaches it as the
// message's one photo, compressed on the device; pasting another replaces it.
function ChatComposer({to,onSend,onTyping}:{to:string;onSend:(body:string,photo?:File)=>Promise<boolean>;onTyping:()=>void}){
  const [body,setBody]=useState(''),[photo,setPhoto]=useState<Preview|null>(null),[busy,setBusy]=useState(false);
  const live=useRef(photo);useEffect(()=>{live.current=photo});
  useEffect(()=>()=>{if(live.current)URL.revokeObjectURL(live.current.url)},[]);
  function replacePhoto(next:Preview|null){if(photo)URL.revokeObjectURL(photo.url);setPhoto(next)}
  async function paste(e:ReactClipboardEvent<HTMLTextAreaElement>){const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));if(!file)return;
    if(!e.clipboardData.getData('text/plain'))e.preventDefault();
    setBusy(true);try{const small=await compressPhoto(file);replacePhoto({file:small,url:URL.createObjectURL(small)})}catch(err){toast.error((err as Error).message)}finally{setBusy(false)}}
  async function submit(){if(busy||!body.trim()&&!photo)return;setBusy(true);if(await onSend(body,photo?.file)){setBody('');replacePhoto(null)}setBusy(false)}
  return <form className="chat-composer-wrap" onSubmit={e=>{e.preventDefault();void submit()}}>
    {photo&&<div className="board-previews"><span className="board-preview"><img src={photo.url} alt="Photo to send"/><button type="button" aria-label="Remove photo" onClick={()=>replacePhoto(null)}><X size={14}/></button></span></div>}
    <div className="chat-composer"><textarea aria-label={'Write a message to '+to} value={body} maxLength={CHAT_LIMITS.message} rows={1} placeholder={'Message '+to+'…'} onPaste={e=>void paste(e)} onChange={e=>{setBody(e.target.value);onTyping()}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void submit()}}}/>
    <button className="primary-btn" disabled={busy||!body.trim()&&!photo} aria-label="Send message"><Send/></button></div>
  </form>
}
// Phone notifications for this player's chats. One device per player: turning them on here moves them from any
// other device. iPhones offer push only to the app added to the Home Screen.
type NotificationStatus={supported:boolean;publicKey:string|null;enabled:boolean;thisDevice:boolean;blocked:boolean};
const pushKey=(key:string)=>Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
async function pushRequest(body:Record<string,unknown>){const r=await fetch('/api/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error||'Notifications could not be updated. Please try again.')}
function PhoneNotifications({admin}:{admin:boolean}){
  const [status,setStatus]=useState<NotificationStatus|null>(null),[failed,setFailed]=useState(''),[checks,setChecks]=useState(0),[busy,setBusy]=useState(false);
  useEffect(()=>{let live=true;(async()=>{try{
    const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
    const subscription=supported?await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription():null;
    const r=await fetch('/api/push'+(subscription?'?endpoint='+encodeURIComponent(subscription.endpoint):''),{cache:'no-store'});const j=await r.json() as {enabled:boolean;thisDevice:boolean;publicKey:string|null;error?:string};
    if(!r.ok)throw new Error(j.error||'Notifications could not load.');
    if(live){setStatus({supported,publicKey:j.publicKey,enabled:j.enabled,thisDevice:j.thisDevice,blocked:supported&&Notification.permission==='denied'});setFailed('')}
  }catch(e){if(live)setFailed((e as Error).message)}})();return ()=>{live=false}},[checks]);
  async function turnOn(publicKey:string){setBusy(true);try{
    if(await Notification.requestPermission()!=='granted')throw new Error('Notifications are blocked for this site. Allow them in your browser settings, then try again.');
    await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});const registration=await navigator.serviceWorker.ready;
    const subscription=await registration.pushManager.getSubscription()??await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey(publicKey)});
    await pushRequest({action:'subscribe',subscription:subscription.toJSON()});toast.success('Notifications are on for this device.')
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false);setChecks(n=>n+1)}}
  async function turnOff(){setBusy(true);try{
    await pushRequest({action:'unsubscribe'});await (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription())?.unsubscribe();toast.success('Notifications are off.')
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false);setChecks(n=>n+1)}}
  const ios=typeof navigator!=='undefined'&&/iPhone|iPad|iPod/.test(navigator.userAgent);
  const what=admin?'your team chat or the admin chat':'your team chat';
  return <section className="panel mt-6"><div className="panel-head"><h2>Phone notifications</h2><Bell size={20}/></div>
    <p className="subtle mb-4">Get a notification when {what} wakes up after five quiet minutes. It never shows who wrote or what. One device at a time.</p>
    {failed?<p className="help">{failed}</p>:!status?<p className="help">Checking notifications…</p>
      :!status.supported?<p className="help">{ios?'On iPhone, add HRSC–Prithvi to your Home Screen first (Share, then Add to Home Screen), then open it from there to turn on notifications.':'This browser can’t show notifications.'}</p>
      :!status.publicKey?<p className="help">Notifications aren’t set up yet.</p>
      :status.blocked?<p className="help">Notifications are blocked for this site. Allow them in your browser settings to turn them on.</p>
      :status.enabled&&status.thisDevice?<div className="action-row"><span className="help">On for this device.</span><button className="secondary-btn" disabled={busy} onClick={()=>void turnOff()}><BellOff/>Turn off</button></div>
      :<div className="action-row">{status.enabled&&<span className="help">On for another device. Turning them on here moves them to this device.</span>}<button className="primary-btn" disabled={busy} onClick={()=>void turnOn(status.publicKey!)}><Bell/>{status.enabled?'Turn on here':'Turn on notifications'}</button></div>}
  </section>
}
// Formation builder: a team's saved line-ups of up to eleven players on a vertical pitch. Only its own players edit
// them and the last save wins. Changes stay on this device until Save.
type FormationDraft={name:string;slots:FormationSlot[]};
const draftOf=({name,slots}:Formation):FormationDraft=>({name,slots});
const sameDraft=(a:FormationDraft,b:FormationDraft)=>JSON.stringify(a)===JSON.stringify(b);
// Movement arrows: the menu's and the legend's words for each kind of run.
const RUN_NAMES:Record<RunKind,{add:string;legend:string;aria:string}>={attack:{add:'Add attacking run',legend:'Attack',aria:'attacking run'},defend:{add:'Add defensive run',legend:'Defence',aria:'defensive run'}};
// A press on a marker until it is let go: undecided, a drag, or a long-press that opened the marker's menu.
type MarkerPress={id:string;pointerId:number;type:string;x:number;y:number;dx:number;dy:number;at:number;state:'pending'|'drag'|'menu';timer?:ReturnType<typeof setTimeout>};
type RunAim={id:string;kind:RunKind;at:PitchPoint};
async function formationRequest(body:Record<string,unknown>){const r=await fetch('/api/formation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json() as {id?:string;error?:string};if(!r.ok)throw new Error(j.error||'The formation could not be saved. Please try again.');return j}
function TeamFormation({data,team,confirm}:{data:PublicClub;team:Team;confirm:Confirm}){
  const teamInfo=useContext(TeamsCtx),markUnsaved=useContext(UnsavedCtx),info=teamInfo[team];
  const [formations,setFormations]=useState<Formation[]|null>(null),[failed,setFailed]=useState(''),[selectedId,setSelectedId]=useState(''),[draft,setDraft]=useState<FormationDraft|null>(null);
  const [picked,setPicked]=useState(''),[dragging,setDragging]=useState(''),[naming,setNaming]=useState<'new'|'rename'|null>(null),[nameValue,setNameValue]=useState(''),[guest,setGuest]=useState(''),[busy,setBusy]=useState(false);
  const [menu,setMenu]=useState<{id:string;open:boolean}|null>(null),[aim,setAim]=useState<RunAim|null>(null),[holding,setHolding]=useState(''),[headDrag,setHeadDrag]=useState('');
  // Which kinds of arrow are drawn. A view filter only: it is not saved.
  const [shown,setShown]=useState<Record<RunKind,boolean>>({attack:true,defend:true});
  const pitch=useRef<HTMLDivElement>(null),field=useRef<HTMLDivElement>(null),press=useRef<MarkerPress|null>(null),markers=useRef(new Map<string,HTMLButtonElement>());
  const saved=formations?.find(f=>f.id===selectedId),dirty=!!saved&&!!draft&&!sameDraft(draft,draftOf(saved));
  const squad=data.players.filter(p=>p.team===team&&p.active!==false),selected=draft?.slots.find(s=>s.id===picked);
  const aimed=aim?draft?.slots.find(s=>s.id===aim.id):undefined,menuSlot=menu?draft?.slots.find(s=>s.id===menu.id):undefined;
  // While there are unsaved changes, leaving within the app asks first and closing the tab asks through the browser.
  // The next tap on the pitch, or Enter after the arrow keys, sets where the aimed run ends. A new run of a hidden kind shows that kind again.
  const aiming=!!aim;
  const placeRun=useCallback((at:PitchPoint)=>{if(!aim)return;const {id,kind}=aim;setDraft(d=>d&&{...d,slots:setRun(d.slots,id,kind,at)});setShown(v=>({...v,[kind]:true}));setAim(null)},[aim]);
  // While aiming, Escape cancels wherever the focus is. The arrow keys and Enter aim from a marker or from nowhere (the focus
  // can still be on its way back from the menu), but not from another control such as Cancel.
  useEffect(()=>{if(!aim)return;const keys=(e:KeyboardEvent)=>{if(e.defaultPrevented)return;if(e.key==='Escape'){setAim(null);return}
    if(e.target!==document.body&&!(e.target as Element).closest?.('.formation-marker'))return;
    const to=nudge(aim.at,e.key);if(to){e.preventDefault();setAim({...aim,at:to})}else if(e.key==='Enter'){e.preventDefault();placeRun(aim.at)}};
    window.addEventListener('keydown',keys);return ()=>window.removeEventListener('keydown',keys)},[aim,placeRun]);
  useEffect(()=>()=>clearTimeout(press.current?.timer),[]);
  useEffect(()=>{markUnsaved(dirty);if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',warn);return ()=>{window.removeEventListener('beforeunload',warn);markUnsaved(false)}},[dirty,markUnsaved]);
  async function fetchFormations(){const r=await fetch('/api/formation?team='+team,{cache:'no-store'});const j=await r.json() as {formations?:Formation[];error?:string};if(!r.ok||!j.formations)throw new Error(j.error||'The formations could not load.');return j.formations}
  // Shows the saved formations, opening `select` if it is still there, else the newest. Any unsaved changes are dropped.
  function show(list:Formation[],select:string){const chosen=list.find(f=>f.id===select)??list[0];setFormations(list);setSelectedId(chosen?.id??'');setDraft(chosen?draftOf(chosen):null);setPicked('');setAim(null);setMenu(null);setFailed('')}
  const load=(select:string)=>fetchFormations().then(list=>show(list,select));
  const firstLoad=()=>fetchFormations().then(list=>show(list,''),(e:Error)=>setFailed(e.message));
  useEffect(()=>{void firstLoad()},[]); // eslint-disable-line react-hooks/exhaustive-deps -- the team page remounts for each team
  const player=(s:FormationSlot)=>s.playerId&&!s.former?data.players.find(p=>p.id===s.playerId):undefined;
  const nameOf=(s:FormationSlot)=>s.label??player(s)?.name??'Former player';
  const setSlots=(change:(slots:FormationSlot[])=>FormationSlot[])=>setDraft(d=>d&&{...d,slots:change(d.slots)});
  const move=(id:string,to:{x:number;y:number})=>setSlots(slots=>slots.map(s=>s.id===id?{...s,...to}:s));
  const add=(who:{playerId:string}|{label:string})=>setSlots(slots=>addSlot(slots,who,crypto.randomUUID()));
  function removePlayer(id:string){setSlots(slots=>removeSlot(slots,id));setPicked('');setAim(a=>a?.id===id?null:a)}
  const spotAt=(e:{clientX:number;clientY:number})=>field.current?pointerSpot(e.clientX,e.clientY,field.current.getBoundingClientRect()):null;
  // A press on a marker is a drag once it moves; a touch or pen held still for LONG_PRESS.ms opens the marker's menu instead.
  function startPress(s:FormationSlot,e:ReactPointerEvent<HTMLButtonElement>){if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);setPicked(s.id);
    const p:MarkerPress={id:s.id,pointerId:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY,dx:0,dy:0,at:e.timeStamp,state:'pending'};
    if(e.pointerType!=='mouse'){setHolding(s.id);p.timer=setTimeout(()=>{if(press.current===p&&p.state==='pending'&&pressIntent(p.type,LONG_PRESS.ms,p.dx,p.dy)==='menu')openMenu(s.id)},LONG_PRESS.ms)}
    clearTimeout(press.current?.timer);press.current=p}
  function movePress(s:FormationSlot,e:ReactPointerEvent){const p=press.current;if(!p||p.id!==s.id||p.pointerId!==e.pointerId)return;p.dx=e.clientX-p.x;p.dy=e.clientY-p.y;
    if(p.state==='pending'&&pressIntent(p.type,e.timeStamp-p.at,p.dx,p.dy)==='drag'){clearTimeout(p.timer);p.state='drag';setHolding('');setDragging(s.id)}
    const to=p.state==='drag'&&spotAt(e);if(to)move(s.id,to)}
  function endPress(){clearTimeout(press.current?.timer);press.current=null;setHolding('');setDragging('')}
  function openMenu(id:string){if(press.current)press.current.state='menu';setHolding('');setPicked(id);setAim(null);setMenu({id,open:true})}
  function markerKey(s:FormationSlot,e:ReactKeyboardEvent){
    if(aim)return;
    if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();openMenu(s.id);return}
    const to=nudge(s,e.key);if(to){e.preventDefault();move(s.id,to)}}
  // Switching to another formation drops unsaved changes, so it asks first.
  function leaveDraft(then:()=>void){if(dirty)confirm({title:'Leave without saving?',description:'Your changes to '+draft?.name+' have not been saved and will be lost.',action:then});else then()}
  function choose(id:string){leaveDraft(()=>{const f=formations?.find(x=>x.id===id);if(f){setSelectedId(f.id);setDraft(draftOf(f));setPicked('');setAim(null);setMenu(null)}})}
  async function act(run:()=>Promise<void>){setBusy(true);try{await run()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
  const save=()=>act(async()=>{if(!saved||!draft)return;await formationRequest({action:'save',id:saved.id,name:draft.name,slots:draft.slots.map(({id,playerId,label,x,y,attack,defend})=>({id,playerId,label,x,y,attack:attack??null,defend:defend??null}))});toast.success('Formation saved.');await load(saved.id)});
  function submitName(){const name=nameValue.trim();if(!name)return;if(naming==='rename'){setDraft(d=>d&&{...d,name});setNaming(null);return}
    void act(async()=>{const {id}=await formationRequest({action:'create',team,name});setNaming(null);toast.success('Formation created.');await load(id??'')})}
  function remove(){if(saved)confirm({title:'Delete '+saved.name+'?',description:'It is removed for the whole team. This cannot be undone.',action:()=>void act(async()=>{await formationRequest({action:'delete',id:saved.id});toast.success('Formation deleted.');await load('')})})}
  // Shares the PNG where the device can, otherwise downloads it.
  const shareImage=()=>act(async()=>{if(!draft||!pitch.current)return;
    const blob=await formationImage(pitch.current,info.name,draft.name,draft.slots.map(s=>{const name=nameOf(s),photo=player(s)?.photo;return {name,initials:initials(name),photo:photo?'/api/photo?key='+encodeURIComponent(photo):null,x:s.x,y:s.y,attack:shown.attack?s.attack??null:null,defend:shown.defend?s.defend??null:null}}));
    const file=new File([blob],shareFileName(team,draft.name),{type:'image/png'});
    if(navigator.canShare?.({files:[file]}))try{await navigator.share({files:[file],title:draft.name});return}catch(e){if((e as Error).name==='AbortError')return}
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=file.name;link.click();URL.revokeObjectURL(url)});
  if(!formations)return failed?<div className="banner error" role="alert"><span>{failed}</span><button type="button" className="secondary-btn" onClick={()=>void firstLoad()}>Retry</button></div>
    :<div className="banner" role="status"><span className="flex gap-2 items-center"><Loader2 className="animate-spin" size={16}/>Loading formations…</span></div>;
  const full=formations.length>=FORMATION_LIMITS.formations,room=!!draft&&canAdd(draft.slots);
  return <div className="formation">
    <div className="formation-toolbar">
      {formations.length>0&&<Picker label="Formation" className="formation-picker" value={selectedId} onChange={choose} options={formations.map(f=>({value:f.id,label:f.name}))}/>}
      <button type="button" className="secondary-btn" disabled={busy||full} title={full?`A team can keep up to ${FORMATION_LIMITS.formations} formations.`:undefined} onClick={()=>leaveDraft(()=>{setNameValue('');setNaming('new')})}><Plus/>New</button>
      {draft&&<><button type="button" className="secondary-btn" disabled={busy} onClick={()=>{setNameValue(draft.name);setNaming('rename')}}><Pencil/>Rename</button><button type="button" className="secondary-btn remove-btn" disabled={busy} onClick={remove}><Trash2/>Delete</button></>}
    </div>
    {!draft?<div className="panel"><NoData title="No formations yet">Start one with New, then add up to {FORMATION_LIMITS.slots} players and drag them into place.</NoData></div>
    :<div className="formation-layout">
      <div className="formation-stage">
        {aim&&aimed&&<div className="banner formation-aim" role="status"><span>Tap where <strong>{nameOf(aimed)}</strong> should go</span><button type="button" className="secondary-btn" onClick={()=>setAim(null)}><X/>Cancel</button></div>}
        <div className="formation-pitch" ref={pitch} style={teamVars(info)} data-aiming={aiming||undefined} onContextMenu={e=>e.preventDefault()}
          onPointerDownCapture={e=>{if(!aim||e.button!==0)return;e.preventDefault();e.stopPropagation();const at=spotAt(e);if(at)placeRun(at)}}
          onPointerMove={e=>{const at=aim&&e.pointerType==='mouse'&&spotAt(e);if(at)setAim({...aim,at})}}><PitchLines/>
          <div className="formation-field" ref={field}>
            <svg className="formation-runs run-art" viewBox={`0 0 ${PITCH.width} ${PITCH.length}`} aria-hidden="true">{draft.slots.flatMap(s=>RUN_KINDS.map(kind=>{const preview=aim?.id===s.id&&aim.kind===kind,head=preview?aim.at:s[kind];return head&&(preview||shown[kind])?<RunArrow key={s.id+kind} kind={kind} from={s} to={head} preview={preview}/>:null}))}</svg>
            {draft.slots.flatMap(s=>RUN_KINDS.flatMap(kind=>{const head=s[kind],key=s.id+kind;if(!head||!shown[kind]||(aim?.id===s.id&&aim.kind===kind))return [];
              return [<button type="button" key={key} className="formation-run-head" aria-label={`${nameOf(s)}: ${RUN_NAMES[kind].aria}`} aria-describedby="formation-help" data-dragging={headDrag===key||undefined} style={{left:head.x*100+'%',top:head.y*100+'%'}}
                onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setHeadDrag(key)}}
                onPointerMove={e=>{const at=headDrag===key&&spotAt(e);if(at)setSlots(slots=>setRun(slots,s.id,kind,at))}}
                onPointerUp={()=>setHeadDrag('')} onPointerCancel={()=>setHeadDrag('')}
                onKeyDown={e=>{const to=nudge(head,e.key);if(to){e.preventDefault();setSlots(slots=>setRun(slots,s.id,kind,to))}}}/>]}))}
            {draft.slots.map(s=>{const name=nameOf(s),p=player(s);return <button type="button" key={s.id} ref={el=>{if(el)markers.current.set(s.id,el);else markers.current.delete(s.id)}} className="formation-marker" aria-pressed={picked===s.id} aria-label={name} aria-describedby="formation-help" data-former={s.former||undefined} data-dragging={dragging===s.id||undefined} style={{left:s.x*100+'%',top:s.y*100+'%'}}
              onPointerDown={e=>startPress(s,e)} onPointerMove={e=>movePress(s,e)} onPointerUp={endPress} onPointerCancel={endPress} onFocus={()=>setPicked(s.id)}
              onContextMenu={e=>{e.preventDefault();if(press.current&&press.current.type!=='mouse')return;openMenu(s.id)}} onKeyDown={e=>markerKey(s,e)}>
              {holding===s.id&&<svg className="formation-hold" viewBox="0 0 40 40" aria-hidden="true"><circle cx={20} cy={20} r={18} pathLength={100} style={{animationDuration:LONG_PRESS.ms+'ms'}}/></svg>}
              {p?<Avatar p={p}/>:<span className="avatar">{initials(name)}</span>}<span className="formation-name">{name}</span></button>})}
            <DropdownMenu open={!!menu?.open&&!!menuSlot} onOpenChange={open=>{if(!open)setMenu(m=>m&&{...m,open:false})}}>
              <DropdownMenuTrigger asChild><span className="formation-menu-anchor" aria-hidden="true" style={menuSlot?{left:menuSlot.x*100+'%',top:menuSlot.y*100+'%'}:undefined}/></DropdownMenuTrigger>
              <DropdownMenuContent className="formation-menu" collisionPadding={8} aria-label={menuSlot?nameOf(menuSlot):undefined} onCloseAutoFocus={e=>{e.preventDefault();if(menu)markers.current.get(menu.id)?.focus()}}>
                {menuSlot&&<>{RUN_KINDS.map(kind=><DropdownMenuItem key={kind} onSelect={()=>setAim({id:menuSlot.id,kind,at:aimStart(menuSlot,kind)})}><RunSwatch kind={kind}/>{RUN_NAMES[kind].add}</DropdownMenuItem>)}
                  {hasRuns(menuSlot)&&<DropdownMenuItem onSelect={()=>setSlots(slots=>clearRuns(slots,menuSlot.id))}><Eraser/>Remove arrows</DropdownMenuItem>}
                  <DropdownMenuSeparator/><DropdownMenuItem variant="destructive" onSelect={()=>removePlayer(menuSlot.id)}><UserMinus/>Remove player</DropdownMenuItem></>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="formation-legend" role="group" aria-label="Show arrows">{RUN_KINDS.map(kind=><button type="button" key={kind} className="formation-chip" aria-pressed={shown[kind]} onClick={()=>setShown(v=>({...v,[kind]:!v[kind]}))}><RunSwatch kind={kind}/>{RUN_NAMES[kind].legend}</button>)}</div>
      </div>
      <div className="formation-side">
        <p className="help" id="formation-help">Drag players into place, or select one and move it with the arrow keys. To add a run, right-click or hold a player (or press Shift+F10), then tap where they should go, or move the arrow with the arrow keys and press Enter.</p>
        {selected&&<div className="formation-selected"><span>Selected: <strong>{nameOf(selected)}</strong></span><button type="button" className="secondary-btn remove-btn" onClick={()=>removePlayer(selected.id)}><UserMinus/>Remove</button></div>}
        <section className="panel formation-add"><div className="panel-head"><h2>Add a player</h2><span className="help">{draft.slots.length} of {FORMATION_LIMITS.slots}</span></div>
          <div className="field">From the squad<Picker label="Choose a squad player" disabled={!room||!unplaced(squad,draft.slots).length} value="" onChange={id=>add({playerId:id})} options={unplaced(squad,draft.slots).map(p=>({value:p.id,label:p.name}))}/></div>
          <form className="formation-guest" onSubmit={e=>{e.preventDefault();add({label:guest});setGuest('')}}><label className="field">Or a placeholder name<input value={guest} maxLength={FORMATION_LIMITS.label} disabled={!room} placeholder="Guest striker" onChange={e=>setGuest(e.target.value)}/></label><button className="secondary-btn" disabled={!room||!guest.trim()}><Plus/>Add</button></form>
          {!room&&<p className="help">The pitch is full. Remove a player to add another.</p>}
        </section>
        <div className="formation-actions"><button type="button" className="primary-btn" disabled={busy||!dirty} onClick={()=>void save()}><Save/>{busy?'Working…':'Save'}</button>{dirty&&<span className="formation-unsaved" role="status">Unsaved changes</span>}<button type="button" className="secondary-btn" disabled={busy} onClick={()=>void shareImage()}><Share2/>Share image</button></div>
        {saved&&<p className="help">Last saved by <PlayerLink id={saved.updatedBy} players={data.players} fallback="a former player"/> {postedAgo(saved.updatedAt)}.</p>}
      </div>
    </div>}
    <Dialog open={!!naming} onOpenChange={v=>{if(!v&&!busy)setNaming(null)}}><DialogContent className="dialog-panel"><DialogHeader><DialogTitle>{naming==='new'?'New formation':'Rename formation'}</DialogTitle><DialogDescription>{naming==='new'?'Name it so your team recognises it, like Sunday 3-2-1.':'The new name is kept when you save.'}</DialogDescription></DialogHeader>
      <form className="form-stack" onSubmit={e=>{e.preventDefault();submitName()}}><label className="field">Name<input value={nameValue} maxLength={FORMATION_LIMITS.name} required onChange={e=>setNameValue(e.target.value)}/></label><button className="primary-btn" disabled={busy||!nameValue.trim()}>{naming==='new'?'Create':'Rename'}</button></form></DialogContent></Dialog>
  </div>
}
const PITCH_BOX=`${-PITCH.margin} ${-PITCH.margin} ${PITCH.width+2*PITCH.margin} ${PITCH.length+2*PITCH.margin}`;
function PitchLines(){return <svg className="formation-lines" viewBox={PITCH_BOX} aria-hidden="true">
  {PITCH_MARKINGS.rects.map(([x,y,width,height])=><rect key={`${x},${y}`} x={x} y={y} width={width} height={height}/>)}
  {PITCH_MARKINGS.lines.map(([x1,y1,x2,y2])=><line key={`${x1},${y1}`} x1={x1} y1={y1} x2={x2} y2={y2}/>)}
  {PITCH_MARKINGS.circles.map(([cx,cy,r])=><circle key={`${cx},${cy}`} cx={cx} cy={cy} r={r}/>)}
  {PITCH_MARKINGS.spots.map(([cx,cy])=><circle key={`${cx},${cy}`} className="spot" cx={cx} cy={cy} r={0.5}/>)}</svg>}
// A run from a player to its arrowhead, in pitch metres. Attack is a solid line and defence a dashed one, so they differ without colour.
function RunArrow({kind,from,to,preview}:{kind:RunKind;from:PitchPoint;to:PitchPoint;preview:boolean}){const arrow=runArrow(from,to);if(!arrow)return null;const [x1,y1,x2,y2]=arrow.line;
  return <g data-kind={kind} data-preview={preview||undefined}><line className="casing" x1={x1} y1={y1} x2={x2} y2={y2}/><line className="run" x1={x1} y1={y1} x2={x2} y2={y2}/><polygon points={arrow.head.join(' ')}/></g>}
function RunSwatch({kind}:{kind:RunKind}){return <svg className="formation-swatch run-art" viewBox="0 0 24 8" aria-hidden="true"><g data-kind={kind}><line className="casing" x1={1} y1={4} x2={23} y2={4}/><line className="run" x1={1} y1={4} x2={23} y2={4}/></g></svg>}
