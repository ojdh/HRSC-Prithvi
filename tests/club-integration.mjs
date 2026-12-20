// Runs against an isolated Worker/D1/R2 emulator. Never touches the hosted club.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,readdir,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const require=createRequire(import.meta.url);
const workerRequire=createRequire(require.resolve('wrangler/package.json'));
const {Miniflare}=workerRequire('miniflare');
const modulePaths=(await readdir('dist/server',{recursive:true})).filter(p=>/\.m?js$/.test(p)&&p!=='index.js');
// A stand-in Cloudflare Access team: its own signing key, served from the certs endpoint.
const teamUrl='https://hrsc-test.cloudflareaccess.com',audience='test-access-aud';
const signing={name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'};
const accessKey=await crypto.subtle.generateKey(signing,true,['sign','verify']);
const foreignKey=await crypto.subtle.generateKey(signing,true,['sign','verify']);
const jwks={keys:[{...await crypto.subtle.exportKey('jwk',accessKey.publicKey),kid:'access-key',alg:'RS256',use:'sig'}]};
const accessService=req=>new URL(req.url).href===teamUrl+'/cdn-cgi/access/certs'?Response.json(jwks):new Response('not found',{status:404});
const b64url=value=>Buffer.from(value).toString('base64url');
async function accessToken(user,claims={},key=accessKey.privateKey,kid='access-key'){const now=Math.floor(Date.now()/1000);const unsigned=b64url(JSON.stringify({alg:'RS256',kid,typ:'JWT'}))+'.'+b64url(JSON.stringify({aud:[audience],iss:teamUrl,sub:user,email:user+'@test.invalid',iat:now,nbf:now,exp:now+3600,...claims}));return unsigned+'.'+b64url(await crypto.subtle.sign(signing,key,new TextEncoder().encode(unsigned)))}
const workerOptions={modules:[{type:'ESModule',path:resolve('dist/server/index.js')},...modulePaths.map(p=>({type:'ESModule',path:resolve('dist/server',p)}))],modulesRoot:resolve('dist/server'),compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:{DB:'hrsc-integration-only'},r2Buckets:{BUCKET:'hrsc-integration-only'},outboundService:accessService,cf:false};
const accessBindings={CLUB_SETUP_KEY:'test-setup-secret',CF_ACCESS_TEAM_URL:teamUrl,CF_ACCESS_AUD:audience};
const budget=({storage,classA,classB})=>({R2_STORAGE_QUOTA_BYTES:String(storage),R2_CLASS_A_MONTHLY_LIMIT:String(classA),R2_CLASS_B_MONTHLY_LIMIT:String(classB)});
const mf=new Miniflare({...workerOptions,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7})}});
const origin='https://club.test';
let checks=0;
const ok=(value,message)=>{assert.ok(value,message);checks++};
async function headers(user){return {'Content-Type':'application/json',Origin:origin,...(user?{'Cf-Access-Jwt-Assertion':await accessToken(user)}:{})}}
async function get(user='owner'){const r=await mf.dispatchFetch(origin+'/api/club',{headers:await headers(user)});return {status:r.status,data:await r.json()}}
async function post(action,body={},user='owner',revision){const v=revision??(await get(user)).data.revision;const r=await mf.dispatchFetch(origin+'/api/club',{method:'POST',headers:await headers(user),body:JSON.stringify({action,revision:v,...body})});return {status:r.status,data:await r.json()}}
async function success(action,body={},user='owner'){const r=await post(action,body,user);assert.equal(r.status,200,JSON.stringify(r));checks++;return r.data}
try{
  const migrations=await Promise.all((await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort().map(async f=>({file:f,sql:await readFile('drizzle/'+f,'utf8')})));
  async function migrate(instance,include=()=>true){const db=await instance.getD1Database('DB');for(const {file,sql} of migrations.filter(m=>include(m.file)))for(const statement of sql.split('--> statement-breakpoint').filter(x=>x.trim()))await db.prepare(statement).run();}
  await migrate(mf);
  ok((await get(null)).data.initialized===false,'clean club');
  // Identity comes only from a valid Access token; anything else is anonymous.
  async function initializeWith(extraHeaders){return (await mf.dispatchFetch(origin+'/api/club',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...extraHeaders},body:JSON.stringify({action:'initialize',key:'test-setup-secret',name:'Intruder',team:'red'})})).status}
  ok(await initializeWith({'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@test.invalid'})===401,'forged ChatGPT identity headers ignored');
  ok(await initializeWith({'Cf-Access-Jwt-Assertion':await accessToken('owner',{},foreignKey.privateKey)})===401,'token signed by another key rejected');
  ok(await initializeWith({'Cf-Access-Jwt-Assertion':await accessToken('owner',{aud:['another-app']})})===401,'token for another Access application rejected');
  ok(await initializeWith({'Cf-Access-Jwt-Assertion':await accessToken('owner',{iss:'https://evil.cloudflareaccess.com'})})===401,'token from another Access team rejected');
  ok(await initializeWith({'Cf-Access-Jwt-Assertion':await accessToken('owner',{exp:Math.floor(Date.now()/1000)-60})})===401,'expired token rejected');
  ok(await initializeWith({'Cf-Access-Jwt-Assertion':'not.a.jwt'})===401,'malformed token rejected');
  const [unsignedHead,unsignedBody]=(await accessToken('owner')).split('.');
  ok(await initializeWith({'Cf-Access-Jwt-Assertion':unsignedHead+'.'+unsignedBody+'.'})===401,'unsigned token rejected');
  const unconfigured=new Miniflare({...workerOptions,bindings:{CLUB_SETUP_KEY:'test-setup-secret'}});
  try{await migrate(unconfigured);ok((await unconfigured.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).status===503,'missing Access configuration fails closed')}finally{await unconfigured.dispose()}
  ok((await post('initialize',{key:'bad',name:'Organiser',team:'red'})).status===403,'setup code required');
  await success('initialize',{key:'test-setup-secret',name:'Organiser',team:'red'});
  ok((await get(null)).data.players.length===0,'anonymous visitors see no roster');
  ok((await get('intruder')).data.players.length===0,'unlinked accounts see no roster');
  const fields={birthYear:2000,birthMonth:5,height:170,district:'Kathmandu',position:'Midfielder'};
  await success('addPlayer',{...fields,name:'Red teammate',team:'red'});
  await success('addPlayer',{...fields,name:'Black player',team:'black'});
  await success('addPlayer',{...fields,name:'White player',team:'white'});
  await success('addPlayer',{...fields,name:'Absent white',team:'white'});
  let state=(await get()).data;
  const [owner,red,black,white,absent]=state.players;
  const invites={};
  for(const [p,u] of [[red,'red-user'],[black,'black-user'],[white,'white-user'],[absent,'absent-user']]){
    invites[u]=(await success('invite',{playerId:p.id})).invite;
    const again=(await success('invite',{playerId:p.id})).invite;
    ok(again===invites[u],'copying invite keeps previous link valid');
    if(u==='black-user'){
      const landing=await mf.dispatchFetch(origin+'/join?invite='+encodeURIComponent(invites[u]),{redirect:'manual'});
      ok(landing.status===303&&landing.headers.get('location')==='/winterleague?view=profile','invite redirects to clean profile page');
      const setCookie=landing.headers.get('set-cookie');ok(setCookie.includes('HttpOnly')&&setCookie.includes('SameSite=Lax')&&setCookie.includes('Secure'),'invite cookie protected');
      const cookie=setCookie.split(';')[0];
      const guest=await mf.dispatchFetch(origin+'/api/club',{headers:{Cookie:cookie}});const guestData=await guest.json();
      ok(guestData.invitation.name===p.name&&guestData.players.length===0,'guest invitation survives redirect without exposing roster');
      const html=await (await mf.dispatchFetch(origin+'/winterleague?view=profile',{headers:{Cookie:cookie}})).text();
      ok(html.includes('href="/winterleague?view=profile"'),'sign-in return path rendered server-side');
      const rev=(await get(u)).data.revision;
      const claimed=await mf.dispatchFetch(origin+'/api/club',{method:'POST',headers:{...await headers(u),Cookie:cookie},body:JSON.stringify({action:'claim',revision:rev})});
      ok(claimed.status===200&&claimed.headers.get('set-cookie').includes('Max-Age=0'),'claim works after sign-in without token in URL');
      ok(!(await get()).data.players.some(p=>p.inviteToken||p.legacyInviteHash),'invite secrets never exposed');
    }else await success('claim',{token:invites[u]},u);
  }
  ok((await post('claim',{token:invites['black-user']},'intruder')).status===400,'single-use invitations');
  ok((await post('addPlayer',{...fields,name:'Intruder',team:'black'},'black-user')).status===403,'non-admin writes blocked');
  ok((await post('profile',{...fields,name:'Black player',team:'red'},'black-user')).status===403,'players cannot switch team through profile editing');
  ok((await get('black-user')).data.players.find(p=>p.id===black.id).team==='black','player cannot switch team');
  const beforeProfile=(await get()).data;
  const personal={name:'Black player updated',birthYear:1999,birthMonth:12,height:181,district:'Pokhara',position:'Forward'};
  await success('profile',personal,'black-user');
  const afterProfile=(await get()).data;
  const changed=afterProfile.players.find(p=>p.id===black.id);
  ok(Object.entries(personal).every(([key,value])=>changed[key]===value),'player can update all personal fields');
  ok(changed.team==='black'&&changed.linked===true,'profile editing preserves team and account');
  ok(JSON.stringify(beforeProfile.players.filter(p=>p.id!==black.id))===JSON.stringify(afterProfile.players.filter(p=>p.id!==black.id)),'profile editing leaves other players unchanged');
  for(const forbidden of [{id:white.id},{userId:'owner'},{active:false},{goals:99},{photo:'players/forged'}]){
    ok((await post('profile',{...personal,...forbidden},'black-user')).status===403,'profile cannot change protected fields');
  }
  ok((await post('profile',personal,'intruder')).status===403,'unlinked account cannot edit a player');
  ok((await post('profile',{...personal,height:999},'black-user')).status===400,'profile validates personal information');
  const thisYear=Number(new Date().toLocaleDateString('en-CA',{timeZone:'America/Edmonton'}).slice(0,4));
  for(const bad of [{birthMonth:0},{birthMonth:13},{birthMonth:5.5},{birthYear:1939},{birthYear:thisYear-4},{birthYear:'2000'},{birthYear:2000,birthMonth:null},{birthYear:null,birthMonth:5}])ok((await post('profile',{...personal,...bad},'black-user')).status===400,'invalid birth year or month rejected: '+JSON.stringify(bad));
  ok((await post('addPlayer',{...fields,birthMonth:null,name:'Half birthday',team:'red'})).status===400,'admins also need both birth year and month, or neither');
  ok((await post('profile',{...personal,age:30},'black-user')).status===403,'age is no longer a profile field');
  await success('profile',{...personal,birthYear:null,birthMonth:null},'black-user');
  ok((await get()).data.players.find(p=>p.id===black.id).birthYear===null,'birth year and month can both be cleared');
  await success('profile',personal,'black-user');
  ok((await post('profile',personal,'black-user',beforeProfile.revision)).status===409,'stale profile save cannot overwrite newer records');
  const legacy=await mf.dispatchFetch(origin+'/?view=vote&day=legacy',{redirect:'manual'});
  ok(legacy.status>=300&&legacy.status<400&&legacy.headers.get('location')==='/winterleague?view=vote&day=legacy','old voting links redirect to the league');
  // The website's links point at the app's current pages.
  const site=await (await mf.dispatchFetch(origin+'/')).text();
  ok(site.includes('href="/winterleague?view=teams&amp;team=red"')&&site.includes('href="/winterleague?view=teams"')&&site.includes('href="/winterleague?view=matchdays&amp;tab=vote"')&&!/view=(players|vote|board|guide|admin)\b/.test(site),'website links use the current addresses');
  for(const query of ['team=red','tab=log','player=p1']){const r=await mf.dispatchFetch(origin+'/?'+query,{redirect:'manual'});ok(r.status>=300&&r.status<400&&r.headers.get('location')==='/winterleague?'+query,'site links with '+query+' redirect to the league')}
  const date='2026-09-06',roster=[owner.id,red.id,black.id,white.id];
  const created=await success('addDays',{from:date,start:'07:00',end:'08:30'});
  ok(created.dayIds.length===1&&!created.skipped.length,'one-off match day scheduled');
  const dayId=created.dayIds[0];
  const scheduled=(await get('black-user')).data.days[0];ok(scheduled.roster.length===0&&scheduled.opening===null&&scheduled.start==='07:00'&&scheduled.end==='08:30','scheduled day waits for attendance');
  ok((await post('openPoll',{dayId})).status===400,'voting needs a set-up match day');
  ok((await post('addRound',{dayId,scoreA:0,scoreB:0,lineup:roster,goals:[]})).status===400,'rounds need a set-up match day');
  for(const bad of [{a:'red',b:'red'},{firstExit:'white'}])ok((await post('setupDay',{dayId,a:'red',b:'black',firstExit:'red',...bad})).status===400,'invalid matchday setup rejected: '+JSON.stringify(bad));
  await success('setupDay',{dayId,a:'red',b:'black',firstExit:'red'});
  ok(JSON.stringify((await get()).data.days[0].roster.map(p=>p.id).sort())===JSON.stringify([...roster,absent.id].sort()),'every active player attends by default');
  ok((await post('removeAttendee',{dayId,playerId:absent.id},'black-user')).status===403,'players cannot remove attendees');
  await success('removeAttendee',{dayId,playerId:absent.id});
  ok(!(await get()).data.days[0].roster.some(p=>p.id===absent.id),'an admin removes a player who did not come');
  ok((await post('removeAttendee',{dayId,playerId:absent.id})).status===400,'a player who is not attending cannot be removed');
  const futureId=(await success('addDays',{from:'2099-01-04',start:'07:00',end:'08:30'})).dayIds[0];await success('setupDay',{dayId:futureId,a:'red',b:'black',firstExit:'red'});
  ok((await post('openPoll',{dayId:futureId})).status===400,'voting cannot open before the match day');await success('deleteDay',{dayId:futureId});
  await success('openPoll',{dayId});
  ok((await get()).data.days[0].rounds.length===0,'voting opens before any stats');
  ok((await post('setupDay',{dayId,a:'red',b:'white',firstExit:'red'})).status===400,'opening teams locked once voting opens');
  ok((await post('vote',{dayId,candidates:[owner.id,black.id,white.id]})).status===400,'a player cannot vote for themselves');
  ok((await post('vote',{dayId,candidates:[black.id,white.id]})).status===400,'a ballot needs one player from every team, the voter\'s own included');
  ok((await post('vote',{dayId,candidates:[red.id,black.id,black.id]})).status===400,'two picks cannot come from the same team');
  ok((await post('vote',{dayId,candidates:[white.id]},'absent-user')).status===403,'absent player cannot vote');
  ok((await post('vote',{dayId,candidates:[absent.id,owner.id]},'black-user')).status===400,'absent candidate blocked');
  await success('vote',{dayId,candidates:[red.id,black.id,white.id]});
  const voteRows=async table=>(await (await mf.getD1Database('DB')).prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE day=?`).bind(dayId).first('n'));
  ok(await voteRows('ballots')===3&&await voteRows('vote_receipts')===1,'one voter leaves one receipt and three anonymous ballots');
  ok((await post('vote',{dayId,candidates:[red.id,black.id,white.id]})).status===409,'duplicate vote blocked');
  let v=(await get('white-user')).data.revision;
  const concurrent=await Promise.all([post('vote',{dayId,candidates:[black.id,red.id]},'white-user',v),post('vote',{dayId,candidates:[black.id,owner.id]},'white-user',v)]);
  ok(concurrent.filter(x=>x.status===200).length===1,'concurrent duplicate ballots blocked');
  state=(await get()).data;
  ok(state.polls[dayId].count===2&&state.polls[dayId].tally.length===0,'only participation count exposed while poll open');
  const goal=(team,scorer,assist=null,ownGoal=false)=>({team,scorer,assist,ownGoal});
  await success('addRound',{dayId,scoreA:2,scoreB:1,lineup:[owner.id,red.id,black.id],goals:[goal('red',owner.id,red.id),goal('red',red.id,owner.id),goal('black',black.id)]});
  state=(await get()).data;ok(state.days[0].rounds[0].winner==='red'&&state.days[0].rounds[0].exit==='black','winner stays on');
  await success('addRound',{dayId,scoreA:1,scoreB:1,lineup:[owner.id,white.id],goals:[goal('red',owner.id),goal('white',white.id)]});
  state=(await get()).data;ok(state.days[0].rounds[1].a==='red'&&state.days[0].rounds[1].b==='white'&&state.days[0].rounds[1].exit==='red','draw rotates previous winner off');
  await success('addRound',{dayId,scoreA:0,scoreB:0,lineup:[white.id,black.id],goals:[]});
  state=(await get()).data;ok(state.days[0].rounds[2].exit==='white','consecutive draw rotates longer-staying side');
  await success('undoRound',{dayId,roundId:state.days[0].rounds[2].id});
  ok((await post('addRound',{dayId,scoreA:1,scoreB:0,lineup:[white.id,black.id],goals:[goal('white',white.id,white.id)]})).status===400,'self-assist blocked');
  await success('vote',{dayId,candidates:[owner.id,white.id]},'black-user');
  await success('closePoll',{dayId});
  state=(await get()).data;ok(state.polls[dayId].tally.length>0&&state.polls[dayId].count===3,'results available only after close');
  ok(state.polls[dayId].tally.reduce((n,t)=>n+t.votes,0)===7&&state.polls[dayId].tally.find(t=>t.candidate===black.id).votes===2,'every voter counts once for each team with another attending player');
  ok((await post('vote',{dayId,candidates:[black.id,white.id]},'red-user')).status===400,'closed voting rejected');
  await success('addRound',{dayId,scoreA:0,scoreB:1,lineup:[white.id,black.id],goals:[goal('black',black.id)]});
  ok((await get()).data.days[0].rounds.length===3,'scores remain editable after poll closes');

  await success('setMatchVideo',{dayId,videoUrl:'https://youtu.be/dQw4w9WgXcQ'});
  ok((await get()).data.days[0].videoUrl.includes('youtu.be'),'full match link saved');
  ok((await post('setMatchVideo',{dayId,videoUrl:'https://evil.test/video'},'black-user')).status===403,'player cannot edit match replay');
  const clipBytes=Buffer.concat([Buffer.from([0,0,0,20]),Buffer.from('ftyp'),Buffer.alloc(32)]);
  async function videoUpload(user,values){const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,v);f.set('video',new File([clipBytes],'clip.mp4',{type:'video/mp4'}));const req=new Request(origin+'/api/video',{method:'POST',headers:{Origin:origin,'Cf-Access-Jwt-Assertion':await accessToken(user)},body:f});return mf.dispatchFetch(req.url,{method:'POST',headers:Object.fromEntries(req.headers),body:await req.arrayBuffer()});}
  ok((await videoUpload('black-user',{target:'profile',playerId:black.id,kind:'Goal'})).status===403,'players cannot post their own highlights');
  ok((await videoUpload('owner',{target:'profile',playerId:black.id,kind:'Goal',note:'First strike'})).status===200,'organiser posts player highlight');
  state=(await get()).data;const clipKey=state.players.find(p=>p.id===black.id).highlights[0].key;
  ok((await mf.dispatchFetch(origin+'/api/video?key='+encodeURIComponent(clipKey),{headers:{...await headers('black-user'),Range:'bytes=0-11'}})).status===206,'member can seek highlight video');
  ok((await mf.dispatchFetch(origin+'/api/video?key='+encodeURIComponent(clipKey),{headers:await headers('intruder')})).status===403,'non-member cannot watch video');
  ok((await mf.dispatchFetch(origin+'/api/video?key='+encodeURIComponent(clipKey),{method:'DELETE',headers:await headers('black-user')})).status===403,'player cannot remove highlight');
  await success('archivePlayer',{playerId:red.id});
  state=(await get()).data;ok(state.players.find(p=>p.id===red.id).active===false&&state.days[0].rounds[0].goals.length===3,'archive preserves historical goals');
  ok((await post('vote',{dayId,candidates:[black.id,white.id]},'red-user')).status===400,'archived player cannot vote');
  const removedView=(await get('red-user')).data;ok(removedView.me===red.id&&removedView.days.length>0&&removedView.players.length>0,'a removed player who can sign in still sees the club\'s records');
  await success('restorePlayer',{playerId:red.id});
  ok((await get('red-user')).data.me===red.id,'restored player keeps account');
  // Admins: only the owner grants or removes admin rights.
  ok((await post('setAdmin',{playerId:white.id,admin:true},'black-user')).status===403,'players cannot grant admin');
  await success('setAdmin',{playerId:white.id,admin:true});
  const whiteView=(await get('white-user')).data;ok(whiteView.isAdmin&&!whiteView.isOwner&&whiteView.owner===owner.id&&whiteView.admins.includes(white.id),'promoted admin sees admin role');
  await success('addPlayer',{...fields,name:'Admin signing',team:'white'},'white-user');
  const signing=(await get()).data.players.find(p=>p.name==='Admin signing');
  ok((await post('setAdmin',{playerId:signing.id,admin:true})).status===400,'unlinked players cannot be admins');
  await success('setMatchVideo',{dayId,videoUrl:'https://youtu.be/dQw4w9WgXcQ'},'white-user');
  ok((await videoUpload('white-user',{target:'profile',playerId:black.id,kind:'Save'})).status===200,'admin posts player highlight');
  const adminClip=(await get()).data.players.find(p=>p.id===black.id).highlights.at(-1).key;
  ok((await mf.dispatchFetch(origin+'/api/video?key='+encodeURIComponent(adminClip),{method:'DELETE',headers:await headers('white-user')})).status===200,'admin removes highlight');
  ok((await post('setAdmin',{playerId:black.id,admin:true},'white-user')).status===403,'admins cannot grant admin');
  ok((await post('setAdmin',{playerId:owner.id,admin:false},'white-user')).status===403,'admins cannot demote the owner');
  ok((await post('setAdmin',{playerId:owner.id,admin:false})).status===400,'owner always stays an admin');
  ok((await post('setAdmin',{playerId:white.id,admin:true})).status===400,'admin change must change something');
  await success('setAdmin',{playerId:black.id,admin:true});
  ok((await post('archivePlayer',{playerId:black.id},'white-user')).status===403,'admins cannot remove another admin');
  ok((await post('setAdmin',{playerId:black.id,admin:false},'owner',(await get()).data.revision-1)).status===409,'stale admin change rejected');
  await success('setAdmin',{playerId:black.id,admin:false});
  ok(!(await get('black-user')).data.isAdmin,'owner demotes admin');
  await success('archivePlayer',{playerId:white.id});
  ok(!(await get()).data.admins.includes(white.id),'removing a player drops admin rights');
  await success('restorePlayer',{playerId:white.id});
  ok(!(await get('white-user')).data.isAdmin,'restored player is not an admin again');
  ok((await post('addPlayer',{...fields,name:'Too late',team:'red'},'white-user')).status===403,'former admin cannot change records');
  // Teams: admins rename and recolour the three fixed team slots.
  const tigers={team:'black',name:'Tigers',letter:'t',color:'#1F7A4D',motto:'Hunt as one.'};
  ok((await post('editTeam',tigers,'black-user')).status===403,'players cannot edit teams');
  for(const color of ['red','#fff','#ggg000'])ok((await post('editTeam',{...tigers,color})).status===400,'team colour must be #rrggbb: '+color);
  ok((await post('editTeam',{...tigers,name:'team red'})).status===400,'team names must differ');
  const beforeTeams=(await get()).data;
  await success('editTeam',tigers);
  const afterTeams=(await get('black-user')).data;
  ok(JSON.stringify(afterTeams.teams.black)===JSON.stringify({name:'Tigers',color:'#1f7a4d',letter:'T',motto:'Hunt as one.'}),'team details saved and normalised');
  ok(afterTeams.teams.red.name==='Team Red'&&JSON.stringify((await get()).data.days)===JSON.stringify(beforeTeams.days)&&afterTeams.players.find(p=>p.id===black.id).team==='black','renaming keeps rosters, rounds and assignments');
  // Captains: an admin names one active player per team; leaving the team or the roster clears it.
  const captainOf=async t=>(await get('black-user')).data.teams[t].captain??null;
  ok((await post('setCaptain',{team:'red',playerId:red.id},'black-user')).status===403,'players cannot name a captain');
  ok((await post('setCaptain',{team:'red',playerId:black.id})).status===400,'a captain must play for that team');
  await success('setCaptain',{team:'red',playerId:red.id});
  ok(await captainOf('red')===red.id&&await captainOf('black')===null,'an admin names a team captain');
  await success('editTeam',{team:'red',name:'Team Red',color:afterTeams.teams.red.color,letter:afterTeams.teams.red.letter,motto:afterTeams.teams.red.motto});
  ok(await captainOf('red')===red.id,'editing the team keeps its captain');
  await success('setCaptain',{team:'red',playerId:owner.id});
  ok(await captainOf('red')===owner.id,'naming a new captain replaces the old one');
  await success('setCaptain',{team:'red',playerId:null});
  ok(await captainOf('red')===null,'an admin can clear the captain');
  await success('setCaptain',{team:'red',playerId:red.id});await success('archivePlayer',{playerId:red.id});
  ok(await captainOf('red')===null,'removing the captain from the roster clears the captaincy');
  await success('restorePlayer',{playerId:red.id});
  ok((await post('setCaptain',{team:'red',playerId:absent.id})).status===400,'a captain must be on that team\'s roster');
  await success('setCaptain',{team:'red',playerId:red.id});
  const redNow=(await get()).data.players.find(p=>p.id===red.id);
  ok((await post('editPlayer',{...fields,id:red.id,name:redNow.name,team:'black'})).status===400,'editing a player cannot change their team');
  // Transfers: admins move a player for good, or on loan through a last day, after which they return home.
  const clubDate=new Date().toLocaleDateString('en-CA',{timeZone:'America/Edmonton'});
  const playerNow=async(pid=red.id)=>(await get()).data.players.find(p=>p.id===pid);
  ok((await post('transferPlayer',{playerId:red.id,team:'black',until:null},'black-user')).status===403,'players cannot transfer anyone');
  ok((await post('transferPlayer',{playerId:red.id,team:'red',until:null})).status===400,'a transfer must change the team');
  ok((await post('transferPlayer',{playerId:red.id,team:'black',until:'2020-01-01'})).status===400,'a loan cannot end in the past');
  await success('transferPlayer',{playerId:red.id,team:'black',until:clubDate});
  let transferred=await playerNow();
  ok(transferred.team==='black'&&transferred.loan?.home==='red'&&transferred.loan.until===clubDate,'an admin loans a player to another team');
  ok(await captainOf('red')===null,'moving the captain to another team clears the captaincy');
  ok((await post('transferPlayer',{playerId:red.id,team:'red',until:clubDate})).status===400,'a loan cannot be to the player\'s home team');
  await success('transferPlayer',{playerId:red.id,team:'white',until:clubDate});
  transferred=await playerNow();ok(transferred.team==='white'&&transferred.loan.home==='red','a loaned player moves on with the same home team');
  await success('transferPlayer',{playerId:red.id,team:'red',until:null});
  transferred=await playerNow();ok(transferred.team==='red'&&!transferred.loan,'a permanent move home ends the loan');
  await success('transferPlayer',{playerId:red.id,team:'black',until:null});
  transferred=await playerNow();ok(transferred.team==='black'&&!transferred.loan,'an admin transfers a player for good');
  const transfers=(await get()).data.log.filter(e=>e.action==='transferPlayer');
  ok(transfers.length===4&&transfers[0].from==='red'&&transfers[0].to==='black'&&!transfers[0].until&&transfers[3].until===clubDate&&transfers.every(e=>e.player===red.id&&e.by===owner.id),'every transfer is in the edit log');
  ok(!('log' in (await get('black-user')).data),'players never see the transfer log');
  // A loan whose last day has passed: the player shows on their home team at once, and the daily cron saves it.
  await success('transferPlayer',{playerId:red.id,team:'red',until:null});
  await success('transferPlayer',{playerId:red.id,team:'white',until:clubDate});
  const clubRow=await (await mf.getD1Database('DB')).prepare('SELECT revision,data FROM club WHERE id=1').first();
  const lapsed=JSON.parse(clubRow.data);lapsed.players.find(p=>p.id===red.id).loan.until='2020-01-01';
  await (await mf.getD1Database('DB')).prepare('UPDATE club SET data=? WHERE id=1').bind(JSON.stringify(lapsed)).run();
  transferred=(await get('black-user')).data.players.find(p=>p.id===red.id);ok(transferred.team==='red'&&!transferred.loan,'a player is back on their home team the day after their loan');
  assert.equal((await (await mf.getWorker()).scheduled({cron:'17 9 * * *'})).outcome,'ok');
  const savedRow=await (await mf.getD1Database('DB')).prepare('SELECT revision,data FROM club WHERE id=1').first();
  const saved=JSON.parse(savedRow.data).players.find(p=>p.id===red.id);
  ok(savedRow.revision===clubRow.revision+1&&saved.team==='red'&&!saved.loan,'the daily cron saves the return');
  // Scheduling: weekly series and one-off days, each with a time; set up on the day.
  const slot={start:'18:00',end:'19:30'};
  const series=await success('addDays',{from:'2026-09-13',to:'2026-11-29',...slot});
  const seriesDays=(await get()).data.days.filter(d=>series.dayIds.includes(d.id)).sort((x,y)=>x.date.localeCompare(y.date));
  ok(series.dayIds.length===12&&seriesDays.every((d,i)=>d.start==='18:00'&&d.end==='19:30'&&(!i||Date.parse(d.date)-Date.parse(seriesDays[i-1].date)===7*864e5)),'weekly series repeats at the same time');
  const wednesday=(await success('addDays',{from:'2026-09-16',...slot})).dayIds[0];
  const overlap=await success('addDays',{from:'2026-09-09',to:'2026-09-23',start:'07:00',end:'08:30'});
  ok(overlap.dayIds.length===2&&JSON.stringify(overlap.skipped)===JSON.stringify(['2026-09-16']),'series skips dates that already have a match day');
  for(const bad of [{from:'2026-09-01',to:'2027-09-07'},{from:'2026-12-01',start:'08:30',end:'08:30'},{from:'2026-02-30'},{from:'2026-12-08',to:'2026-12-01'},{from:'2026-09-16'}])ok((await post('addDays',{...slot,...bad})).status===400,'invalid schedule rejected: '+JSON.stringify(bad));
  ok((await post('addDays',{from:'2026-12-08',...slot},'black-user')).status===403,'players cannot schedule match days');
  // Goalkeepers: each team in a game can name one keeper from its own lineup; the season has no start-date floor.
  const keeperDay=(await success('addDays',{from:'2026-08-30',...slot})).dayIds[0];
  ok(keeperDay,'a matchday can be scheduled before September');
  await success('setupDay',{dayId:keeperDay,a:'red',b:'black',firstExit:'red'});
  const keeperRound=keepers=>({dayId:keeperDay,scoreA:1,scoreB:0,lineup:[owner.id,red.id,black.id],goals:[goal('red',owner.id)],keepers});
  ok((await post('addRound',keeperRound({red:white.id}))).status===400,'a keeper must be on that team');
  ok((await post('addRound',keeperRound({white:white.id}))).status===400,'only the two playing teams have keepers');
  ok((await post('addRound',{...keeperRound({red:red.id}),lineup:[owner.id,black.id]})).status===400,'a keeper must be in the game');
  await success('addRound',keeperRound({red:red.id,black:black.id}));
  let kept=(await get()).data.days.find(d=>d.id===keeperDay).rounds[0];
  ok(kept.keepers.red===red.id&&kept.keepers.black===black.id,'each team\'s keeper is saved with the game');
  await success('editRound',{...keeperRound({red:owner.id}),roundId:kept.id});
  kept=(await get()).data.days.find(d=>d.id===keeperDay).rounds[0];
  ok(JSON.stringify(kept.keepers)===JSON.stringify({red:owner.id}),'editing a game changes or clears its keepers');
  await success('undoRound',{dayId:keeperDay,roundId:kept.id});await success('deleteDay',{dayId:keeperDay});
  // Ending a matchday opens voting and stops new games until an admin resumes it; saved games stay editable.
  const endId=(await success('addDays',{from:'2026-08-23',...slot})).dayIds[0];
  ok((await post('endDay',{dayId:endId})).status===400,'a matchday must be set up before it ends');
  await success('setupDay',{dayId:endId,a:'red',b:'black',firstExit:'red'});
  const endRound={dayId:endId,scoreA:1,scoreB:0,lineup:[owner.id,red.id,black.id],goals:[goal('red',owner.id)]};
  await success('addRound',endRound);
  ok((await post('endDay',{dayId:endId},'black-user')).status===403,'players cannot end a matchday');
  await success('endDay',{dayId:endId});
  let ended=(await get()).data.days.find(d=>d.id===endId);
  ok(ended.ended===true&&ended.poll==='open','ending a matchday opens voting');
  ok((await post('endDay',{dayId:endId})).status===400,'a matchday ends only once');
  ok((await post('addRound',{...endRound,lineup:[owner.id,white.id],goals:[],scoreA:0})).status===400,'no new games after the matchday ends');
  await success('editRound',{...endRound,scoreA:2,goals:[goal('red',owner.id),goal('red',red.id)],roundId:ended.rounds[0].id});
  ok((await get()).data.days.find(d=>d.id===endId).rounds[0].scoreA===2,'saved games stay editable after the matchday ends');
  ok((await post('resumeDay',{dayId:endId},'black-user')).status===403,'players cannot resume a matchday');
  await success('resumeDay',{dayId:endId});
  ended=(await get()).data.days.find(d=>d.id===endId);
  ok(!ended.ended&&ended.poll==='open','resuming a matchday keeps voting open');
  ok((await post('resumeDay',{dayId:endId})).status===400,'only an ended matchday can be resumed');
  await success('addRound',{...endRound,lineup:[owner.id,white.id],goals:[],scoreA:0});
  await success('requestDayDeletion',{dayId:endId});
  const laterId=(await success('addDays',{from:'2099-01-11',...slot})).dayIds[0];await success('setupDay',{dayId:laterId,a:'red',b:'black',firstExit:'red'});
  ok((await post('endDay',{dayId:laterId})).status===400,'a matchday cannot end before its date');await success('deleteDay',{dayId:laterId});
  ok((await post('editDay',{dayId:wednesday,date:'2026-09-13',...slot})).status===400,'edited date cannot clash');
  await success('editDay',{dayId:wednesday,date:'2026-09-17',start:'19:00',end:'20:00'});
  const moved=(await get()).data.days.find(d=>d.id===wednesday);ok(moved.date==='2026-09-17'&&moved.start==='19:00'&&moved.end==='20:00','match day moved to a new date and time');
  ok((await post('editDay',{dayId,date:'2026-09-06',...slot})).status===400,'played match days cannot be moved');
  ok((await post('deleteDay',{dayId},'black-user')).status===403,'players cannot cancel match days');
  ok((await post('deleteDay',{dayId})).status===400,'played match days cannot be cancelled');
  await success('deleteDay',{dayId:wednesday});
  ok(!(await get()).data.days.some(d=>d.id===wednesday),'scheduled match day cancelled');
  ok((await videoUpload('owner',{target:'matchday',dayId:series.dayIds[0]})).status===200,'clip added to a scheduled day');
  ok((await post('deleteDay',{dayId:series.dayIds[0]})).status===400,'match day with a clip cannot be cancelled');
  // Each round can carry its own replay link.
  const rounds=(await get()).data.days.find(d=>d.id===dayId).rounds;
  await success('setRoundVideo',{dayId,roundId:rounds[1].id,videoUrl:'https://www.youtube.com/watch?v=dQw4w9WgXcQ'});
  const withLink=(await get('black-user')).data.days.find(d=>d.id===dayId).rounds;
  ok(withLink[1].videoUrl==='https://www.youtube.com/watch?v=dQw4w9WgXcQ'&&!withLink[0].videoUrl&&!withLink[2].videoUrl,'round link saved on that round only');
  ok((await post('setRoundVideo',{dayId,roundId:rounds[1].id,videoUrl:'https://evil.test/v'})).status===400,'round link must be a video host');
  ok((await post('setRoundVideo',{dayId,roundId:rounds[1].id,videoUrl:''},'black-user')).status===403,'players cannot edit round links');
  ok((await post('setRoundVideo',{dayId,roundId:'missing',videoUrl:''})).status===400,'unknown round rejected');
  await success('setRoundVideo',{dayId,roundId:rounds[1].id,videoUrl:''});
  ok(!(await get()).data.days.find(d=>d.id===dayId).rounds[1].videoUrl,'round link cleared');
  // Ten-minute games of any score, and players arriving after the session starts.
  const lateDay=series.dayIds[1];
  ok((await post('addAttendee',{dayId:lateDay,playerId:white.id})).status===400,'late arrivals need a set-up matchday');
  await success('setupDay',{dayId:lateDay,a:'red',b:'black',firstExit:'red'});
  for(const p of [red,signing])await success('removeAttendee',{dayId:lateDay,playerId:p.id});
  await success('addRound',{dayId:lateDay,scoreA:3,scoreB:1,lineup:[owner.id,black.id],goals:[goal('red',owner.id),goal('red',owner.id),goal('red',null),goal('black',black.id)]});
  ok((await post('addRound',{dayId:lateDay,scoreA:2,scoreB:1,lineup:[owner.id,white.id],goals:[goal('red',owner.id)]})).status===400,'goal entries must match the score');
  await success('addAttendee',{dayId:lateDay,playerId:red.id});
  ok((await get()).data.days.find(d=>d.id===lateDay).roster.some(p=>p.id===red.id&&p.team==='red'),'late arrival joins with their team');
  ok((await post('addAttendee',{dayId:lateDay,playerId:red.id})).status===400,'late arrival cannot be added twice');
  ok((await post('addAttendee',{dayId:lateDay,playerId:'missing'})).status===400,'unknown late arrival rejected');
  await success('archivePlayer',{playerId:signing.id});
  ok((await post('addAttendee',{dayId:lateDay,playerId:signing.id})).status===400,'removed players cannot arrive late');
  await success('restorePlayer',{playerId:signing.id});
  ok((await post('addAttendee',{dayId:lateDay,playerId:signing.id},'black-user')).status===403,'players cannot add attendees');
  await success('addRound',{dayId:lateDay,scoreA:2,scoreB:2,lineup:[owner.id,red.id,white.id],goals:[goal('red',red.id),goal('red',owner.id),goal('white',white.id),goal('white',white.id)]});
  const lateRounds=(await get()).data.days.find(d=>d.id===lateDay).rounds;
  ok(lateRounds[0].scoreA===3&&lateRounds[1].a==='red'&&lateRounds[1].b==='white'&&lateRounds[1].scoreB===2&&lateRounds[1].exit==='red','any score allowed and a draw sends the longest-on team off');
  for(const r of [...lateRounds].reverse())await success('undoRound',{dayId:lateDay,roundId:r.id});
  await success('openPoll',{dayId:lateDay});
  await success('addAttendee',{dayId:lateDay,playerId:signing.id});
  ok((await get()).data.days.find(d=>d.id===lateDay).roster.some(p=>p.id===signing.id)&&(await get()).data.log.some(e=>e.action==='addAttendee'&&e.dayId===lateDay&&e.player===signing.id),'an admin adds a player after voting opens, and the edit log records it');
  // Removing a player from attendance after the fact: they leave every lineup, unless they scored, assisted, kept goal or were their team's only player in a game.
  const recountDay=series.dayIds[2];
  ok((await post('removeAttendee',{dayId:recountDay,playerId:absent.id})).status===400,'attendance is changed only on a set-up matchday');
  await success('setupDay',{dayId:recountDay,a:'red',b:'black',firstExit:'red'});
  await success('addRound',{dayId:recountDay,scoreA:1,scoreB:0,lineup:[owner.id,red.id,black.id],goals:[goal('red',owner.id)],keepers:{black:black.id}});
  await success('addRound',{dayId:recountDay,scoreA:0,scoreB:0,lineup:[owner.id,absent.id],goals:[]});
  await success('openPoll',{dayId:recountDay});
  for(const [p,why] of [[owner,'scored'],[black,'kept goal'],[absent,'was their team\'s only player in a game']])ok((await post('removeAttendee',{dayId:recountDay,playerId:p.id})).status===400,'a player who '+why+' that day stays attending');
  await success('removeAttendee',{dayId:recountDay,playerId:red.id});
  const recounted=(await get()).data.days.find(d=>d.id===recountDay);
  ok(!recounted.roster.some(p=>p.id===red.id)&&JSON.stringify(recounted.rounds[0].lineup)===JSON.stringify([owner.id,black.id]),'a player removed after voting opens leaves attendance and every lineup');
  ok((await get()).data.log.some(e=>e.action==='removeAttendee'&&e.dayId===recountDay&&e.player===red.id&&e.by===owner.id),'the removal is in the edit log');
  // Fair play: admins choose the voters; each names one attending player, never themselves, and need not attend.
  ok((await post('setFairPlayVoter',{playerId:absent.id,voter:true},'black-user')).status===403,'players cannot choose fair-play voters');
  ok((await post('fairPlayVote',{dayId:recountDay,candidate:white.id},'absent-user')).status===403,'only fair-play voters cast a fair-play vote');
  for(const p of [absent,red,black])await success('setFairPlayVoter',{playerId:p.id,voter:true});
  ok((await post('setFairPlayVoter',{playerId:black.id,voter:true})).status===400,'a fair-play voter is added once');
  ok((await post('setFairPlayVoter',{playerId:'missing',voter:true})).status===400,'a fair-play voter must be an active player');
  ok(JSON.stringify((await get('black-user')).data.fairPlayVoters)===JSON.stringify([black.id])&&(await get()).data.fairPlayVoters.length===3,'players learn only whether they vote for fair play');
  ok((await post('fairPlayVote',{dayId:recountDay,candidate:absent.id},'absent-user')).status===400,'a fair-play voter cannot pick themselves');
  ok((await post('fairPlayVote',{dayId:recountDay,candidate:red.id},'absent-user')).status===400,'the fair-play pick must be attending');
  ok((await post('fairPlayVote',{dayId:series.dayIds[4],candidate:white.id},'absent-user')).status===400,'fair-play voting follows the matchday vote');
  await success('fairPlayVote',{dayId:recountDay,candidate:white.id},'red-user');
  ok((await post('fairPlayVote',{dayId:recountDay,candidate:owner.id},'red-user')).status===409,'one fair-play vote per voter');
  await success('fairPlayVote',{dayId:recountDay,candidate:white.id},'absent-user');
  const fairRows=async(table,day)=>(await (await mf.getD1Database('DB')).prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE day=?`).bind(day).first('n'));
  ok(await fairRows('fair_play_ballots',recountDay)===2&&await fairRows('fair_play_receipts',recountDay)===2&&await fairRows('ballots',recountDay)===0,'fair-play ballots are stored apart from player-of-the-day ballots');
  let fair=(await get('absent-user')).data.polls[recountDay].fairPlay;
  ok(fair.count===2&&fair.voted&&fair.tally.length===0,'only the fair-play count shows while voting is open');
  await success('setFairPlayVoter',{playerId:absent.id,voter:false});
  ok(!(await get()).data.fairPlayVoters.includes(absent.id),'an admin removes a fair-play voter');
  await success('closePoll',{dayId:recountDay});
  fair=(await get('black-user')).data.polls[recountDay].fairPlay;
  ok(JSON.stringify(fair.tally)===JSON.stringify([{candidate:white.id,votes:2}]),'the fair-play tally shows once voting closes');
  ok((await post('fairPlayVote',{dayId:recountDay,candidate:owner.id},'black-user')).status===400,'closed fair-play voting rejected');
  // A player missed from a closed matchday is added back and put into the game they played.
  await success('addAttendee',{dayId:recountDay,playerId:red.id});
  const missed=(await get()).data.days.find(d=>d.id===recountDay).rounds[0];
  await success('editRound',{dayId:recountDay,roundId:missed.id,scoreA:missed.scoreA,scoreB:missed.scoreB,goals:missed.goals,keepers:missed.keepers,lineup:[...missed.lineup,red.id]});
  ok((await get()).data.days.find(d=>d.id===recountDay).rounds[0].lineup.includes(red.id),'a player added after voting closes can be put into a played game');
  const stale=state.revision;
  ok((await post('editPlayer',{...fields,...red,name:'Wrong overwrite'},'owner',stale)).status===409,'stale updates rejected');
  state=(await get()).data;ok(!JSON.stringify(state).includes('userId')&&!JSON.stringify(state).includes('inviteHash'),'private identity and invitation hashes not disclosed');
  const form=new FormData();form.set('photo',new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jq24AAAAASUVORK5CYII=','base64')],'avatar.png',{type:'image/png'}));
  const serialized=new Request(origin+'/api/photo',{method:'POST',headers:{Origin:origin,'Cf-Access-Jwt-Assertion':await accessToken('black-user')},body:form});
  const upload=await mf.dispatchFetch(serialized.url,{method:'POST',headers:Object.fromEntries(serialized.headers),body:await serialized.arrayBuffer()});
  ok(upload.status===200,'authenticated photo upload saved: '+upload.status+' '+await upload.text());
  const photo=(await get()).data.players.find(p=>p.id===black.id).photo;
  const photoRes=await mf.dispatchFetch(origin+'/api/photo?key='+encodeURIComponent(photo),{headers:await headers('black-user')});
  ok(photoRes.status===200&&photoRes.headers.get('content-type')==='image/png','stored photo served');
  ok((await mf.dispatchFetch(origin+'/api/photo?key='+encodeURIComponent(photo))).status===401,'photo needs sign-in');
  // Player photos: a player removes their own; admins remove anyone's.
  const removePhoto=async(user,playerId,extra={})=>(await mf.dispatchFetch(origin+'/api/photo?player='+encodeURIComponent(playerId),{method:'DELETE',headers:{...await headers(user),...extra}})).status;
  const photoBucket=await mf.getR2Bucket('BUCKET'),ledger=async key=>(await (await mf.getD1Database('DB')).prepare('SELECT COUNT(*) AS n FROM r2_objects WHERE key=?').bind(key).first()).n;
  ok(await removePhoto('white-user',black.id)===403,'players cannot remove another player\'s photo');
  ok(await removePhoto(null,black.id)===401,'removing a photo needs sign-in');
  ok(await removePhoto('black-user',black.id,{Origin:'https://evil.test'})===403,'photo removal must come from the club website');
  ok((await get()).data.players.find(p=>p.id===black.id).photo===photo&&!!(await photoBucket.head(photo))&&await ledger(photo)===1,'refused photo removal leaves the photo and its object');
  ok(await removePhoto('owner','missing-player')===404,'unknown player photo rejected');
  ok(await removePhoto('black-user',black.id)===200,'player removes their own photo');
  ok((await get()).data.players.find(p=>p.id===black.id).photo===null&&!(await photoBucket.head(photo))&&await ledger(photo)===0,'removed player photo and its object are gone');
  ok(await removePhoto('black-user',black.id)===400,'removing a missing photo is rejected');
  const again=await send(mf,'/api/photo','black-user',{photo:new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jq24AAAAASUVORK5CYII=','base64')],'avatar.png',{type:'image/png'})});
  ok(again.status===200,'player uploads a new photo');
  const secondPhoto=(await get()).data.players.find(p=>p.id===black.id).photo;
  ok(await removePhoto('owner',black.id)===200&&!(await photoBucket.head(secondPhoto))&&(await get()).data.players.find(p=>p.id===black.id).photo===null,'admin removes another player\'s photo');
  // lib modules load as data URLs, so a lib import of './club' is pointed at the loaded club module.
  const ts=require('typescript');
  async function libModule(file,deps={}){let js=ts.transpileModule(await readFile(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;for(const [name,url] of Object.entries(deps))js=js.replaceAll(`from '${name}'`,`from '${url}'`);const url='data:text/javascript;base64,'+Buffer.from(js).toString('base64');return {url,module:await import(url)}}
  const links=await libModule('lib/links.ts'),club=await libModule('lib/club.ts',{'./links':links.url}),model=club.module;
  // Scoring position and tier: set by admins only and never sent to players; players see each closed day's score lines.
  ok((await post('setScoring',{playerId:black.id,tier:1,scoringPosition:'Forward'},'black-user')).status===403,'players cannot set scoring');
  for(const bad of [{tier:6},{tier:0},{scoringPosition:'All-rounder'},{playerId:'missing'}])ok((await post('setScoring',{playerId:black.id,tier:1,scoringPosition:'Forward',...bad})).status===400,'invalid scoring rejected: '+JSON.stringify(bad));
  const closedScores=async day=>(await get('black-user')).data.polls[day].scores,mainBefore=await closedScores(dayId),recountBefore=await closedScores(recountDay);
  await success('setScoring',{playerId:black.id,tier:1,scoringPosition:'Forward'});
  await success('setScoring',{playerId:red.id,tier:2,scoringPosition:'Defender'});
  // A closed matchday keeps the position and tier each player had when its voting closed.
  ok(JSON.stringify(await closedScores(dayId))===JSON.stringify(mainBefore),'changing a player\'s tier and scoring position leaves closed matchdays\' scores alone');
  ok(JSON.stringify((await closedScores(recountDay)).find(s=>s.candidate===red.id))===JSON.stringify(recountBefore.find(s=>s.candidate===red.id)),'a player added after voting closed keeps the position and tier they had when added');
  const adminView=(await get()).data,playerView=(await get('black-user')).data;
  ok(adminView.players.find(p=>p.id===black.id).tier===1&&adminView.players.find(p=>p.id===black.id).scoringPosition==='Forward','admins see each player\'s scoring');
  ok(playerView.players.every(p=>!('tier' in p)&&!('scoringPosition' in p)),'players never receive tiers or scoring positions');
  ok(playerView.polls[dayId].tally.length===0&&adminView.polls[dayId].tally.length>0,'only admins receive the vote tally');
  const tenth=n=>Math.round(n*10)/10,mainScores=model.dayScores(adminView.days.find(d=>d.id===dayId),adminView.players,adminView.polls[dayId].tally).map(s=>({candidate:s.id,score:tenth(s.score),games:s.games,goals:s.goals,assists:s.assists,conceded:s.concededCounts?s.conceded:null,points:tenth(s.points),votes:s.votes}));
  ok(mainScores.length===4&&JSON.stringify(playerView.polls[dayId].scores)===JSON.stringify(mainScores),'everyone receives each player\'s score line: games, goals, assists, conceded, stat points, votes and the combined score, rounded to one decimal');
  ok(!('scores' in (await get('black-user')).data.polls[(await get()).data.days.find(d=>d.poll==='open').id]),'combined scores appear only once voting closes');
  // URL routing: every address parses to one page state and builds back to the same address.
  const routes=(await libModule('lib/routes.ts',{'./club':club.url})).module;
  const parsed=search=>JSON.stringify(routes.parseRoute(search));
  for(const route of [{view:'overview'},{view:'matchdays',day:'d1'},{view:'matchdays',day:'d1',tab:'vote'},{view:'matchdays',tab:'live'},{view:'matchdays',day:'d1',tab:'results'},{view:'profile',tab:'admin'},{view:'profile',tab:'guide'},{view:'teams'},{view:'teams',team:'red'},{view:'teams',tab:'board',team:'black'},{view:'teams',tab:'chat',team:'red'},{view:'teams',tab:'stats',team:'red'},{view:'teams',tab:'formation',team:'white'},{view:'standings',player:'p1'},{view:'teams',team:'white',player:'p2'},{view:'profile'}])
    ok(parsed(routes.routeSearch(route))===JSON.stringify(route),'route round trip '+JSON.stringify(route));
  ok(routes.routeSearch({view:'overview'})===''&&routes.routeSearch({view:'matchdays',day:'d 1',tab:'vote'})==='?view=matchdays&day=d+1&tab=vote','home has a bare address; values are encoded');
  ok(parsed('?view=vote&day=legacy')===JSON.stringify({view:'matchdays',day:'legacy',tab:'vote'})&&parsed('?view=vote')===JSON.stringify({view:'matchdays',tab:'vote'}),'shared vote links open that day\'s vote');
  ok(parsed('?view=gameday&day=d2')===JSON.stringify({view:'matchdays',day:'d2',tab:'live'}),'Gameday links open the live section');
  ok(parsed('?view=admin&tab=results&day=d3')===JSON.stringify({view:'matchdays',day:'d3'}),'Match control links open the matchday page');
  ok(parsed('?view=admin&tab=roster')===JSON.stringify({view:'teams'}),'Squad manager links open the team pages');
  ok(parsed('?view=admin')===JSON.stringify({view:'profile',tab:'admin'})&&parsed('?view=admin&tab=log')===JSON.stringify({view:'profile',tab:'admin'}),'Control room links open Club admin under Me');
  ok(parsed('?view=guide')===JSON.stringify({view:'profile',tab:'guide'}),'Club guide links open the guide under Me');
  ok(parsed('?team=black')===JSON.stringify({view:'teams',team:'black'}),'a team on its own opens that team');
  ok(parsed('?view=players&team=white')===JSON.stringify({view:'teams',team:'white'})&&parsed('?view=players')===JSON.stringify({view:'teams'}),'Players links open the team pages');
  ok(parsed('?view=board')===JSON.stringify({view:'teams',tab:'board'}),'Team board links open the board section');
  // Formation builder: positions are pitch fractions, clamped and rounded so the layout is the same at every size.
  const formation=(await libModule('lib/formation.ts')).module;
  ok(formation.pitchFraction(-0.2)===0&&formation.pitchFraction(1.7)===1&&formation.pitchFraction(0.12345)===0.123&&formation.pitchFraction(0.9996)===1,'pitch positions are clamped to the pitch and rounded to 3 decimals');
  const rect={left:100,top:50,width:200,height:400};
  ok(JSON.stringify(formation.pointerSpot(200,250,rect))==='{"x":0.5,"y":0.5}'&&JSON.stringify(formation.pointerSpot(0,999,rect))==='{"x":0,"y":1}','a dragged marker lands where the pointer is, kept on the pitch');
  ok(JSON.stringify(formation.nudge({x:0.5,y:0.5},'ArrowLeft'))==='{"x":0.48,"y":0.5}'&&JSON.stringify(formation.nudge({x:0.5,y:0.01},'ArrowUp'))==='{"x":0.5,"y":0}'&&formation.nudge({x:0.5,y:0.5},'Enter')===null,'arrow keys move a marker a step and stay on the pitch; other keys do nothing');
  const keeper=formation.addSlot([],{playerId:'p1'},'s1');
  ok(keeper.length===1&&keeper[0].playerId==='p1'&&keeper[0].label===null&&keeper[0].x===formation.SPOTS[0][0]&&keeper[0].y===formation.SPOTS[0][1],'the first player goes in the first default spot');
  const withGuest=formation.addSlot(keeper,{label:'  Guest striker  '},'s2');
  ok(withGuest.length===2&&withGuest[1].label==='Guest striker'&&withGuest[1].playerId===null&&withGuest[1].x===formation.SPOTS[1][0],'a placeholder name is trimmed and takes the next free spot');
  ok(formation.addSlot(keeper,{playerId:'p1'},'s3')===keeper,'a player already on the pitch cannot be added twice');
  ok(formation.addSlot(keeper,{label:'   '},'s3')===keeper&&formation.addSlot(keeper,{label:'x'.repeat(31)},'s3')===keeper,'placeholder names must be 1 to 30 characters');
  let full=[];for(let i=0;i<11;i++)full=formation.addSlot(full,{label:'P'+i},'f'+i);
  ok(full.length===11&&!formation.canAdd(full)&&formation.addSlot(full,{label:'Twelfth'},'f11')===full,'a formation holds at most 11 players');
  ok(new Set(full.map(s=>s.x+','+s.y)).size===11,'each of the eleven players starts on their own default spot');
  const gap=formation.removeSlot(withGuest,'s1');
  ok(gap.length===1&&gap[0].id==='s2'&&formation.addSlot(gap,{playerId:'p2'},'s4')[1].x===formation.SPOTS[0][0],'removing a player frees their default spot for the next one');
  ok(formation.unplaced([{id:'p1'},{id:'p2'}],keeper).map(p=>p.id).join()==='p2','the squad picker hides players already placed');
  ok(formation.shareFileName('red','Sunday 2-3-1: Press!')==='formation-red-sunday-2-3-1-press.png'&&formation.shareFileName('black','¡¡')==='formation-black.png','the shared image is named after the team and formation');
  ok(formation.initials('Ram Bahadur Thapa')==='RB'&&formation.initials('  guest ')==='G'&&formation.initials('')==='?','markers show up to two initials');
  // Movement arrows: a touch held still for 800 ms opens the marker's menu, a move past 8 px is a drag, and a mouse uses right-click instead.
  ok(formation.pressIntent('touch',799,0,0)==='pending'&&formation.pressIntent('touch',800,3,4)==='menu'&&formation.pressIntent('pen',1200,0,8)==='menu','a touch held still for 800 ms opens the menu');
  ok(formation.pressIntent('touch',100,9,0)==='drag'&&formation.pressIntent('touch',900,6,6)==='drag','a touch that moves more than 8 px is a drag, however long it was held');
  ok(formation.pressIntent('mouse',5000,0,0)==='pending'&&formation.pressIntent('mouse',10,0,9)==='drag','a mouse never long-presses; it drags once it moves');
  const runner=[{id:'r1',playerId:'p1',label:null,x:0.5,y:0.5},{id:'r2',playerId:'p2',label:null,x:0.2,y:0.7,attack:{x:0.1,y:0.1},defend:null}];
  const withRun=formation.setRun(runner,'r1','attack',{x:1.4,y:0.12345});
  ok(JSON.stringify(withRun[0].attack)==='{"x":1,"y":0.123}'&&withRun[0].defend===undefined&&withRun[1]===runner[1],'an arrowhead is kept on the pitch and rounded, and other players are untouched');
  const replaced=formation.setRun(formation.setRun(withRun,'r1','defend',{x:0.4,y:0.9}),'r1','attack',{x:0.6,y:0.2});
  ok(JSON.stringify(replaced[0].attack)==='{"x":0.6,"y":0.2}'&&JSON.stringify(replaced[0].defend)==='{"x":0.4,"y":0.9}','each player has one attacking and one defensive run, and choosing again replaces it');
  const cleared=formation.clearRuns(replaced,'r1');
  ok(cleared[0].attack===null&&cleared[0].defend===null&&cleared[0].x===0.5&&formation.hasRuns(replaced[0])&&!formation.hasRuns(cleared[0])&&!formation.hasRuns(runner[0]),'removing arrows clears both runs and keeps the player');
  ok(JSON.stringify(formation.aimStart(runner[1],'attack'))==='{"x":0.1,"y":0.1}'&&JSON.stringify(formation.aimStart(runner[0],'attack'))==='{"x":0.5,"y":0.35}'&&JSON.stringify(formation.aimStart({...runner[0],y:0.95},'defend'))==='{"x":0.5,"y":1}','aiming starts at the existing arrowhead, else a step up the pitch for attack and down for defence');
  const arrow=formation.runArrow({x:0.5,y:0.5},{x:0.5,y:0.2});
  ok(JSON.stringify(arrow.line)==='[34,52.5,34,23.2]'&&JSON.stringify(arrow.head)==='[[34,21],[32.79,23.2],[35.21,23.2]]','an arrow runs in metres from the player to just short of its head, with a head pointing at the target');
  ok(formation.runArrow({x:0.5,y:0.5},{x:0.5,y:0.5})===null&&formation.runArrow({x:0.5,y:0.5},{x:0.5,y:0.51}).line[3]===52.5,'no arrow is drawn onto the player itself, and a short arrow is all head');
  ok(parsed('?view=teams&team=purple')===JSON.stringify({view:'teams'})&&parsed('?view=nowhere&day=x')===JSON.stringify({view:'overview'}),'unknown teams and pages fall back');
  ok(parsed('?view=profile&tab=bogus&day=d1')===JSON.stringify({view:'profile'})&&parsed('?view=matchdays&tab=log')===JSON.stringify({view:'matchdays'})&&parsed('?view=standings&day=x&tab=log&team=red')===JSON.stringify({view:'standings'}),'parameters a page does not use are dropped');
  // Team points per player: 3 a win and 1 a draw for the team they were on that day, kept when they move team.
  {const round=(a,b,scoreA,scoreB,lineup)=>({a,b,scoreA,scoreB,goals:[],lineup}),day=(date,roster,rounds)=>({id:date,date,roster,rounds});
  const leagues=[{id:'l1',name:'League 1',start:''},{id:'l2',name:'League 2',start:'2026-12-20'}];
  const days=[day('2026-12-13',[{id:'ann',team:'white'},{id:'bo',team:'red'}],[round('white','red',2,0,['ann','bo']),round('red','black',1,1,['bo'])]),
    day('2026-12-20',[{id:'ann',team:'red'},{id:'bo',team:'red'}],[round('red','white',3,1,['ann']),round('black','red',2,2,['ann','bo'])])];
  ok(JSON.stringify(model.teamPointsByPlayer(leagues,days))==='[{"candidate":"ann","byLeague":{"l1":3,"l2":4},"teams":{"l1":["white"],"l2":["red"]},"total":7},{"candidate":"bo","byLeague":{"l1":1,"l2":1},"teams":{"l1":["red"],"l2":["red"]},"total":2}]','team points follow the player across a move, with the team they earned them for in each league, highest total first');}
  ok(parsed('?view=stats')===JSON.stringify({view:'stats'}),'the Stats page has its own address');
  ok(parsed('?player=p9&invite_error=1')===JSON.stringify({view:'overview',player:'p9'}),'a player card opens over any page; other parameters are ignored');
  ok(model.embedVideo('https://youtu.be/dQw4w9WgXcQ')==='https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'&&!model.isVideoUrl('http://youtube.com/x')&&model.isVideoUrl('https://vimeo.com/1')&&model.weeklyDates('2026-09-13','2026-11-29').length===12,'video links and weekly dates');
  // Player of the season: each closed day's top three scores earn 3, 2 and 1 points; ties share a place, and a zero score earns nothing.
  {const line=(candidate,score)=>({candidate,score,games:1,goals:0,assists:0,conceded:null,points:0,votes:0}),closed=id=>({id,poll:'closed'});
  const season=model.playerOfTheSeason([closed('d1'),closed('d2'),closed('d3'),{id:'d4',poll:'open'}],{
    d1:{scores:[line('ann',90),line('bo',60),line('cy',40),line('dee',10)]},
    d2:{scores:[line('bo',80),line('ann',80),line('cy',30),line('dee',0)]},
    d3:{scores:[line('ann',0),line('bo',0)]},
    d4:{scores:[line('dee',100)]}});
  ok(JSON.stringify(season)===JSON.stringify([{candidate:'ann',points:6,first:2,second:0,third:0},{candidate:'bo',points:5,first:1,second:1,third:0},{candidate:'cy',points:2,first:0,second:0,third:2}]),'player of the season adds 3, 2 and 1 points per closed matchday, ties sharing a place');}
  // Average stat points over the closed matchdays a player was scored on, and the points behind them day by day.
  {const line=(candidate,points)=>({candidate,score:0,games:1,goals:0,assists:0,conceded:null,points,votes:0}),day=(id,date,poll='closed')=>({id,date,poll});
  const days=[day('d2','2026-10-11'),day('d1','2026-10-04'),day('d3','2026-10-18','open')],polls={d1:{scores:[line('ann',30),line('bo',12.5)]},d2:{scores:[line('ann',20.5),line('cy',-1)]},d3:{scores:[line('ann',100)]}};
  ok(JSON.stringify(model.averageStatPoints(days,polls))==='[{"candidate":"ann","matchdays":2,"average":25.25},{"candidate":"bo","matchdays":1,"average":12.5},{"candidate":"cy","matchdays":1,"average":-1}]','average stat points cover closed matchdays only, highest first, with the number of matchdays behind each');
  ok(model.averageStatPoints([day('d9','2026-11-01')],{}).length===0,'a closed matchday without score lines adds no averages');
  ok(JSON.stringify(model.pointsByMatchday(days,polls,'ann'))==='[{"date":"2026-10-04","points":30},{"date":"2026-10-11","points":20.5}]','a player\'s stat points on each closed matchday they were scored on, oldest first');
  ok(model.pointsByMatchday(days,polls,'dee').length===0,'a player never scored on a closed matchday has no points to chart');}
  // Stat points added up per league and in total, from closed matchdays only.
  {const line=(candidate,points)=>({candidate,score:0,games:1,goals:0,assists:0,conceded:null,points,votes:0}),day=(id,date,poll='closed')=>({id,date,poll});
  const leagues=[{id:'l1',name:'League 1',start:''},{id:'l2',name:'League 2',start:'2026-12-20'}];
  const days=[day('a','2026-11-29'),day('b','2026-12-13'),day('c','2026-12-20'),day('d','2026-12-27','open')];
  const polls={a:{scores:[line('ann',20),line('bo',14)]},b:{scores:[line('ann',10.5)]},c:{scores:[line('bo',30),line('cy',-2)]},d:{scores:[line('ann',100)]}};
  ok(JSON.stringify(model.pointsByLeague(leagues,days,polls))==='[{"candidate":"bo","byLeague":{"l1":14,"l2":30},"total":44},{"candidate":"ann","byLeague":{"l1":30.5,"l2":0},"total":30.5},{"candidate":"cy","byLeague":{"l1":0,"l2":-2},"total":-2}]','stat points add up per league and in total over closed matchdays, highest total first, with 0 for a league a player was not scored in');}
  const played=(id,roster)=>({id,date:'2026-09-06',start:'07:00',end:'08:30',roster,opening:['red','black'],firstExit:'red',poll:'ready',rounds:[{id:'r',a:'red',b:'black',scoreA:0,scoreB:0,goals:[],lineup:[],exit:'red',winner:null}]});
  const [regular]=model.playerStats([{id:'p',name:'P',team:'red'}],[played('d1',[{id:'p',team:'red'}]),played('d2',[]),{...played('d3',[{id:'p',team:'red'}]),rounds:[]}]);
  ok(regular.attended===1&&regular.attendance===50,'attendance counts played matchdays only');
  // Past matchdays archive: played days before today, newest first.
  const onDate=(id,date,rounds=1)=>({...played(id,[]),date,rounds:played(id,[]).rounds.slice(0,rounds)});
  const archive=model.pastMatchdays([onDate('sep06','2026-09-06'),onDate('sep20','2026-09-20'),onDate('sep13','2026-09-13'),onDate('today','2026-10-08'),onDate('future','2026-10-15')],'2026-10-08').map(d=>d.id);
  ok(JSON.stringify(archive)==='["sep20","sep13","sep06"]','past matchdays list days before today, newest first');
  ok(model.pastMatchdays([onDate('empty','2026-09-06',0)],'2026-10-08').length===0,'past matchdays skip days with no rounds');
  // Matchday page: which sections show, which one it opens on, and the date strip.
  const md=(date,poll='ready',ready=true)=>({...played('x',[]),date,poll,rounds:[],...(ready?{}:{opening:null,firstExit:null})});
  const sections=(day,admin)=>model.matchdaySections(day,'2026-10-08',admin).join();
  ok(sections(md('2026-10-08'),false)==='vote,results'&&sections(md('2026-10-08'),true)==='live,vote,results'&&sections(md('2026-10-01'),true)==='live,vote,results'&&sections(md('2026-10-15'),true)==='vote,results','Live is for admins, from the day itself on; sections run Record games, Vote, Results');
  const opens=(day,admin)=>model.defaultSection(day,'2026-10-08',admin);
  ok(opens(md('2026-10-08'),true)==='live'&&opens(md('2026-10-08','open'),true)==='live'&&opens(md('2026-10-08','closed'),true)==='results','admins open on Live during the session');
  ok(opens(md('2026-10-08','open'),false)==='vote'&&opens(md('2026-10-01','open'),true)==='vote'&&opens(md('2026-10-08'),false)==='results'&&opens(md('2026-10-08','closed'),false)==='results'&&opens(md('2026-10-15'),true)==='results','Vote while voting is open, otherwise Results');
  const strip=model.dateStrip([{...md('2026-10-15'),id:'next'},{...md('2026-10-08'),id:'today'},{...md('2026-09-20'),id:'old'},{...md('2026-10-01','closed'),id:'last'}],'2026-10-08');
  ok(strip.map(s=>s.day.id+':'+s.when).join()==='old:past,last:past,today:today,next:upcoming','date strip runs from past days through today to upcoming days');
  ok(opens({...md('2026-10-08','open'),ended:true},true)==='vote'&&!model.dateStrip([{...md('2026-10-08','open'),ended:true}],'2026-10-08')[0].live,'an ended matchday is no longer live');
  ok(strip.filter(s=>s.live).map(s=>s.day.id).join()==='today'&&!model.dateStrip([md('2026-10-08','closed')],'2026-10-08')[0].live&&!model.dateStrip([md('2026-10-08','ready',false)],'2026-10-08')[0].live,'only today\'s set-up, unclosed session shows as live');
  ok(JSON.stringify(model.awardWinners([{candidate:'a',votes:3},{candidate:'b',votes:3},{candidate:'c',votes:1}]).map(w=>w.candidate))==='["a","b"]'&&model.awardWinners([]).length===0,'player of the day is everyone tied on the most votes');
  const squad=[{id:'r1',team:'red'},{id:'w1',team:'white'}];
  ok(JSON.stringify(model.teamsWithout(squad.map(p=>p.id),squad))==='["black"]'&&JSON.stringify(model.teamsWithout(['r1'],squad))==='["black","white"]'&&model.teamsWithout(['r1','w1','b1'],[...squad,{id:'b1',team:'black'}]).length===0,'matchday setup names the teams with nobody attending');
  // League table: 3 points a win, 1 a draw; GF, GA and GD add up over every game played.
  // Combined score: stat points (goals and assists valued by scoring position and tier, 1 per game, and a keeper's or
  // defender's base minus 2 per goal conceded in their games) and votes, each normalised by the day's highest, worth 50 each.
  const scorer=(id,team,extra)=>({id,name:id,team,height:null,position:'Midfielder',photo:null,active:true,...extra});
  const scoringSquad=[scorer('k','red',{tier:5,scoringPosition:'Goalkeeper'}),scorer('m','red',{position:'All-rounder'}),scorer('d','black',{tier:4,scoringPosition:'Defender'}),scorer('f','black',{tier:1,scoringPosition:'Forward'}),scorer('x','white',{tier:2,scoringPosition:'Forward'})];
  const goalBy=(team,scorer,assist=null,ownGoal=false)=>({team,scorer,assist,ownGoal});
  const scoredDay={...played('s',[{id:'k',team:'red'},{id:'m',team:'red'},{id:'d',team:'black'},{id:'f',team:'black'}]),rounds:[
    {id:'r1',a:'red',b:'black',scoreA:2,scoreB:1,lineup:['k','m','d','f'],goals:[goalBy('red','m','k'),goalBy('red','d',null,true),goalBy('black','f','d')],exit:'black',winner:'red'},
    {id:'r2',a:'red',b:'black',scoreA:0,scoreB:3,lineup:['m','d','f'],goals:[goalBy('black','d','f'),goalBy('black','d'),goalBy('black','f')],exit:'red',winner:'black'}]};
  const scored=model.dayScores(scoredDay,scoringSquad,[{candidate:'f',votes:4},{candidate:'k',votes:2},{candidate:'d',votes:1}]),line=id=>scored.find(s=>s.id===id);
  ok(line('k').points===29&&line('m').points===11&&line('d').points===47&&line('f').points===16,'stat points follow tier, scoring position, games and goals conceded in the games played');
  ok(line('d').goals===2&&line('d').conceded===2&&line('m').conceded===4,'own goals earn no points but count as conceded');
  ok(JSON.stringify(scored.map(s=>s.id))==='["f","d","k","m"]'&&Math.abs(line('f').score-(50*16/47+50))<1e-9&&line('d').score===62.5&&!scored.some(s=>s.id==='x'),'votes and stats are each normalised by the day\'s highest and worth 50; only attending players are scored');
  ok(scored.every(s=>Math.abs(s.statScore+s.voteScore-s.score)<1e-9)&&line('d').statScore===50&&line('d').voteScore===12.5&&line('f').voteScore===50,'the combined score splits into its stat half and its vote half');
  ok(line('k').concededCounts&&line('d').concededCounts&&!line('m').concededCounts&&!line('f').concededCounts,'goals conceded count only for keepers and defenders');
  ok(model.pointsFormula(line('d'))==='34 (2 goals, 1 assist) + 2 games × 1 + 15 base − 2 conceded × 2 = 47'&&model.pointsFormula(line('k'))==='10 (0 goals, 1 assist) + 1 game × 1 + 20 base − 1 conceded × 2 = 29'&&model.pointsFormula(line('m'))==='9 (1 goal, 0 assists) + 2 games × 1 = 11','the stat points formula shows goals and assists as one total without the per-goal weights that reveal the tier, then the game points and the defensive base and penalty where they count');
  ok(JSON.stringify(model.bestPlayers(scored.map(s=>({candidate:s.id,score:Math.round(s.score*10)/10}))).map(s=>s.candidate))==='["f"]'&&model.bestPlayers([{candidate:'a',score:0}]).length===0,'the best player has the top combined score; nobody wins on zero');
  const leaky={...played('l',[{id:'k',team:'red'},{id:'f',team:'black'}]),rounds:[{id:'r',a:'red',b:'black',scoreA:0,scoreB:11,lineup:['k','f'],goals:Array(11).fill(goalBy('black',null)),exit:'red',winner:'black'}]};
  ok(model.dayScores(leaky,scoringSquad,[]).find(s=>s.id==='k').points===-1,'the defensive score has no floor: 20 − 2 × 11 + 1 game');
  const game=(a,b,scoreA,scoreB)=>({id:a+b+scoreA+scoreB,a,b,scoreA,scoreB,goals:[],lineup:[],exit:a,winner:scoreA===scoreB?null:scoreA>scoreB?a:b});
  const table=model.teamStats([{...played('t1',[]),rounds:[game('red','black',1,0),game('black','white',0,0),game('white','black',0,0),game('black','red',0,0),game('red','white',0,3)]}]);
  const pts=Object.fromEntries(table.map(s=>[s.team,s]));
  ok(pts.red.points===4&&pts.black.points===3&&pts.white.points===5,'points are 3 per win and 1 per draw');
  ok(table[0].team==='white'&&pts.black.wins===0&&table[1].team==='red','table is ranked by points first');
  function balanced(stats,days){const rounds=days.flatMap(d=>d.rounds);return stats.every(s=>{const mine=rounds.filter(r=>r.a===s.team||r.b===s.team);return s.played===mine.length&&s.wins+s.draws+s.losses===s.played&&s.gf===mine.reduce((n,r)=>n+(r.a===s.team?r.scoreA:r.scoreB),0)&&s.ga===mine.reduce((n,r)=>n+(r.a===s.team?r.scoreB:r.scoreA),0)&&s.gd===s.gf-s.ga&&s.points===3*s.wins+s.draws})&&stats.reduce((n,s)=>n+s.gf,0)===stats.reduce((n,s)=>n+s.ga,0)&&stats.reduce((n,s)=>n+s.gd,0)===0;}
  ok(balanced(table,[{rounds:[game('red','black',1,0),game('black','white',0,0),game('white','black',0,0),game('black','red',0,0),game('red','white',0,3)]}]),'GF, GA, GD and results add up on a mixed session');
  ok(balanced(model.teamStats(state.days),state.days),'GF, GA, GD and results add up over the whole season');
  // Live gameday drafts: score derives from the goals list; the 10-minute clock pauses and resumes.
  const draft={...model.freshDraft(['p1','p2']),goals:[{team:'red',scorer:'p1',assist:null,ownGoal:false},{team:'black',scorer:'p1',assist:null,ownGoal:true},{team:'red',scorer:null,assist:null,ownGoal:false}]};
  const payload=model.roundPayload(draft,'red','black');
  ok(payload.scoreA===2&&payload.scoreB===1&&payload.goals.length===3&&JSON.stringify(payload.lineup)==='["p1","p2"]','round payload derives the score from goals');
  ok(JSON.stringify(model.roundPayload(model.freshDraft(['p1'],{red:'p1'}),'red','black').keepers)==='{"red":"p1"}'&&JSON.stringify(model.freshDraft(['p1']).keepers)==='{}','a game\'s keepers go with its payload');
  // Goalkeepers: the next game starts with each team's last keeper.
  const kg=(a,b,scoreA,scoreB,keepers)=>({...game(a,b,scoreA,scoreB),keepers});
  const keeperDays=[{...played('k1',[]),rounds:[kg('red','black',1,0,{red:'k1',black:'k2'}),kg('red','white',3,3,{red:'k1'}),game('white','black',2,2),kg('white','black',0,0,{black:'k3'})]},{...played('k2',[]),rounds:[kg('black','red',0,1,{black:'k2'})]}];
  ok(JSON.stringify(model.carriedKeepers(keeperDays[0].rounds,'red','black'))==='{"red":"k1","black":"k3"}'&&JSON.stringify(model.carriedKeepers(keeperDays[0].rounds.slice(0,2),'white','black'))==='{"black":"k2"}'&&JSON.stringify(model.carriedKeepers([],'red','black'))==='{}','a team keeps its keeper from its last game, unless that game had none');
  ok(model.gameClock({...draft,elapsed:60000,startedAt:1000},121000)===model.GAME_MS-180000&&model.gameClock({...draft,elapsed:60000,startedAt:null},999999)===model.GAME_MS-60000&&model.gameClock({...draft,elapsed:0,startedAt:0},model.GAME_MS*2)===0,'game clock counts down, pauses, and stops at zero');
  ok(model.draftKey('d1',3)!==model.draftKey('d1',4)&&model.draftKey('d1',3)!==model.draftKey('d2',3),'each game of each day has its own draft');
  // Ages come from birth year and month; the birthday counts as reached on the first of its month.
  ok(model.ageFrom(2000,5,'2026-05-01')===26&&model.ageFrom(2000,6,'2026-05-31')===25&&model.ageFrom(2000,12,'2026-11-30')===25&&model.ageFrom(2000,12,'2026-12-01')===26&&model.ageFrom(2000,1,'2027-01-15')===27&&model.ageFrom(null,null,'2026-05-01')===null&&model.ageFrom(2000,null,'2026-05-01')===null,'age counts whole years from birth year and month');
  ok(model.isBirthMonth({birthYear:2000,birthMonth:12},'2026-12-31')&&!model.isBirthMonth({birthYear:2000,birthMonth:1},'2026-12-31')&&model.isBirthMonth({birthYear:2000,birthMonth:1},'2027-01-01')&&!model.isBirthMonth({birthYear:null,birthMonth:null},'2026-12-01')&&!model.isBirthMonth({},'2026-12-01'),'birthday month spans the month boundary correctly');
  ok(model.teamInk('#171918')==='#fffef9'&&model.teamInk('#eceddf')==='#173322'&&model.teamInk('#ff666b')==='#173322','crest text picks the more legible ink');
  // Home: the next matchday's one button, and who took the last matchday.
  const home=(poll,date,ready=true,rounds=0)=>model.homeAction({...played('h',[]),date,poll,rounds:played('h',[]).rounds.slice(0,rounds),...(ready?{}:{opening:null,firstExit:null})},'2026-10-08');
  ok(home('open','2026-10-08')==='vote'&&home('open','2026-10-01')==='vote','Vote now while voting is open');
  ok(home('ready','2026-10-08')==='live'&&home('ready','2026-10-08',false)==='preview'&&home('closed','2026-10-08')==='results','Follow it live during today\'s set-up session');
  ok(home('ready','2026-10-15',false)==='preview'&&home('ready','2026-10-01',true,1)==='results'&&home('closed','2026-10-01')==='results','See results once a day is played, a preview before');
  ok(model.dayWinners({...played('w',[]),rounds:[game('red','black',2,0),game('red','white',0,0)]}).join()==='red'&&model.dayWinners({...played('w',[]),rounds:[game('red','black',1,1)]}).join()==='red,black'&&model.dayWinners({...played('w',[]),rounds:[]}).length===0,'the day goes to the top of that day\'s table; level teams share it');
  // Table position: tied teams share a place; a team yet to play has none.
  const ranked=model.teamStats([{...played('t2',[]),rounds:[game('red','black',1,1),game('black','white',2,0)]}]);
  ok(model.tablePosition(ranked,'black')===1&&model.tablePosition(ranked,'red')===2&&model.tablePosition(ranked,'white')===3,'table position follows the ranking');
  ok(model.tablePosition(model.teamStats([{...played('t3',[]),rounds:[game('red','black',1,1)]}]),'black')===1&&model.tablePosition(model.teamStats([{...played('t3',[]),rounds:[game('red','black',1,1)]}]),'red')===1&&model.tablePosition(model.teamStats([]),'red')===null,'tied teams share a place; unplayed teams have none');
  const mainDay=state.days.filter(d=>d.id===dayId),t=model.teamStats(mainDay),p=model.playerStats(state.players,mainDay);
  ok(t.find(x=>x.team==='red').wins===1&&t.find(x=>x.team==='black').wins===1,'team wins derived correctly');
  ok(p.find(x=>x.id===owner.id).goals===2&&p.find(x=>x.id===red.id).assists===1&&p.find(x=>x.id===red.id).played===1,'goals assists and selective appearances correct');
  // Free-tier guardrails: tiny R2 budgets that the steps below hit exactly.
  const pngBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jq24AAAAASUVORK5CYII=','base64');
  // An array value sends that field once per item, as a multi-file input does.
  async function send(instance,path,user,fields){const f=new FormData();for(const [k,v] of Object.entries(fields))for(const item of [v].flat())f.append(k,item);const req=new Request(origin+path,{method:'POST',headers:{Origin:origin,'Cf-Access-Jwt-Assertion':await accessToken(user)},body:f});const r=await instance.dispatchFetch(req.url,{method:'POST',headers:Object.fromEntries(req.headers),body:await req.arrayBuffer()});const body=await r.json();return {status:r.status,error:body.error,data:body}}
  const photoFile=()=>new File([pngBytes],'avatar.png',{type:'image/png'}),clipFile=()=>new File([clipBytes],'clip.mp4',{type:'video/mp4'});
  async function setUp(instance){await migrate(instance);const r=await instance.dispatchFetch(origin+'/api/club',{method:'POST',headers:await headers('owner'),body:JSON.stringify({action:'initialize',key:'test-setup-secret',name:'Organiser',team:'red',revision:0})});assert.equal(r.status,200);const club=await (await instance.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json();return club.players[0].id}
  async function storedObjects(instance){return (await (await instance.getR2Bucket('BUCKET')).list()).objects.length}
  // Team photos: admins upload a crest picture per team; members can view it.
  const objectsBefore=await storedObjects(mf),bucket=await mf.getR2Bucket('BUCKET');
  ok((await send(mf,'/api/photo','black-user',{target:'team',team:'black',photo:photoFile()})).status===403,'players cannot upload team photos');
  ok(await storedObjects(mf)===objectsBefore,'refused team photo stores nothing');
  ok((await send(mf,'/api/photo','owner',{target:'team',team:'purple',photo:photoFile()})).status===400,'unknown team rejected');
  ok((await send(mf,'/api/photo','owner',{target:'team',team:'black',photo:new File([Buffer.from('not an image')],'x.png',{type:'image/png'})})).status===400,'team photo must be an image');
  ok((await send(mf,'/api/photo','owner',{target:'team',team:'black',photo:photoFile()})).status===200,'admin uploads a team photo');
  const firstCrest=(await get('black-user')).data.teams.black.photo;
  ok(/^teams\//.test(firstCrest),'team photo saved on the team');
  ok((await mf.dispatchFetch(origin+'/api/photo?key='+encodeURIComponent(firstCrest),{headers:await headers('black-user')})).status===200,'members see team photos');
  ok((await mf.dispatchFetch(origin+'/api/photo?key='+encodeURIComponent(firstCrest))).status===401,'team photos need sign-in');
  await success('editTeam',{team:'black',name:'Tigers',letter:'T',color:'#1f7a4d',motto:'Hunt as one.'});
  ok((await get()).data.teams.black.photo===firstCrest,'editing a team keeps its photo');
  ok((await send(mf,'/api/photo','owner',{target:'team',team:'black',photo:photoFile()})).status===200,'admin replaces a team photo');
  const secondCrest=(await get()).data.teams.black.photo;
  ok(secondCrest!==firstCrest&&!(await bucket.head(firstCrest)),'replaced team photo is deleted');
  ok((await mf.dispatchFetch(origin+'/api/photo?team=black',{method:'DELETE',headers:await headers('black-user')})).status===403,'players cannot remove team photos');
  ok((await mf.dispatchFetch(origin+'/api/photo?team=black',{method:'DELETE',headers:await headers('owner')})).status===200,'admin removes a team photo');
  ok(!(await get()).data.teams.black.photo&&!(await bucket.head(secondCrest)),'removed team photo and its object are gone');
  // Correcting a played game, the admin-only edit log, and deleting a played matchday.
  const d1=await mf.getD1Database('DB'),rowsFor=async(table,day)=>(await d1.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE day=?`).bind(day).first('n'));
  const dayOf=async(id,user='owner')=>(await get(user)).data.days.find(d=>d.id===id);
  const editDay=series.dayIds[0];
  await success('setupDay',{dayId:editDay,a:'red',b:'black',firstExit:'red'});
  await success('addRound',{dayId:editDay,scoreA:1,scoreB:0,lineup:[owner.id,black.id],goals:[goal('red',owner.id)]});
  await success('addRound',{dayId:editDay,scoreA:0,scoreB:1,lineup:[owner.id,white.id],goals:[goal('white',white.id)]});
  let edited=(await dayOf(editDay)).rounds;
  const editBody=(round,scoreA,scoreB,goals,lineup)=>({dayId:editDay,roundId:round.id,scoreA,scoreB,goals,lineup});
  for(const [action,body] of [['editRound',editBody(edited[0],0,0,[],[owner.id,black.id])],['requestDayDeletion',{dayId:editDay}],['approveDayDeletion',{dayId:editDay}],['cancelDayDeletion',{dayId:editDay}]])
    ok((await post(action,body,'absent-user')).status===403,'players cannot '+action);
  ok((await post('editRound',editBody(edited[0],2,0,[goal('black',black.id),goal('black',black.id)],[owner.id,black.id]))).status===400,'edited goals must match the edited score');
  ok((await post('editRound',editBody(edited[1],1,0,[goal('red',owner.id)],[owner.id,black.id]))).status===400,'edited lineup must come from that round’s two teams');
  ok((await post('editRound',{...editBody(edited[0],0,0,[],[owner.id,black.id]),roundId:'missing'})).status===400,'unknown round cannot be edited');
  await success('editRound',editBody(edited[0],0,2,[goal('black',black.id),goal('black',null)],[owner.id,black.id]));
  edited=(await dayOf(editDay)).rounds;
  ok(edited[0].winner==='black'&&edited[0].exit==='red'&&edited[0].scoreB===2&&edited[0].goals.length===2,'editing a game recomputes its winner');
  ok(edited[1].a==='red'&&edited[1].b==='white'&&edited[1].winner==='white','later games stay as they were played');
  ok(JSON.stringify(model.nextMatch(await dayOf(editDay)))===JSON.stringify({a:'white',b:'black',waiting:'red',incumbent:'white'}),'next match before editing the last game');
  await success('editRound',editBody(edited[1],2,0,[goal('red',owner.id),goal('red',owner.id)],[owner.id,white.id]));
  const nextAfterEdit=model.nextMatch(await dayOf(editDay));
  ok(nextAfterEdit.a==='red'&&nextAfterEdit.b==='black'&&nextAfterEdit.waiting==='white','editing the last game changes the next match');
  await success('editRound',editBody(edited[1],0,0,[],[owner.id,white.id]));
  ok((await dayOf(editDay)).rounds[1].exit==='red','a drawn edit sends off the team that had stayed on, replayed from earlier games');
  await success('editRound',editBody(edited[0],1,1,[goal('red',owner.id),goal('black',black.id)],[owner.id,black.id]));
  ok((await dayOf(editDay)).rounds[0].exit==='red','a drawn first game sends off the chosen first draw exit');
  const ownerView=(await get()).data,editLog=ownerView.log.filter(e=>e.dayId===editDay&&e.action==='editRound');
  ok(editLog.length===4&&editLog[0].by===owner.id&&editLog[0].roundId===edited[0].id&&editLog[0].before.scoreB===2&&editLog[0].after.scoreA===1&&editLog[0].date==='2026-09-13'&&Date.parse(editLog[0].at)<=Date.now(),'edits are logged newest first with who, when, before and after');
  ok(!('log' in (await get('absent-user')).data),'players never receive the edit log');
  // A game missed from a finished matchday is added before a later game. Game 1 was first saved as a draw, so the
  // board skipped the game its corrected result leads to; the missed game's teams follow from game 1.
  const missedDay=(await success('addDays',{from:'2026-08-16',...slot})).dayIds[0];
  await success('setupDay',{dayId:missedDay,a:'red',b:'black',firstExit:'red'});
  await success('addRound',{dayId:missedDay,scoreA:1,scoreB:1,lineup:[owner.id,black.id],goals:[goal('red',owner.id),goal('black',black.id)]});
  await success('addRound',{dayId:missedDay,scoreA:0,scoreB:1,lineup:[black.id,white.id],goals:[goal('white',white.id)]});
  const [firstGame,laterGame]=(await dayOf(missedDay)).rounds;
  await success('editRound',{dayId:missedDay,roundId:firstGame.id,scoreA:1,scoreB:0,lineup:[owner.id,black.id],goals:[goal('red',owner.id)]});
  const missedGame={dayId:missedDay,position:2,scoreA:0,scoreB:0,lineup:[owner.id,red.id,white.id],goals:[],keepers:{white:white.id}};
  ok((await post('insertRound',missedGame,'absent-user')).status===403,'players cannot add a missed game');
  for(const position of [0,3])ok((await post('insertRound',{...missedGame,position})).status===400,'a missed game goes before a recorded game, not at position '+position);
  ok((await post('insertRound',{...missedGame,lineup:[black.id,white.id]})).status===400,'a missed game\'s lineup comes from the teams that follow game 1, not from the game it goes before');
  ok((await post('insertRound',{...missedGame,scoreB:1,goals:[goal('black',black.id)]})).status===400,'a missed game\'s goals belong to its own two teams');
  await success('insertRound',missedGame);
  const inserted=(await dayOf(missedDay)).rounds;
  ok(inserted.length===3&&inserted[0].id===firstGame.id&&inserted[1].a==='red'&&inserted[1].b==='white'&&inserted[1].exit==='red'&&inserted[1].winner===null&&inserted[1].keepers.white===white.id,'the missed game becomes game 2 between game 1\'s winner and the team that sat it out, and a draw sends off the team that stayed on');
  ok(JSON.stringify(inserted[2])===JSON.stringify(laterGame),'the games after it keep their teams, scores, winners and exits as played');
  const insertLog=(await get()).data.log[0];
  ok(insertLog.action==='insertRound'&&insertLog.dayId===missedDay&&insertLog.roundId===inserted[1].id&&insertLog.by===owner.id&&insertLog.after.a==='red'&&insertLog.after.b==='white'&&!insertLog.before,'adding a missed game is in the edit log');
  // A live session keeps its unsaved game under its number, so nothing is inserted until the session is over.
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Edmonton'});
  const liveDay=(await get()).data.days.find(d=>d.date===today)?.id??(await success('addDays',{from:today,...slot})).dayIds[0];
  await success('setupDay',{dayId:liveDay,a:'red',b:'black',firstExit:'red'});
  await success('addRound',{dayId:liveDay,scoreA:1,scoreB:0,lineup:[owner.id,black.id],goals:[goal('red',owner.id)]});
  const beforeLiveGame={dayId:liveDay,position:1,scoreA:0,scoreB:0,lineup:[owner.id,black.id],goals:[]};
  ok((await post('insertRound',beforeLiveGame)).status===400,'a missed game cannot be added while today\'s session is live');
  await success('endDay',{dayId:liveDay});await success('insertRound',beforeLiveGame);
  ok((await dayOf(liveDay)).rounds.length===2,'a missed game can be added once today\'s session is ended');
  await success('requestDayDeletion',{dayId:liveDay});
  // Voting and a clip on the played day, so deletion has something to clean up.
  await success('openPoll',{dayId:editDay});await success('vote',{dayId:editDay,candidates:[owner.id,white.id]},'black-user');await success('fairPlayVote',{dayId:editDay,candidate:owner.id},'black-user');
  const editClip=(await dayOf(editDay)).videoKey;
  ok(editClip&&await bucket.head(editClip)&&await rowsFor('ballots',editDay)===2&&await rowsFor('vote_receipts',editDay)===1,'played day has a ballot, a receipt and a clip');
  ok((await post('deleteDay',{dayId:editDay})).status===400,'a played matchday cannot be cancelled outright');
  ok((await post('requestDayDeletion',{dayId:series.dayIds[3]})).status===400,'unplayed days are cancelled, not put to approval');
  for(const p of [red,white,black])await success('setAdmin',{playerId:p.id,admin:true});
  await success('requestDayDeletion',{dayId:editDay},'red-user');
  ok((await post('requestDayDeletion',{dayId:editDay},'white-user')).status===400,'a deletion is only requested once');
  ok((await post('approveDayDeletion',{dayId:editDay},'red-user')).status===400,'the same admin cannot approve twice');
  ok(!(await success('approveDayDeletion',{dayId:editDay},'white-user')).deleted,'an approval short of the threshold reports the day as kept');
  const pending=await dayOf(editDay);
  ok(pending&&pending.deletion.requestedBy===red.id&&pending.deletion.approvals.length===2,'two admin approvals do not delete a played matchday');
  ok(!('deletion' in await dayOf(editDay,'absent-user')),'players never see deletion requests');
  const third=await success('approveDayDeletion',{dayId:editDay},'black-user');
  ok(!await dayOf(editDay)&&third.deleted===true,'a third admin approval deletes the matchday and says so');
  ok(await rowsFor('ballots',editDay)===0&&await rowsFor('vote_receipts',editDay)===0&&await rowsFor('fair_play_ballots',editDay)===0&&await rowsFor('fair_play_receipts',editDay)===0,'deleting a matchday removes its ballots and receipts, fair play included');
  ok(!await bucket.head(editClip),'deleting a matchday removes its clip from storage');
  const deletionLog=(await get()).data.log.filter(e=>e.dayId===editDay).map(e=>e.action);
  ok(JSON.stringify(deletionLog.slice(0,4))===JSON.stringify(['deleteDay','approveDayDeletion','approveDayDeletion','requestDayDeletion'])&&(await get()).data.log[0].date==='2026-09-13','deletion steps are logged and the log outlives the day');
  // Approvals count only people who are admins when the decision is made.
  await success('requestDayDeletion',{dayId:lateDay},'red-user');await success('approveDayDeletion',{dayId:lateDay},'white-user');
  await success('setAdmin',{playerId:white.id,admin:false});
  await success('approveDayDeletion',{dayId:lateDay},'black-user');
  ok(await dayOf(lateDay),'approvals from a former admin do not count');
  await success('cancelDayDeletion',{dayId:lateDay},'black-user');
  ok(!(await dayOf(lateDay)).deletion&&(await get()).data.log[0].action==='cancelDayDeletion','any admin can withdraw a deletion request');
  ok((await post('approveDayDeletion',{dayId:lateDay},'red-user')).status===400,'a withdrawn request cannot be approved');
  // Reset voting: the owner alone deletes a day's votes and returns it to not opened, in one transaction with the save.
  const votedDay=(await get()).data.days.find(d=>d.id===dayId);assert.notEqual(votedDay.poll,'ready');
  const ballotsFor=async table=>(await (await mf.getD1Database('DB')).prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE day=?`).bind(dayId).first('n'));
  ok(await ballotsFor('vote_receipts')>0,'reset fixture: the day has votes');
  ok((await post('resetVoting',{dayId},'black-user')).status===403,'only the owner can reset voting');
  await success('resetVoting',{dayId});
  const resetDay=(await get()).data.days.find(d=>d.id===dayId);
  ok(resetDay.poll==='ready'&&!resetDay.scoring&&(await get()).data.log[0].action==='resetVoting','reset returns voting to not opened, clears frozen scoring and is logged');
  ok((await Promise.all(['ballots','vote_receipts','fair_play_ballots','fair_play_receipts'].map(ballotsFor))).every(n=>n===0),'reset deletes every vote for the day');
  ok((await post('resetVoting',{dayId})).status===400,'voting that has not opened cannot be reset');
  await success('openPoll',{dayId});await success('vote',{dayId,candidates:[red.id,black.id,white.id]});
  ok(await ballotsFor('vote_receipts')===1,'a reset day can be voted on again');
  await success('requestDayDeletion',{dayId});
  ok(!await dayOf(dayId)&&await rowsFor('ballots',dayId)===0&&await rowsFor('vote_receipts',dayId)===0,'the owner alone deletes a played matchday');
  const tight=new Miniflare({...workerOptions,bindings:{...accessBindings,...budget({storage:pngBytes.length+clipBytes.length,classA:4,classB:1})}});
  try{
    const ownerId=await setUp(tight);
    ok((await send(tight,'/api/photo','owner',{photo:new File([Buffer.from('not an image')],'x.png',{type:'image/png'})})).status===400,'invalid upload rejected');
    ok((await send(tight,'/api/photo','intruder',{photo:photoFile()})).status===403,'non-member upload rejected');
    ok((await send(tight,'/api/photo','owner',{photo:photoFile()})).status===200,'photo fits the budget');
    const clip={target:'profile',playerId:ownerId,kind:'Goal'};
    ok((await send(tight,'/api/video','owner',{...clip,video:clipFile()})).status===200,'clip fills storage exactly');
    const full=await send(tight,'/api/video','owner',{...clip,video:clipFile()});
    ok(full.status===503&&/storage is full/i.test(full.error),'upload past the storage quota refused: '+JSON.stringify(full));
    ok(await storedObjects(tight)===2,'refused upload stores nothing');
    const club=await (await tight.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json();
    const [firstClip]=club.players[0].highlights;
    ok((await tight.dispatchFetch(origin+'/api/video?key='+encodeURIComponent(firstClip.key),{method:'DELETE',headers:await headers('owner')})).status===200,'organiser removes clip');
    ok((await send(tight,'/api/video','owner',{...clip,video:clipFile()})).status===200,'removing a clip frees its storage');
    const monthly=await send(tight,'/api/video','owner',{...clip,video:clipFile()});
    ok(monthly.status===503&&/next month/i.test(monthly.error),'upload past the monthly Class A limit refused: '+JSON.stringify(monthly));
    const photoKey=(await (await tight.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json()).players[0].photo;
    const ownerHeaders=await headers('owner');
    const view=()=>tight.dispatchFetch(origin+'/api/photo?key='+encodeURIComponent(photoKey),{headers:ownerHeaders});
    ok((await view()).status===200,'photo view fits the Class B limit');
    ok((await view()).status===503,'view past the monthly Class B limit refused');
    const objectsBeforeRemoval=await storedObjects(tight);
    ok((await tight.dispatchFetch(origin+'/api/photo?player='+encodeURIComponent(ownerId),{method:'DELETE',headers:ownerHeaders})).status===200,'photo removal still works with every monthly R2 budget spent');
    ok(await storedObjects(tight)===objectsBeforeRemoval-1,'removing a photo frees its storage');
  }finally{await tight.dispose()}
  const unbudgeted=new Miniflare({...workerOptions,bindings:accessBindings});
  try{
    await setUp(unbudgeted);
    ok((await send(unbudgeted,'/api/photo','owner',{photo:photoFile()})).status===503,'missing R2 budget configuration fails closed');
    ok(await storedObjects(unbudgeted)===0,'unbudgeted upload stores nothing');
  }finally{await unbudgeted.dispose()}
  // Access sync: inviting a player with an email adds it to the club-members Access group.
  await success('addPlayer',{...fields,name:'Emailed signing',team:'red',email:'signing@example.com'});
  const unsyncedSigning=(await get()).data.players.find(p=>p.name==='Emailed signing');
  const unconfiguredInvite=await post('invite',{playerId:unsyncedSigning.id});
  ok(unconfiguredInvite.status===503&&/Access sync isn't configured/.test(unconfiguredInvite.data.error),'inviting an emailed player without Access config fails loudly: '+JSON.stringify(unconfiguredInvite));
  const manualRules=()=>[{email:{email:'owner@manual.test'}},{email:{email:'admin@manual.test'}},{email_domain:{domain:'partner.test'}}];
  const cfApi={group:null,calls:[],fail:false,onPut:null};
  const groupPath='/client/v4/accounts/test-account/access/groups/test-group';
  async function cloudflareApi(req){
    const url=new URL(req.url);if(url.origin!=='https://api.cloudflare.com')return accessService(req);
    cfApi.calls.push({method:req.method,path:url.pathname,auth:req.headers.get('authorization')});
    const envelope=(result,status=200,errors=[])=>Response.json({success:!errors.length,errors,messages:[],result},{status});
    if(url.pathname!==groupPath)return envelope(null,404,[{code:7003,message:'Could not route'}]);
    if(cfApi.fail)return envelope(null,500,[{code:10000,message:'Internal error'}]);
    if(req.method==='GET')return envelope(cfApi.group);
    if(req.method==='PUT'){const body=await req.json();cfApi.lastPut=body;if(cfApi.onPut)await cfApi.onPut();cfApi.group={...cfApi.group,...body};return envelope(cfApi.group);}
    return envelope(null,405,[{code:10405,message:'Method not allowed'}]);
  }
  const groupEmails=()=>(cfApi.group.include??[]).filter(r=>r.email).map(r=>r.email.email);
  const synced=new Miniflare({...workerOptions,outboundService:cloudflareApi,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7}),CF_ACCOUNT_ID:'test-account',CF_ACCESS_GROUP_ID:'test-group',CF_API_TOKEN:'test-api-token'}});
  try{
    await setUp(synced);
    const read=async(user='owner')=>(await (await synced.dispatchFetch(origin+'/api/club',{headers:await headers(user)})).json());
    async function call(action,body={},user='owner'){const revision=(await read(user)).revision;const r=await synced.dispatchFetch(origin+'/api/club',{method:'POST',headers:await headers(user),body:JSON.stringify({action,revision,...body})});return {status:r.status,data:await r.json()}}
    const resetGroup=(include=manualRules())=>{cfApi.group={id:'test-group',name:'Club members',include,exclude:[{email:{email:'banned@manual.test'}}],require:[],is_default:false,created_at:'2026-09-01T00:00:00Z'};cfApi.calls=[];cfApi.fail=false;cfApi.onPut=null;};
    resetGroup();
    ok((await call('addPlayer',{...fields,name:'Synced signing',team:'red',email:'  New.Player@Example.COM '})).status===200,'admin sets an email on a new placeholder player');
    ok((await call('addPlayer',{...fields,name:'No email',team:'black'})).status===200,'email stays optional');
    ok((await call('addPlayer',{...fields,name:'Bad email',team:'black',email:'not-an-email'})).status===400,'invalid email rejected');
    ok((await call('addPlayer',{...fields,name:'Twin',team:'black',email:'new.player@example.com'})).status===400,'emails are unique across players');
    let club=await read();const syncedPlayer=club.players.find(p=>p.name==='Synced signing'),noEmail=club.players.find(p=>p.name==='No email');
    ok(syncedPlayer.email==='new.player@example.com'&&!syncedPlayer.accessEmail,'email trimmed and lower-cased, not yet in Access');
    ok(cfApi.calls.length===0,'setting an email never calls Cloudflare');
    // A linked non-admin member for the permission checks.
    const memberToken=(await call('invite',{playerId:noEmail.id})).data.invite;
    ok(cfApi.calls.length===0,'inviting a player without an email never calls Cloudflare');
    ok((await call('claim',{token:memberToken},'member')).status===200,'member claims their invite');
    ok((await call('invite',{playerId:syncedPlayer.id},'member')).status===403&&cfApi.calls.length===0,'non-admin invite refused before any Cloudflare call');
    ok((await call('archivePlayer',{playerId:syncedPlayer.id},'member')).status===403&&cfApi.calls.length===0,'non-admin archive refused before any Cloudflare call');
    ok((await call('profile',{...fields,name:'No email',email:'member@example.com'},'member')).status===403,'players cannot set their own email');
    const memberView=JSON.stringify(await read('member'));
    ok(!memberView.includes('"email"')&&!memberView.includes('accessEmail')&&!memberView.includes('new.player@example.com'),'non-admins never see player emails');
    // Invite: the email joins the group; every other rule is kept.
    const invited=await call('invite',{playerId:syncedPlayer.id});
    ok(invited.status===200&&invited.data.access==='added'&&invited.data.invite,'invite adds the email to Access: '+JSON.stringify(invited));
    ok(JSON.stringify(groupEmails())===JSON.stringify(['owner@manual.test','admin@manual.test','new.player@example.com'])&&cfApi.group.include.some(r=>r.email_domain)&&cfApi.group.exclude.length===1&&cfApi.group.name==='Club members','invite keeps manual emails and other rules');
    ok(cfApi.calls.every(c=>c.path===groupPath&&c.auth==='Bearer test-api-token')&&cfApi.calls.map(c=>c.method).join()==='GET,PUT','invite reads then writes the configured group with the API token');
    ok(!('id' in cfApi.lastPut)&&!('created_at' in cfApi.lastPut)&&cfApi.lastPut.is_default===false&&Array.isArray(cfApi.lastPut.require),'PUT sends only the group fields Cloudflare accepts');
    ok((await read()).players.find(p=>p.id===syncedPlayer.id).accessEmail==='new.player@example.com','accessEmail recorded after the group update');
    cfApi.calls=[];
    const again=await call('invite',{playerId:syncedPlayer.id});
    ok(again.status===200&&again.data.invite===invited.data.invite&&again.data.access==='already'&&groupEmails().length===3&&!cfApi.calls.some(c=>c.method==='PUT'),'re-invite is idempotent');
    // Changing the email of an invited, unclaimed player swaps it in Access.
    ok((await call('editPlayer',{...fields,id:syncedPlayer.id,name:'Synced signing',team:'red',email:'Other@Example.com'})).status===200,'admin changes an invited player\'s email');
    ok(JSON.stringify(groupEmails())===JSON.stringify(['owner@manual.test','admin@manual.test','other@example.com']),'email change swaps old for new in Access');
    ok((await read()).players.find(p=>p.id===syncedPlayer.id).accessEmail==='other@example.com','accessEmail follows the swap');
    ok((await call('editPlayer',{...fields,id:noEmail.id,name:'No email',team:'black',email:'claimed@example.com'})).status===400,'email cannot be set on a claimed player');
    // A failed Cloudflare call leaves the club unchanged.
    cfApi.fail=true;const before=(await read()).revision;
    const failed=await call('editPlayer',{...fields,id:syncedPlayer.id,name:'Synced signing',team:'red',email:'third@example.com'});
    ok(failed.status===502&&/Cloudflare Access/.test(failed.data.error)&&(await read()).revision===before,'Cloudflare failure saves nothing: '+JSON.stringify(failed));
    cfApi.fail=false;
    // A save that loses the revision race undoes its group change.
    cfApi.onPut=async()=>{cfApi.onPut=null;await (await synced.getD1Database('DB')).prepare('UPDATE club SET revision=revision+1 WHERE id=1').run();};
    const raced=await call('editPlayer',{...fields,id:syncedPlayer.id,name:'Synced signing',team:'red',email:'third@example.com'});
    ok(raced.status===409&&JSON.stringify(groupEmails())===JSON.stringify(['owner@manual.test','admin@manual.test','other@example.com']),'failed save rolls the Access change back: '+JSON.stringify(raced));
    // Access changes run one at a time: an overlapping one is refused before it touches the group.
    ok((await call('addPlayer',{...fields,name:'Overlap',team:'white',email:'overlap@example.com'})).status===200,'placeholder for the overlap check');
    const overlapPlayer=(await read()).players.find(p=>p.name==='Overlap');
    let overlapping;cfApi.calls=[];
    cfApi.onPut=async()=>{cfApi.onPut=null;const callsBefore=cfApi.calls.length;overlapping=await call('archivePlayer',{playerId:syncedPlayer.id});overlapping.calls=cfApi.calls.length-callsBefore;};
    const first=await call('invite',{playerId:overlapPlayer.id});
    ok(first.status===200&&overlapping.status===409&&/sign-in access/i.test(overlapping.data.error)&&overlapping.calls===0,'overlapping Access change refused without calling Cloudflare: '+JSON.stringify(overlapping));
    ok(groupEmails().includes('overlap@example.com')&&groupEmails().includes('other@example.com'),'the first change is kept');
    ok((await call('archivePlayer',{playerId:overlapPlayer.id})).status===200&&!groupEmails().includes('overlap@example.com'),'the lock is released after each change');
    await (await synced.getD1Database('DB')).prepare('INSERT INTO access_sync_lock (id,token,expires) VALUES (1,?,?)').bind('abandoned',Date.now()-1).run();
    ok((await call('restorePlayer',{playerId:overlapPlayer.id})).status===200,'overlap player restored');
    ok((await call('invite',{playerId:overlapPlayer.id})).status===200&&groupEmails().includes('overlap@example.com'),'an abandoned lock expires');
    ok((await call('archivePlayer',{playerId:overlapPlayer.id})).status===200,'overlap player archived');
    // A removed player can keep their sign-in: the app leaves their Access email alone.
    ok((await call('restorePlayer',{playerId:overlapPlayer.id})).status===200&&(await call('invite',{playerId:overlapPlayer.id})).status===200&&groupEmails().includes('overlap@example.com'),'keep-sign-in fixture: invited again');
    cfApi.calls=[];
    ok((await call('archivePlayer',{playerId:overlapPlayer.id,keepSignIn:true})).status===200&&cfApi.calls.length===0&&groupEmails().includes('overlap@example.com')&&(await read()).players.find(p=>p.id===overlapPlayer.id).accessEmail==='overlap@example.com','a removed player can keep their sign-in');
    ok((await call('restorePlayer',{playerId:overlapPlayer.id})).status===200&&(await call('archivePlayer',{playerId:overlapPlayer.id})).status===200&&!groupEmails().includes('overlap@example.com'),'removing without keeping sign-in still ends it');
    // Archiving removes only the email the app added.
    cfApi.calls=[];
    ok((await call('archivePlayer',{playerId:syncedPlayer.id})).status===200,'admin archives an invited player');
    ok(JSON.stringify(groupEmails())===JSON.stringify(['owner@manual.test','admin@manual.test'])&&cfApi.group.include.some(r=>r.email_domain),'archive removes the player\'s email and keeps the rest');
    ok(!(await read()).players.find(p=>p.id===syncedPlayer.id).accessEmail,'archive clears accessEmail');
    // An email someone added by hand is never claimed or removed by the app.
    ok((await call('addPlayer',{...fields,name:'Manual admin',team:'white',email:'admin@manual.test'})).status===200,'placeholder may use an email already in Access');
    const manualPlayer=(await read()).players.find(p=>p.name==='Manual admin');
    const manualInvite=await call('invite',{playerId:manualPlayer.id});
    ok(manualInvite.status===200&&manualInvite.data.access==='already'&&!(await read()).players.find(p=>p.id===manualPlayer.id).accessEmail,'manual Access email is not recorded as app-managed');
    cfApi.calls=[];
    ok((await call('archivePlayer',{playerId:manualPlayer.id})).status===200&&groupEmails().includes('admin@manual.test')&&cfApi.calls.length===0,'archiving never removes a manually added email');
    // The Zero Trust Free plan has 50 seats.
    resetGroup(Array.from({length:50},(_,i)=>({email:{email:`member${i}@manual.test`}})));
    ok((await call('addPlayer',{...fields,name:'Seat 51',team:'white',email:'seat51@example.com'})).status===200,'placeholder for the 51st seat');
    const seat51=(await read()).players.find(p=>p.name==='Seat 51');
    const full=await call('invite',{playerId:seat51.id});
    ok(full.status===409&&/50/.test(full.data.error)&&groupEmails().length===50&&!cfApi.calls.some(c=>c.method==='PUT'),'51st Access email refused: '+JSON.stringify(full));
    ok(!(await read()).players.find(p=>p.id===seat51.id).accessEmail,'refused invite records nothing');
  }finally{await synced.dispose()}
  // A group id still at its wrangler.jsonc placeholder counts as unconfigured: deploys go ahead, invites with an email fail loudly.
  const placeholderGroup=new Miniflare({...workerOptions,outboundService:cloudflareApi,bindings:{...accessBindings,CF_ACCOUNT_ID:'test-account',CF_ACCESS_GROUP_ID:'REPLACE_WITH_CLUB_MEMBERS_ACCESS_GROUP_ID',CF_API_TOKEN:'test-api-token'}});
  try{
    await setUp(placeholderGroup);
    const call=async(action,body)=>{const revision=(await (await placeholderGroup.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json()).revision;const r=await placeholderGroup.dispatchFetch(origin+'/api/club',{method:'POST',headers:await headers('owner'),body:JSON.stringify({action,revision,...body})});return {status:r.status,data:await r.json()}};
    ok((await call('addPlayer',{...fields,name:'Pending group',team:'red',email:'pending@example.com'})).status===200,'email accepted before Access sync is configured');
    const pending=(await (await placeholderGroup.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json()).players.find(p=>p.name==='Pending group');
    cfApi.calls=[];const refused=await call('invite',{playerId:pending.id});
    ok(refused.status===503&&/Access sync isn't configured/.test(refused.data.error)&&cfApi.calls.length===0,'placeholder group id fails loudly without calling Cloudflare: '+JSON.stringify(refused));
  }finally{await placeholderGroup.dispose()}
  // Daily storage clean-up: the cron removes R2 objects nothing references, keeps
  // referenced and freshly uploaded ones, and retries a delete that failed.
  const storageDir=await mkdtemp(join(tmpdir(),'hrsc-cleanup-'));
  const janitorOptions={...workerOptions,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7})},d1Persist:join(storageDir,'d1'),r2Persist:join(storageDir,'r2')};
  const janitor=new Miniflare(janitorOptions);
  try{
    // Arrange: one stored object of every referenced kind, aged past the grace period, plus orphans a crash could leave
    const ownerId=await setUp(janitor);
    const clubOf=async()=>(await janitor.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json();
    const scheduledDay=await janitor.dispatchFetch(origin+'/api/club',{method:'POST',headers:await headers('owner'),body:JSON.stringify({action:'addDays',revision:(await clubOf()).revision,from:'2026-09-06',start:'07:00',end:'08:30'})});
    const [cleanupDay]=(await scheduledDay.json()).dayIds;
    ok((await send(janitor,'/api/photo','owner',{photo:photoFile()})).status===200,'clean-up fixture: player photo stored');
    ok((await send(janitor,'/api/photo','owner',{target:'team',team:'red',photo:photoFile()})).status===200,'clean-up fixture: team photo stored');
    ok((await send(janitor,'/api/video','owner',{target:'profile',playerId:ownerId,kind:'Goal',video:clipFile()})).status===200,'clean-up fixture: highlight stored');
    ok((await send(janitor,'/api/video','owner',{target:'matchday',dayId:cleanupDay,video:clipFile()})).status===200,'clean-up fixture: matchday clip stored');
    ok((await send(janitor,'/api/board','owner',{action:'createPost',team:'red',body:'Kit photos',images:photoFile()})).status===200,'clean-up fixture: board image stored');
    const boardKey=(await (await janitor.dispatchFetch(origin+'/api/board?team=red',{headers:await headers('owner')})).json()).posts[0].images[0];
    ok((await send(janitor,'/api/chat','owner',{action:'send',team:'red',body:'',image:photoFile()})).status===200,'clean-up fixture: chat photo stored');
    const chatKey=(await (await janitor.dispatchFetch(origin+'/api/chat?team=red',{headers:await headers('owner')})).json()).messages[0].image;
    const fixture=await clubOf(),referenced=[fixture.players[0].photo,fixture.players[0].highlights[0].key,fixture.teams.red.photo,fixture.days[0].videoKey,boardKey,chatKey];
    const ledger=await janitor.getD1Database('DB');
    ok((await ledger.prepare('SELECT count(*) AS n FROM r2_objects WHERE created_at>=unixepoch()-60').first()).n===referenced.length,'uploads record when they were stored');
    await ledger.prepare('UPDATE r2_objects SET created_at=unixepoch()-7200').run();
    const orphans={old:'players/orphan-old',legacy:'videos/orphan-legacy',fresh:'players/orphan-fresh'};
    for(const [key,age] of [[orphans.old,7200],[orphans.legacy,null],[orphans.fresh,60]]){
      await (await janitor.getR2Bucket('BUCKET')).put(key,pngBytes);
      await ledger.prepare('INSERT INTO r2_objects(key,bytes,created_at) VALUES(?1,?2,CASE WHEN ?3 IS NULL THEN NULL ELSE unixepoch()-?3 END)').bind(key,pngBytes.length,age).run();
    }
    const runCron=async()=>{const run=await (await janitor.getWorker()).scheduled({cron:'17 9 * * *'});assert.equal(run.outcome,'ok')};
    const inLedger=async key=>!!(await (await janitor.getD1Database('DB')).prepare('SELECT 1 AS found FROM r2_objects WHERE key=?').bind(key).first());
    const inBucket=async key=>!!(await (await janitor.getR2Bucket('BUCKET')).head(key));
    // Act: a run while R2 deletes fail
    await janitor.setOptions({...janitorOptions,r2Buckets:{}});
    await runCron();
    // Assert: the failed deletes keep their ledger rows, so storage stays counted
    ok(await inLedger(orphans.old)&&await inLedger(orphans.legacy),'failed clean-up delete keeps the ledger row');
    // Act: the next daily run, with R2 reachable again
    await janitor.setOptions(janitorOptions);
    await runCron();
    // Assert
    ok(!await inBucket(orphans.old)&&!await inLedger(orphans.old),'orphaned object and its ledger row removed');
    ok(!await inBucket(orphans.legacy)&&!await inLedger(orphans.legacy),'orphan stored before upload times were recorded is removed');
    ok(await inBucket(orphans.fresh)&&await inLedger(orphans.fresh),'object uploaded within the last hour kept');
    for(const key of referenced)ok(await inBucket(key)&&await inLedger(key),'referenced object kept: '+key.split('/')[0]);
  }finally{await janitor.dispose();await rm(storageDir,{recursive:true,force:true})}
  // Team boards: each team's private discussion, open only to that team's players; admins moderate their own team's board.
  async function clubCall(instance,action,body={},user='owner'){const read=await (await instance.dispatchFetch(origin+'/api/club',{headers:await headers(user)})).json();const r=await instance.dispatchFetch(origin+'/api/club',{method:'POST',headers:await headers(user),body:JSON.stringify({action,revision:read.revision,...body})});const reply=await r.json();assert.equal(r.status,200,action+': '+JSON.stringify(reply));return reply}
  async function linkMember(instance,name,team,user){await clubCall(instance,'addPlayer',{...fields,name,team});const id=(await (await instance.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json()).players.find(p=>p.name===name).id;await clubCall(instance,'claim',{token:(await clubCall(instance,'invite',{playerId:id})).invite},user);return id}
  const boards=new Miniflare({...workerOptions,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7})}});
  try{
    // Arrange: two red players, one black player and one archived white player
    const ownerId=await setUp(boards);
    const redId=await linkMember(boards,'Board red','red','board-red'),red2Id=await linkMember(boards,'Board red two','red','board-red2');
    await linkMember(boards,'Board black','black','board-black');
    await clubCall(boards,'archivePlayer',{playerId:await linkMember(boards,'Board gone','white','board-gone')});
    const readBoard=async(user,team,before)=>{const r=await boards.dispatchFetch(origin+'/api/board?team='+team+(before?'&before='+encodeURIComponent(before):''),{headers:user?await headers(user):{}});return {status:r.status,data:r.status===200?await r.json():null}};
    const boardSend=(user,values)=>send(boards,'/api/board',user,values);
    const boardImage=async(user,key)=>boards.dispatchFetch(origin+'/api/board/image?key='+encodeURIComponent(key),{headers:user?await headers(user):{}});
    const react=(user,targetId,emoji)=>boardSend(user,{action:'react',targetId,emoji});
    const boardDb=await boards.getD1Database('DB'),boardBucket=await boards.getR2Bucket('BUCKET');
    const rows=async table=>(await boardDb.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first('n'));
    const inLedger=async key=>!!(await boardDb.prepare('SELECT 1 AS found FROM r2_objects WHERE key=?').bind(key).first());
    // Privacy
    const created=await boardSend('board-red',{action:'createPost',team:'red',body:'Training moved to 7.\nBring both kits.',images:[photoFile(),photoFile()]});
    ok(created.status===200,'player posts with two photos on their own team board: '+JSON.stringify(created));
    const redBoard=await readBoard('board-red','red'),post=redBoard.data?.posts[0];
    ok(redBoard.status===200&&post.body==='Training moved to 7.\nBring both kits.'&&post.author===redId&&post.team==='red'&&post.images.length===2,'player reads their own team board');
    ok((await readBoard('board-red','black')).status===403,'another team’s board is private');
    ok((await boardSend('board-red',{action:'createPost',team:'black',body:'Hello rivals'})).status===403,'players cannot post on another team’s board');
    ok((await readBoard('owner','red')).status===200&&(await Promise.all(['black','white'].map(t=>readBoard('owner',t)))).every(r=>r.status===403),'an admin reads only their own team’s board');
    ok((await boardSend('owner',{action:'createPost',team:'black',body:'From the owner'})).status===403,'an admin cannot post on another team’s board');
    ok((await readBoard(null,'red')).status===401,'boards need sign-in');
    ok((await readBoard('board-gone','white')).status===403,'archived players lose their board');
    ok((await readBoard('intruder','red')).status===403,'non-members cannot read boards');
    ok((await readBoard('owner','purple')).status===400,'unknown board rejected');
    for(const key of post.images){const r=await boardImage('board-red2',key);ok(r.status===200&&r.headers.get('content-type')==='image/png'&&/^private/.test(r.headers.get('cache-control')),'teammates see post photos privately')}
    ok((await boardImage('board-black',post.images[0])).status===403,'another team’s board photo is private');
    ok((await boardImage(null,post.images[0])).status===401,'board photos need sign-in');
    ok((await boardImage('owner','board/'+crypto.randomUUID())).status===404,'unknown board photo not found');
    // Posting limits: refused before anything is stored
    const objectsBefore=await storedObjects(boards),postsBefore=await rows('board_posts');
    ok((await boardSend('board-red',{action:'createPost',team:'red',body:'Too many',images:Array.from({length:5},photoFile)})).status===400,'a post holds at most four photos');
    ok((await boardSend('board-red',{action:'createPost',team:'red',body:'Not a photo',images:new File([Buffer.from('not an image')],'x.png',{type:'image/png'})})).status===400,'board photos must be images');
    ok((await boardSend('board-red',{action:'createPost',team:'red',body:'   '})).status===400,'a post needs text');
    ok((await boardSend('board-red',{action:'createPost',team:'red',body:'x'.repeat(2001)})).status===400,'posts are capped at 2000 characters');
    ok(await storedObjects(boards)===objectsBefore&&await rows('board_posts')===postsBefore,'refused posts store nothing');
    // The body limit holds while the body is read, so a request that declares no length cannot bypass it.
    const oversized={action:'createPost',team:'red',body:'x'.repeat(9_000_000)};
    async function streamedSend(user,values){const f=new FormData();for(const [k,v] of Object.entries(values))f.append(k,v);const req=new Request(origin+'/api/board',{method:'POST',body:f});const bytes=new Uint8Array(await req.arrayBuffer());
      const body=new ReadableStream({start(controller){for(let i=0;i<bytes.length;i+=65536)controller.enqueue(bytes.slice(i,i+65536));controller.close()}});
      return (await boards.dispatchFetch(req.url,{method:'POST',headers:{Origin:origin,'Cf-Access-Jwt-Assertion':await accessToken(user),'Content-Type':req.headers.get('content-type')},body,duplex:'half'})).status}
    ok(await streamedSend('board-red',oversized)===413,'an oversized board request without a declared length is refused while it is read');
    ok(await rows('board_posts')===postsBefore,'oversized requests store nothing');
    // Comments and reactions
    ok((await boardSend('board-red2',{action:'comment',postId:post.id,body:'On my way',images:photoFile()})).status===200,'teammate comments with a photo');
    let fresh=(await readBoard('board-red','red')).data.posts[0];const comment=fresh.comments[0];
    ok(fresh.comments.length===1&&comment.author===red2Id&&comment.body==='On my way'&&!!comment.image&&(await boardImage('board-red',comment.image)).status===200,'the comment and its photo appear on the post');
    ok((await boardSend('board-red2',{action:'comment',postId:post.id,body:'Two photos',images:[photoFile(),photoFile()]})).status===400,'a comment holds one photo');
    ok((await boardSend('board-red2',{action:'comment',postId:post.id,body:'x'.repeat(1001)})).status===400,'comments are capped at 1000 characters');
    ok((await boardSend('board-black',{action:'comment',postId:post.id,body:'Sneaky'})).status===403,'other teams cannot comment');
    ok((await react('board-red2',post.id,'🔥')).status===200&&(await react('board-red',comment.id,'👏')).status===200,'teammates react to posts and comments');
    fresh=(await readBoard('board-red','red')).data.posts[0];
    ok(JSON.stringify(fresh.reactions)===JSON.stringify({'🔥':[red2Id]})&&JSON.stringify(fresh.comments[0].reactions)===JSON.stringify({'👏':[redId]}),'reactions show who reacted');
    ok((await react('board-red2',post.id,'🔥')).status===200&&!(await readBoard('board-red','red')).data.posts[0].reactions['🔥'],'a second tap removes the reaction');
    ok((await react('board-red2',post.id,'💩')).status===400,'only the fixed reactions are allowed');
    ok((await react('board-black',post.id,'👍')).status===403,'other teams cannot react');
    await react('board-red2',post.id,'👍');
    // Deleting: the author or an admin
    ok((await boardSend('board-red2',{action:'deletePost',postId:post.id})).status===403,'a teammate cannot delete someone else’s post');
    const postKeys=[...post.images,comment.image];
    ok((await boardSend('board-red',{action:'deletePost',postId:post.id})).status===200,'the author deletes their own post');
    ok(!(await readBoard('board-red','red')).data.posts.some(p=>p.id===post.id),'the deleted post leaves the board');
    ok(await rows('board_comments')===0&&await rows('board_reactions')===0&&await rows('board_images')===0,'its comments, reactions and photo records are gone');
    for(const key of postKeys)ok(!(await boardBucket.head(key))&&!await inLedger(key),'its stored photos are deleted');
    const adminLog=async()=>(await (await boards.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json()).log;
    ok((await adminLog()).length===0,'an author deleting their own post is not logged');
    await boardSend('board-red',{action:'createPost',team:'red',body:'Secret team talk'});
    const victim=(await readBoard('owner','red')).data.posts[0];
    ok((await boardSend('owner',{action:'deletePost',postId:victim.id})).status===200,'an admin removes another player’s post');
    let log=await adminLog();
    ok(log.length===1&&log[0].action==='removePost'&&log[0].by===ownerId&&log[0].team==='red'&&log[0].author===redId&&Date.parse(log[0].at)<=Date.now(),'the removal is logged with who, which team, the author and when');
    ok(!JSON.stringify(log).includes('Secret team talk'),'the log never records the post text');
    await boardSend('board-red',{action:'createPost',team:'red',body:'Kit colours?'});
    const thread=(await readBoard('board-red','red')).data.posts[0];
    await boardSend('board-red2',{action:'comment',postId:thread.id,body:'Red, obviously',images:photoFile()});
    await boardSend('board-red',{action:'comment',postId:thread.id,body:'Agreed'});
    const [ownComment,otherComment]=(await readBoard('board-red','red')).data.posts[0].comments;
    ok((await boardSend('board-red',{action:'deleteComment',commentId:ownComment.id})).status===403,'a teammate cannot delete someone else’s comment');
    ok((await boardSend('board-red2',{action:'deleteComment',commentId:ownComment.id})).status===200&&!(await boardBucket.head(ownComment.image))&&await rows('board_images')===0,'the author deletes their own comment and its photo');
    ok((await boardSend('owner',{action:'deleteComment',commentId:otherComment.id})).status===200&&(await readBoard('board-red','red')).data.posts[0].comments.length===0,'an admin removes another player’s comment');
    log=await adminLog();
    ok(log.length===2&&log[0].action==='removeComment'&&log[0].team==='red'&&log[0].author===redId&&!JSON.stringify(log).includes('Agreed'),'comment removal is logged without its text');
    // Paging: newest first, twenty at a time
    for(let i=0;i<21;i++)await boardSend('board-black',{action:'createPost',team:'black',body:'Post '+i});
    const firstPage=(await readBoard('board-black','black')).data,secondPage=(await readBoard('board-black','black',firstPage.next)).data;
    ok((await boardSend('owner',{action:'deletePost',postId:firstPage.posts[0].id})).status===403&&(await readBoard('board-black','black')).data.posts[0].id===firstPage.posts[0].id,'an admin cannot remove posts from another team’s board');
    const paged=[...firstPage.posts,...secondPage.posts].map(p=>p.body);
    ok(firstPage.posts.length===20&&secondPage.posts.length===1&&secondPage.next===null&&new Set(paged).size===21&&firstPage.posts.every((p,i,all)=>!i||all[i-1].createdAt>=p.createdAt),'the feed pages twenty posts at a time, newest first');
  }finally{await boards.dispose()}
  // Board uploads are charged only after sign-in, team access and validation.
  const boardTight=new Miniflare({...workerOptions,bindings:{...accessBindings,...budget({storage:1e9,classA:1,classB:1})}});
  try{
    await setUp(boardTight);await linkMember(boardTight,'Tight black','black','tight-black');
    const used=async column=>(await (await boardTight.getD1Database('DB')).prepare(`SELECT coalesce(sum(${column}),0) AS n FROM r2_usage`).first('n'));
    ok((await send(boardTight,'/api/board','owner',{action:'createPost',team:'red',body:'Bad file',images:new File([Buffer.from('not an image')],'x.png',{type:'image/png'})})).status===400,'invalid board photo rejected');
    ok((await send(boardTight,'/api/board','tight-black',{action:'createPost',team:'red',body:'Wrong board',images:photoFile()})).status===403,'upload to another team’s board refused');
    ok(await used('class_a')===0&&await storedObjects(boardTight)===0,'refused board uploads cost no R2 operation');
    ok((await send(boardTight,'/api/board','owner',{action:'createPost',team:'red',body:'Fits',images:photoFile()})).status===200,'the one budgeted board upload still fits');
    const key=(await (await boardTight.dispatchFetch(origin+'/api/board?team=red',{headers:await headers('owner')})).json()).posts[0].images[0];
    ok((await boardTight.dispatchFetch(origin+'/api/board/image?key='+encodeURIComponent(key),{headers:await headers('tight-black')})).status===403&&await used('class_b')===0,'a refused board photo view costs no R2 operation');
    ok((await boardTight.dispatchFetch(origin+'/api/board/image?key='+encodeURIComponent(key),{headers:await headers('owner')})).status===200,'the one budgeted board photo view still fits');
  }finally{await boardTight.dispose()}
  // Team chat: each team's private conversation, open only to that team's players. Text never touches R2; a pasted photo is stored like a board photo.
  const chats=new Miniflare({...workerOptions,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7})}});
  try{
    const ownerId=await setUp(chats);
    const redId=await linkMember(chats,'Chat red','red','chat-red');
    await linkMember(chats,'Chat red two','red','chat-red2');
    const blackId=await linkMember(chats,'Chat black','black','chat-black');
    await clubCall(chats,'archivePlayer',{playerId:await linkMember(chats,'Chat gone','white','chat-gone')});
    const readChat=async(user,team,query={})=>{const r=await chats.dispatchFetch(origin+'/api/chat?'+new URLSearchParams({team,...query}),{headers:user?await headers(user):{}});return {status:r.status,data:r.status===200?await r.json():null}};
    const chatSend=async(user,body,extra={})=>{const r=await chats.dispatchFetch(origin+'/api/chat',{method:'POST',headers:{...await headers(user),...extra},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
    const say=(user,team,text)=>chatSend(user,{action:'send',team,body:text});
    const chatDb=await chats.getD1Database('DB');
    const messageCount=async()=>(await chatDb.prepare('SELECT COUNT(*) AS n FROM chat_messages').first('n'));
    const r2Used=async()=>(await chatDb.prepare('SELECT coalesce(sum(class_a)+sum(class_b),0) AS n FROM r2_usage').first('n'));
    // Sending and reading
    const sent=await say('chat-red','red','Pitch is booked.\r\nBring water.');
    ok(sent.status===200,'player sends a message to their own team chat: '+JSON.stringify(sent.data));
    const redChat=await readChat('chat-red2','red'),first=redChat.data?.messages[0];
    ok(redChat.status===200&&redChat.data.messages.length===1&&first.body==='Pitch is booked.\nBring water.'&&first.author===redId&&typeof first.createdAt==='number','teammates read the message, with line breaks stored as LF');
    ok((await readChat('chat-red','black')).status===403,'another team’s chat is private');
    ok((await say('chat-red','black','Hello rivals')).status===403,'players cannot write in another team’s chat');
    ok((await readChat('owner','red')).status===200&&(await Promise.all(['black','white'].map(t=>readChat('owner',t)))).every(r=>r.status===403),'an admin reads only their own team’s chat');
    ok((await say('owner','black','From the owner')).status===403,'an admin cannot write in another team’s chat');
    ok((await readChat(null,'red')).status===401,'chat needs sign-in');
    ok((await readChat('chat-gone','white')).status===403,'archived players lose their chat');
    ok((await readChat('intruder','red')).status===403,'non-members cannot read the chat');
    ok((await readChat('owner','purple')).status===400,'unknown chat rejected');
    // Validation: refused messages store nothing
    const countBefore=await messageCount();
    ok((await say('chat-red','red','')).status===400&&(await say('chat-red','red','  \n ')).status===400,'a message needs text');
    ok((await say('chat-red','red','x'.repeat(1001))).status===400,'messages are capped at 1000 characters');
    ok((await chatSend('chat-red',{action:'send',team:'red',body:'Forged'},{Origin:'https://evil.test'})).status===403,'cross-site sends are refused');
    ok((await chatSend('chat-red',{action:'send',team:'red',body:'Plain'},{'Content-Type':'text/plain'})).status===415,'chat takes JSON or a photo form, nothing else');
    ok(await messageCount()===countBefore,'refused messages store nothing');
    ok((await say('chat-red','red','x'.repeat(1000))).status===200,'a 1000-character message fits');
    // Polling: an unchanged chat sends no messages back, and the server sets the pace
    const latest=(await readChat('chat-red','red')).data;
    const unchanged=await readChat('chat-red','red',{version:String(latest.version)});
    ok(unchanged.status===200&&unchanged.data.unchanged===true&&!('messages' in unchanged.data)&&unchanged.data.version===latest.version,'a poll at the current version returns no messages');
    ok(latest.refreshIn===3,'the chat refreshes every 3 seconds right after a message');
    await say('chat-red2','red','On my way');
    const changed=(await readChat('chat-red','red',{version:String(latest.version)})).data;
    ok(!changed.unchanged&&changed.version>latest.version&&changed.messages[0].body==='On my way','a new message changes the version and arrives on the next poll');
    await chatDb.prepare('UPDATE chat_state SET last_message_at=? WHERE team=?').bind(Date.now()-5*60_000,'red').run();
    ok((await readChat('chat-red','red')).data.refreshIn===10,'a chat quiet for five minutes refreshes every 10 seconds');
    await chatDb.prepare('UPDATE chat_state SET last_message_at=? WHERE team=?').bind(Date.now()-60*60_000,'red').run();
    ok((await readChat('chat-red','red')).data.refreshIn===30,'a chat quiet for an hour refreshes every 30 seconds');
    const empty=await readChat('chat-black','black');
    ok(empty.status===200&&empty.data.messages.length===0&&empty.data.version===0&&empty.data.refreshIn===30,'a chat with no messages yet is quiet');
    ok((await readChat('chat-red','red',{version:'abc'})).status===400,'a malformed version is rejected');
    // Deleting: the author or an admin of that team
    const target=changed.messages[0];
    ok((await chatSend('chat-red',{action:'delete',messageId:target.id})).status===403,'a teammate cannot delete someone else’s message');
    ok((await chatSend('chat-red2',{action:'delete',messageId:target.id})).status===200,'the author deletes their own message');
    const afterDelete=(await readChat('chat-red','red',{version:String(changed.version)})).data;
    ok(!afterDelete.unchanged&&!afterDelete.messages.some(m=>m.id===target.id),'the deletion reaches other viewers on their next poll');
    ok((await chatSend('chat-red2',{action:'delete',messageId:target.id})).status===404,'a removed message cannot be deleted again');
    const adminLog=async()=>(await (await chats.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json()).log??[];
    ok((await adminLog()).length===0,'an author deleting their own message is not logged');
    await say('chat-red','red','Secret team talk');
    const victim=(await readChat('owner','red')).data.messages[0];
    ok((await chatSend('owner',{action:'delete',messageId:victim.id})).status===200,'an admin removes another player’s message');
    const log=await adminLog();
    ok(log.length===1&&log[0].action==='removeMessage'&&log[0].by===ownerId&&log[0].team==='red'&&log[0].author===redId,'the removal is logged with who, which team and the author');
    ok(!JSON.stringify(log).includes('Secret team talk'),'the log never records the message text');
    // Admin chat: the owner and admins from every team; nobody else
    await clubCall(chats,'setAdmin',{playerId:blackId,admin:true});
    ok((await say('owner','admins','Who has the bibs?')).status===200,'the owner writes in the admin chat');
    const adminChat=await readChat('chat-black','admins'),bibs=adminChat.data?.messages[0];
    ok(adminChat.status===200&&bibs.body==='Who has the bibs?'&&bibs.author===ownerId,'an admin on another team reads the admin chat');
    ok((await say('chat-black','admins','I do')).status===200,'an admin on another team writes in the admin chat');
    ok((await readChat('chat-red','admins')).status===403&&(await say('chat-red','admins','Let me in')).status===403,'players who are not admins cannot open the admin chat');
    ok((await readChat(null,'admins')).status===401,'the admin chat needs sign-in');
    ok((await chatSend('chat-black',{action:'delete',messageId:bibs.id})).status===403,'in the admin chat, admins delete only their own messages');
    ok((await chatSend('owner',{action:'delete',messageId:bibs.id})).status===200&&!(await readChat('owner','admins')).data.messages.some(m=>m.id===bibs.id),'the author deletes their own admin chat message');
    ok((await adminLog()).length===1,'deleting your own admin chat message is not logged');
    await clubCall(chats,'setAdmin',{playerId:blackId,admin:false});
    ok((await readChat('chat-black','admins')).status===403,'an admin who loses the role loses the admin chat');
    await say('chat-black','black','Black only');
    const blackMessage=(await readChat('chat-black','black')).data.messages[0];
    ok((await chatSend('owner',{action:'delete',messageId:blackMessage.id})).status===403,'an admin cannot remove messages from another team’s chat');
    ok((await chatSend('chat-red',{action:'shout'})).status===400,'unknown chat actions are rejected');
    // Paging: newest first, fifty at a time
    for(let i=0;i<51;i++)await say('chat-black','black','Message '+i);
    const page1=(await readChat('chat-black','black')).data,page2=(await readChat('chat-black','black',{before:page1.next})).data;
    const paged=[...page1.messages,...page2.messages];
    ok(page1.messages.length===50&&page2.messages.length===2&&page2.next===null&&new Set(paged.map(m=>m.id)).size===52&&paged.every((m,i)=>!i||paged[i-1].createdAt>=m.createdAt),'the chat pages fifty messages at a time, newest first');
    ok((await readChat('chat-black','black',{before:'nonsense'})).status===400,'a malformed cursor is rejected');
    // Polling with older pages loaded: the client sends its oldest loaded message, and a changed chat returns that whole window
    const oldestLoaded=paged.at(-1),since=oldestLoaded.createdAt+':'+oldestLoaded.id,removedOld=paged.at(-2);
    ok((await readChat('chat-black','black',{version:String(page2.version),since})).data?.unchanged===true,'an unchanged chat with older pages loaded still sends no messages');
    ok((await chatSend('chat-black',{action:'delete',messageId:removedOld.id})).status===200,'a message on an older page is deleted');
    await say('chat-black','black','After the delete');
    const window=(await readChat('chat-black','black',{version:String(page2.version),since})).data;
    ok(window.messages.length===52&&!window.messages.some(m=>m.id===removedOld.id)&&window.messages[0].body==='After the delete'&&window.messages.at(-1).id===oldestLoaded.id&&window.next===null,'a changed chat returns every loaded message still there, so deletions on older pages disappear');
    const partial=(await readChat('chat-black','black',{since:page1.next})).data;
    ok(partial.messages.at(-1).createdAt+':'+partial.messages.at(-1).id===page1.next&&partial.next===page1.next,'the window says when older messages remain beneath it');
    ok((await readChat('chat-black','black',{since:'nonsense'})).status===400&&(await readChat('chat-black','black',{since,before:since})).status===400,'a malformed or conflicting window is rejected');
    // Photos: a message can carry one photo, sent as a form; text is optional then. Only the chat's members see it.
    ok(await r2Used()===0&&await storedObjects(chats)===0,'text messages never touch R2');
    const chatImage=async(user,key)=>chats.dispatchFetch(origin+'/api/chat/image?key='+encodeURIComponent(key),{headers:user?await headers(user):{}});
    const photoSend=(user,fields)=>send(chats,'/api/chat',user,{action:'send',...fields});
    ok((await photoSend('chat-red',{team:'red',body:'Not a photo',image:new File([Buffer.from('not an image')],'x.png',{type:'image/png'})})).status===400,'a chat photo must be a real image');
    ok((await photoSend('chat-red',{team:'red',body:'Too big',image:new File([new Uint8Array(2*1024*1024+1)],'big.jpg',{type:'image/jpeg'})})).status>=400,'a chat photo is capped at 2 MB');
    ok((await photoSend('chat-red',{team:'black',body:'',image:photoFile()})).status===403,'players cannot send a photo to another team’s chat');
    ok((await photoSend('chat-red',{team:'red',body:'  '})).status===400,'a form message needs text or a photo');
    ok(await r2Used()===0&&await storedObjects(chats)===0,'rejected photos cost no R2 operation');
    ok((await photoSend('chat-red',{team:'red',body:'',image:photoFile()})).status===200,'a player sends a pasted photo with no text');
    ok((await photoSend('chat-red2',{team:'red',body:'Kit for Saturday',image:photoFile()})).status===200,'a player sends a photo with text');
    const [captioned,bare]=(await readChat('chat-red','red')).data.messages;
    ok(bare.body===''&&/^chat\/[a-f0-9-]{36}$/.test(bare.image)&&captioned.body==='Kit for Saturday'&&captioned.image&&!(await readChat('chat-red','red')).data.messages.slice(2).some(m=>m.image),'photo messages carry their image key; text messages carry none');
    const shownPhoto=await chatImage('chat-red2',bare.image);
    ok(shownPhoto.status===200&&shownPhoto.headers.get('content-type')==='image/png'&&/^private/.test(shownPhoto.headers.get('cache-control')),'a teammate sees the chat photo');
    ok((await chatImage('chat-black',bare.image)).status===403,'another team’s chat photo is private');
    ok((await chatImage(null,bare.image)).status===401,'chat photos need sign-in');
    ok((await chatImage('chat-red','chat/'+crypto.randomUUID())).status===404&&(await chatImage('chat-red','board/'+crypto.randomUUID())).status===404,'unknown chat photos are not found');
    ok(await storedObjects(chats)===2,'each chat photo is one stored object');
    ok((await chatSend('chat-red2',{action:'delete',messageId:captioned.id})).status===200&&await storedObjects(chats)===1&&(await chatImage('chat-red',captioned.image)).status===404,'deleting a photo message deletes its photo');
    await chatDb.prepare('UPDATE chat_messages SET created_at=? WHERE id=?').bind(Date.now()-91*86_400_000,bare.id).run();
    // Retention: the daily cron removes messages older than 90 days and tells viewers
    const day=86_400_000;
    await chatDb.prepare('UPDATE chat_messages SET created_at=? WHERE body LIKE ?').bind(Date.now()-91*day,'Pitch is booked.%').run();
    await chatDb.prepare('UPDATE chat_messages SET created_at=? WHERE body=?').bind(Date.now()-89*day,'Message 1').run();
    const versionBeforeCron=(await readChat('chat-red','red')).data.version;
    const run=await (await chats.getWorker()).scheduled({cron:'17 9 * * *'});
    assert.equal(run.outcome,'ok');
    const kept=(await readChat('chat-red','red')).data;
    ok(!kept.messages.some(m=>m.body.startsWith('Pitch is booked'))&&kept.version>versionBeforeCron,'messages older than 90 days are deleted and the version moves');
    ok(!!(await chatDb.prepare('SELECT 1 AS found FROM chat_messages WHERE body=?').bind('Message 1').first()),'messages younger than 90 days are kept');
    ok(await storedObjects(chats)===0&&!(await chatDb.prepare('SELECT 1 AS found FROM r2_objects').first()),'expired photo messages lose their photo too');
  }finally{await chats.dispose()}
  // The installable app: manifest, icons, service worker and offline page ship with the build.
  const manifest=JSON.parse(await readFile('dist/client/manifest.webmanifest','utf8'));
  ok(manifest.name==='HRSC–Prithvi'&&manifest.start_url==='/winterleague'&&manifest.scope==='/'&&manifest.display==='standalone','the manifest launches the Winter league as a standalone app');
  ok(manifest.icons.some(i=>i.sizes==='192x192')&&manifest.icons.some(i=>i.sizes==='512x512'&&i.purpose==='maskable'),'the manifest lists 192 px, 512 px and maskable icons');
  const pngSize=bytes=>bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20);
  for(const icon of manifest.icons)ok(pngSize(await readFile('dist/client'+icon.src))===icon.sizes,'icon '+icon.src+' is '+icon.sizes);
  ok(pngSize(await readFile('dist/client/icons/apple-touch-icon.png'))==='180x180','the apple touch icon is 180 px');
  for(const path of ['/sw.js','/offline.html'])ok((await stat('dist/client'+path)).size>0,'the build ships '+path);
  // Cloudflare serves static .html files without the extension (offline.html at /offline, redirecting the .html
  // address), and a page load cannot be answered with a redirected response, so the worker must cache /offline itself.
  const serviceWorker=await readFile('dist/client/sw.js','utf8');
  ok(serviceWorker.includes("'/offline'")&&!serviceWorker.includes("'/offline.html'"),'the service worker caches the offline page at the address Cloudflare serves it from');
  // Phone notifications: Web Push to the push services, signed with the club's VAPID key and encrypted for each device.
  const subtle=crypto.subtle;
  const vapidPair=await subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const vapid={VAPID_PUBLIC_KEY:b64url(new Uint8Array(await subtle.exportKey('raw',vapidPair.publicKey))),VAPID_PRIVATE_KEY:(await subtle.exportKey('jwk',vapidPair.privateKey)).d};
  // A stand-in browser: its push subscription keys, as PushSubscription.toJSON() gives them.
  async function browserSubscription(endpoint){const keys=await subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),auth=crypto.getRandomValues(new Uint8Array(16));return {json:{endpoint,keys:{p256dh:b64url(new Uint8Array(await subtle.exportKey('raw',keys.publicKey))),auth:b64url(auth)}},keys,auth}}
  const hmac=async(key,bytes)=>new Uint8Array(await subtle.sign('HMAC',await subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']),bytes));
  const joined=(...parts)=>Buffer.concat(parts.map(part=>Buffer.from(part)));
  // Decrypts an aes128gcm push body as the browser would (RFC 8291).
  async function decryptPush(body,device){
    const salt=body.subarray(0,16),idLength=body[20],serverKey=body.subarray(21,21+idLength),ciphertext=body.subarray(21+idLength);
    const deviceKey=new Uint8Array(await subtle.exportKey('raw',device.keys.publicKey));
    const shared=new Uint8Array(await subtle.deriveBits({name:'ECDH',public:await subtle.importKey('raw',serverKey,{name:'ECDH',namedCurve:'P-256'},false,[])},device.keys.privateKey,256));
    const ikm=await hmac(await hmac(device.auth,shared),joined('WebPush: info\0',deviceKey,serverKey,[1])),prk=await hmac(salt,ikm);
    const key=(await hmac(prk,joined('Content-Encoding: aes128gcm\0',[1]))).subarray(0,16),nonce=(await hmac(prk,joined('Content-Encoding: nonce\0',[1]))).subarray(0,12);
    const plain=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv:nonce},await subtle.importKey('raw',key,'AES-GCM',false,['decrypt']),ciphertext));
    let end=plain.length-1;while(plain[end]===0)end--;
    assert.equal(plain[end],2,'the last record ends with the 0x02 delimiter');
    return JSON.parse(Buffer.from(plain.subarray(0,end)).toString());
  }
  async function signedByClub(header,endpoint){
    const match=/^vapid t=([^,]+), k=(.+)$/.exec(header??'');if(!match)return false;
    const [head,claims,signature]=match[1].split('.'),key=await subtle.importKey('raw',Buffer.from(vapid.VAPID_PUBLIC_KEY,'base64url'),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    const body=JSON.parse(Buffer.from(claims,'base64url')),now=Date.now()/1000;
    return match[2]===vapid.VAPID_PUBLIC_KEY&&await subtle.verify({name:'ECDSA',hash:'SHA-256'},key,Buffer.from(signature,'base64url'),Buffer.from(head+'.'+claims))&&body.aud===new URL(endpoint).origin&&body.sub==='https://prithvifc.ca'&&body.exp>now&&body.exp<=now+86400;
  }
  // The push service: records every push; an endpoint ending in /gone answers 410 like an expired subscription.
  const pushed=[];
  const pushService=async req=>{const url=new URL(req.url);if(url.hostname!=='fcm.googleapis.com')return accessService(req);pushed.push({endpoint:req.url,headers:Object.fromEntries(req.headers),body:Buffer.from(await req.arrayBuffer())});return new Response(null,{status:url.pathname.endsWith('/gone')?410:201})};
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const settle=async count=>{for(let i=0;i<60&&pushed.length<count;i++)await pause(50);await pause(200)};
  const fcm=id=>'https://fcm.googleapis.com/fcm/send/'+id;
  const pushes=new Miniflare({...workerOptions,outboundService:pushService,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7}),...vapid}});
  try{
    await setUp(pushes);
    const redId=await linkMember(pushes,'Push red','red','push-red'),red2Id=await linkMember(pushes,'Push red two','red','push-red2'),blackId=await linkMember(pushes,'Push black','black','push-black');
    const pushApi=async(user,body,extra={})=>{const r=await pushes.dispatchFetch(origin+'/api/push',{method:'POST',headers:{...await headers(user),...extra},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
    const pushStatus=async(user,endpoint)=>{const r=await pushes.dispatchFetch(origin+'/api/push?endpoint='+encodeURIComponent(endpoint),{headers:await headers(user)});return {status:r.status,data:await r.json()}};
    const chatSay=async(user,team,body)=>(await pushes.dispatchFetch(origin+'/api/chat',{method:'POST',headers:await headers(user),body:JSON.stringify({action:'send',team,body})})).status;
    const pushDb=await pushes.getD1Database('DB');
    const rows=async()=>(await pushDb.prepare('SELECT player,endpoint FROM push_subscriptions').all()).results;
    const quiet=team=>pushDb.prepare('UPDATE chat_state SET last_message_at=? WHERE team=?').bind(Date.now()-6*60_000,team).run();
    const device={};for(const [user,id] of [['owner','owner'],['push-red','red'],['push-red2','red2'],['push-black','black']])device[user]=await browserSubscription(fcm(id));
    // Turning notifications on
    for(const user of Object.keys(device))ok((await pushApi(user,{action:'subscribe',subscription:device[user].json})).status===200,'a player turns on notifications: '+user);
    const status=await pushStatus('push-red2',device['push-red2'].json.endpoint);
    ok(status.status===200&&status.data.enabled===true&&status.data.thisDevice===true,'the status says notifications are on for this device');
    ok((await pushApi(null,{action:'subscribe',subscription:device.owner.json})).status===401,'notifications need sign-in');
    ok((await pushApi('intruder',{action:'subscribe',subscription:device.owner.json})).status===403,'non-members cannot turn on notifications');
    ok((await pushApi('push-red',{action:'subscribe',subscription:device['push-red'].json},{Origin:'https://evil.test'})).status===403,'cross-site subscriptions are refused');
    for(const endpoint of ['http://fcm.googleapis.com/fcm/send/x','https://evil.test/push','https://fcm.googleapis.com.evil.test/x','https://169.254.169.254/latest'])
      ok((await pushApi('push-red',{action:'subscribe',subscription:{...device['push-red'].json,endpoint}})).status===400,'only known push services are accepted: '+endpoint);
    ok((await pushApi('push-red',{action:'subscribe',subscription:{...device['push-red'].json,keys:{p256dh:'abc',auth:'abc'}}})).status===400,'subscription keys must be valid');
    ok((await rows()).length===4&&(await rows()).find(r=>r.player===redId).endpoint===fcm('red'),'refused subscriptions change nothing');
    // One device per player
    const laptop=await browserSubscription(fcm('red2-laptop'));
    ok((await pushApi('push-red2',{action:'subscribe',subscription:laptop.json})).status===200,'a player turns on notifications on a second device');
    const red2Rows=(await rows()).filter(r=>r.player===red2Id);
    ok(red2Rows.length===1&&red2Rows[0].endpoint===laptop.json.endpoint,'the second device replaces the first');
    const elsewhere=(await pushStatus('push-red2',device['push-red2'].json.endpoint)).data;
    ok(elsewhere.enabled===true&&elsewhere.thisDevice===false,'the first device sees notifications are on elsewhere');
    device['push-red2']=laptop;
    // A quiet team chat wakes up: each subscribed teammate gets one generic notification
    const teamName=(await (await pushes.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json()).teams.red.name;
    ok(await chatSay('push-red','red','Pitch booked for 7')===200,'a player writes in a quiet team chat');
    await settle(2);
    const firstWave=pushed.splice(0);
    ok(firstWave.map(p=>p.endpoint).sort().join()===[fcm('owner'),fcm('red2-laptop')].sort().join(),'teammates with notifications on are told, not the sender or other teams: '+firstWave.map(p=>p.endpoint));
    for(const p of firstWave){
      const owner=Object.values(device).find(d=>d.json.endpoint===p.endpoint),note=await decryptPush(p.body,owner);
      ok(JSON.stringify(note)===JSON.stringify({title:'HRSC–Prithvi',body:'New message in '+teamName+' chat',tag:'chat-red',url:'/winterleague?view=teams&tab=chat&team=red'}),'the notification names only the chat: '+JSON.stringify(note));
      ok(p.headers['content-encoding']==='aes128gcm'&&Number(p.headers.ttl)>0,'pushes are aes128gcm-encrypted with a time to live');
      ok(await signedByClub(p.headers.authorization,p.endpoint),'pushes are signed with the club’s VAPID key');
    }
    // Once per burst
    ok(await chatSay('push-red2','red','On my way')===200,'a reply in the ongoing conversation');
    await pause(500);
    ok(pushed.length===0,'messages in an ongoing conversation do not notify again');
    await quiet('red');
    ok(await chatSay('owner','red','Anyone there?')===200,'a message after five quiet minutes');
    await settle(2);
    ok(pushed.splice(0).map(p=>p.endpoint).sort().join()===[fcm('red'),fcm('red2-laptop')].sort().join(),'a chat quiet for five minutes notifies again');
    // Admin chat: admins only
    await clubCall(pushes,'setAdmin',{playerId:blackId,admin:true});
    ok(await chatSay('push-black','admins','Who has the bibs?')===200,'an admin writes in the admin chat');
    await settle(1);
    const adminWave=pushed.splice(0);
    ok(adminWave.length===1&&adminWave[0].endpoint===fcm('owner'),'the admin chat notifies the other admins only: '+adminWave.map(p=>p.endpoint));
    const adminNote=await decryptPush(adminWave[0].body,device.owner);
    ok(adminNote.title==='HRSC–Prithvi'&&adminNote.body==='New message in Admin chat'&&adminNote.tag==='chat-admins'&&adminNote.url==='/winterleague?view=profile&tab=admin','the admin chat notification opens Club admin');
    // A subscription the push service reports gone is removed
    const gone=await browserSubscription(fcm('gone'));
    ok((await pushApi('push-red',{action:'subscribe',subscription:gone.json})).status===200,'a device that later expires');
    await quiet('red');
    await chatSay('owner','red','Still on?');
    await settle(2);pushed.splice(0);
    ok(!(await rows()).some(r=>r.player===redId),'a subscription answered with 410 Gone is deleted');
    // Turning notifications off
    ok((await pushApi('push-red2',{action:'unsubscribe'})).status===200&&!(await rows()).some(r=>r.player===red2Id),'a player turns notifications off');
    ok((await pushStatus('push-red2',laptop.json.endpoint)).data.enabled===false,'the status says notifications are off');
  }finally{await pushes.dispose()}
  // Without the VAPID keys, notifications fail closed and chat still works.
  const unkeyed=new Miniflare({...workerOptions,outboundService:pushService,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7})}});
  try{
    await setUp(unkeyed);
    const refusedSubscribe=await unkeyed.dispatchFetch(origin+'/api/push',{method:'POST',headers:await headers('owner'),body:JSON.stringify({action:'subscribe',subscription:(await browserSubscription(fcm('unkeyed'))).json})});
    ok(refusedSubscribe.status===503,'notifications cannot be turned on until the keys are set');
    ok((await unkeyed.dispatchFetch(origin+'/api/chat',{method:'POST',headers:await headers('owner'),body:JSON.stringify({action:'send',team:'red',body:'Hello'})})).status===200,'chat still works without the keys');
  }finally{await unkeyed.dispose()}
  // Team formations: private to the team's own players, admins included only for their own team; the last save wins.
  const formations=new Miniflare({...workerOptions,bindings:{...accessBindings,...budget({storage:1e9,classA:1e6,classB:1e7})}});
  try{
    // Arrange: two red players, one black player, a white admin and an archived red player
    await setUp(formations);
    const redId=await linkMember(formations,'Form red','red','form-red'),red2Id=await linkMember(formations,'Form red two','red','form-red2');
    const blackId=await linkMember(formations,'Form black','black','form-black');
    await clubCall(formations,'setAdmin',{playerId:await linkMember(formations,'Form white','white','form-white'),admin:true});
    const goneId=await linkMember(formations,'Form gone','red','form-gone');await clubCall(formations,'archivePlayer',{playerId:goneId});
    const readFormations=async(user,team)=>{const r=await formations.dispatchFetch(origin+'/api/formation?team='+team,{headers:user?await headers(user):{}});return {status:r.status,data:await r.json()}};
    const formationSend=async(user,body,extra={})=>{const r=await formations.dispatchFetch(origin+'/api/formation',{method:'POST',headers:{...await headers(user),...extra},body:JSON.stringify(body)});return {status:r.status,data:await r.json()}};
    const slot=(id,who,x=0.5,y=0.5)=>({id,playerId:null,label:null,x,y,...who});
    const formationRows=async()=>(await (await formations.getD1Database('DB')).prepare('SELECT COUNT(*) AS n FROM formations').first('n'));
    // Act and assert: a team player creates, saves, reads back and deletes a formation
    const created=await formationSend('form-red',{action:'create',team:'red',name:'  Sunday 2-3-1  ',slots:[slot('a',{playerId:redId},0.12345,0.9),slot('b',{label:' Guest '},0.5,0.25)]});
    ok(created.status===200&&typeof created.data.id==='string','a team player creates a formation: '+JSON.stringify(created));
    let listed=await readFormations('form-red2','red'),saved=listed.data.formations?.[0];
    ok(listed.status===200&&listed.data.formations.length===1&&saved.id===created.data.id&&saved.name==='Sunday 2-3-1'&&saved.updatedBy===redId,'a teammate reads the formation');
    ok(JSON.stringify(saved.slots)===JSON.stringify([{id:'a',playerId:redId,label:null,x:0.123,y:0.9,attack:null,defend:null},{id:'b',playerId:null,label:'Guest',x:0.5,y:0.25,attack:null,defend:null}]),'slots come back trimmed, rounded and in order: '+JSON.stringify(saved.slots));
    const moved=await formationSend('form-red2',{action:'save',id:saved.id,name:'Sunday press',slots:[slot('a',{playerId:redId},0.2,0.8),slot('c',{playerId:red2Id},0.7,0.3)]});
    ok(moved.status===200,'a teammate saves changes: '+JSON.stringify(moved));
    for(let read=0;read<2;read++){saved=(await readFormations('form-red','red')).data.formations[0];
      ok(saved.name==='Sunday press'&&saved.updatedBy===red2Id&&saved.slots.length===2&&saved.slots[1].playerId===red2Id&&saved.slots[0].x===0.2,'the saved formation persists across reads')}
    ok((await formationSend('form-red',{action:'delete',id:saved.id})).status===200&&(await readFormations('form-red','red')).data.formations.length===0,'a team player deletes a formation');
    // Who can read and edit
    const redPlan=(await formationSend('form-red',{action:'create',team:'red',name:'Red plan'})).data.id;
    ok((await readFormations('form-black','red')).status===403,'another team’s formations are private');
    ok((await formationSend('form-black',{action:'save',id:redPlan,name:'Hijack',slots:[]})).status===403&&(await formationSend('form-black',{action:'create',team:'red',name:'Hijack'})).status===403&&(await formationSend('form-black',{action:'delete',id:redPlan})).status===403,'players cannot change another team’s formations');
    ok((await readFormations('form-white','white')).status===200&&(await Promise.all(['red','black'].map(t=>readFormations('form-white',t)))).every(r=>r.status===403),'an admin reads only their own team’s formations');
    ok((await formationSend('form-white',{action:'save',id:redPlan,name:'Admin plan',slots:[slot('a',{playerId:redId})]})).status===403&&(await readFormations('form-red','red')).data.formations[0].name==='Red plan','an admin cannot save another team’s formation');
    ok((await formationSend('owner',{action:'create',team:'black',name:'Owner plan',slots:[slot('a',{playerId:blackId})]})).status===403,'the owner cannot create a formation for another team');
    ok((await formationSend('owner',{action:'create',team:'red',name:'Owner plan',slots:[slot('a',{playerId:redId})]})).status===200,'the owner edits their own team’s formations');
    ok((await readFormations(null,'red')).status===401&&(await formationSend(null,{action:'create',team:'red',name:'Anon'})).status===401,'formations need sign-in');
    ok((await readFormations('form-gone','red')).status===403&&(await formationSend('form-gone',{action:'create',team:'red',name:'Gone'})).status===403,'archived players lose their team’s formations');
    ok((await readFormations('intruder','red')).status===403,'non-members cannot read formations');
    ok((await readFormations('owner','purple')).status===400,'unknown team rejected');
    ok((await formationSend('form-red',{action:'create',team:'red',name:'Cross-site'},{Origin:'https://evil.test'})).status===403,'formation changes must come from the club website');
    ok((await formationSend('form-red',{action:'save',id:crypto.randomUUID(),name:'Missing',slots:[]})).status===404,'saving a deleted formation is refused');
    // Validation: every refused save leaves the stored formation unchanged
    const refused=async(slots,why,name='Valid name')=>{const r=await formationSend('form-red',{action:'save',id:redPlan,name,slots});ok(r.status===400,why+': '+JSON.stringify(r))};
    await refused(Array.from({length:12},(_,i)=>slot('s'+i,{label:'P'+i})),'a formation holds at most 11 players');
    for(const [x,y] of [[1.5,0.5],[0.5,-0.1],['0.5',0.5],[null,0.5],[0.5,undefined]])await refused([{id:'a',playerId:null,label:'Guest',x,y}],'positions must be numbers on the pitch: '+x+','+y);
    await refused([slot('a',{playerId:blackId})],'a player from another team');
    await refused([slot('a',{playerId:redId}),slot('b',{playerId:redId})],'the same player twice');
    await refused([slot('a',{playerId:goneId})],'an archived player cannot be added');
    await refused([slot('a',{label:'   '})],'an empty placeholder name');
    await refused([slot('a',{label:'x'.repeat(31)})],'a placeholder name over 30 characters');
    await refused([slot('a',{playerId:redId,label:'Both'})],'a slot is a squad player or a placeholder, not both');
    await refused([slot('a',{label:'One'}),slot('a',{label:'Two'})],'slot ids are unique');
    await refused([],'an empty name','   ');
    await refused([],'a name over 40 characters','x'.repeat(41));
    ok((await readFormations('form-red','red')).data.formations.find(f=>f.id===redPlan).name==='Red plan','refused saves change nothing');
    for(let i=(await readFormations('form-red','red')).data.formations.length;i<10;i++)ok((await formationSend('form-red',{action:'create',team:'red',name:'Plan '+i})).status===200,'formation '+(i+1)+' fits');
    const before=await formationRows();
    ok((await formationSend('form-red',{action:'create',team:'red',name:'Eleventh'})).status===400&&await formationRows()===before,'a team keeps at most 10 formations');
    // A player who leaves the team stays in the stored formation, shown as a former player, until someone edits that slot
    await formationSend('form-red',{action:'save',id:redPlan,name:'With teammate',slots:[slot('a',{playerId:redId}),slot('b',{playerId:red2Id},0.3,0.3)]});
    await clubCall(formations,'archivePlayer',{playerId:red2Id});
    const kept=(await readFormations('form-red','red')).data.formations.find(f=>f.id===redPlan).slots;
    ok(kept.length===2&&kept[1].playerId===red2Id&&kept[1].former===true&&!kept[0].former,'an archived player reads back as a former player: '+JSON.stringify(kept));
    ok((await formationSend('form-red',{action:'save',id:redPlan,name:'Moved',slots:[slot('a',{playerId:redId},0.4,0.4),slot('b',{playerId:red2Id},0.6,0.6)]})).status===200,'a formation keeping its former player can still be saved');
    await refused([slot('a',{playerId:redId}),slot('b',{playerId:red2Id}),slot('c',{playerId:goneId})],'a former player not already in the formation cannot be added');
    // Movement arrows: each slot may carry an attacking and a defensive arrowhead, stored with the formation
    const runs=await formationSend('form-red',{action:'save',id:redPlan,name:'Runs',slots:[slot('a',{playerId:redId,attack:{x:0.31234,y:0.1},defend:null},0.4,0.6),slot('d',{label:'Guest',defend:{x:1,y:0}},0.5,0.5)]});
    ok(runs.status===200,'arrows save with the formation: '+JSON.stringify(runs));
    let ran=(await readFormations('form-red','red')).data.formations.find(f=>f.id===redPlan).slots;
    ok(JSON.stringify(ran[0].attack)==='{"x":0.312,"y":0.1}'&&ran[0].defend===null&&ran[1].attack===null&&JSON.stringify(ran[1].defend)==='{"x":1,"y":0}','arrows read back rounded, and a missing arrow reads as none: '+JSON.stringify(ran));
    await formationSend('form-red',{action:'save',id:redPlan,name:'Runs',slots:[slot('a',{playerId:redId,attack:ran[0].attack,defend:{x:0.5,y:0.9}},0.7,0.2),ran[1]]});
    ran=(await readFormations('form-red','red')).data.formations.find(f=>f.id===redPlan).slots;
    ok(ran[0].x===0.7&&ran[0].y===0.2&&JSON.stringify(ran[0].attack)==='{"x":0.312,"y":0.1}'&&JSON.stringify(ran[0].defend)==='{"x":0.5,"y":0.9}','arrowheads stay put when their player is moved and saved: '+JSON.stringify(ran));
    for(const bad of [{x:1.5,y:0.5},{x:0.5,y:-0.01},{x:'0.5',y:0.5},{x:0.5},{x:null,y:0.5},[0.5,0.5],'up',0.5,true])await refused([slot('a',{playerId:redId,attack:bad})],'attacking arrowheads must be on the pitch: '+JSON.stringify(bad));
    await refused([slot('a',{label:'Guest',defend:{x:0.5,y:2}})],'defensive arrowheads must be on the pitch');
    ok((await readFormations('form-red','red')).data.formations.find(f=>f.id===redPlan).slots[0].x===0.7,'refused arrows change nothing');
    // A formation saved before arrows existed still reads, with no arrows
    await (await formations.getD1Database('DB')).prepare('UPDATE formations SET slots=? WHERE id=?').bind(JSON.stringify([{id:'old',playerId:redId,label:null,x:0.5,y:0.9}]),redPlan).run();
    const legacy=await readFormations('form-red','red'),legacySlots=legacy.data.formations?.find(f=>f.id===redPlan)?.slots;
    ok(legacy.status===200&&legacySlots.length===1&&legacySlots[0].x===0.5&&legacySlots[0].attack===null&&legacySlots[0].defend===null,'a formation saved before arrows reads with none: '+JSON.stringify(legacySlots));
    // The largest valid formation: eleven placeholders with the longest names and both arrows
    const widest=Array.from({length:11},()=>({...slot(crypto.randomUUID(),{label:'漢'.repeat(30)}),x:0.123,y:0.456,attack:{x:0.111,y:0.222},defend:{x:0.333,y:0.444}}));
    const savedWidest=await formationSend('form-red',{action:'save',id:redPlan,name:'漢'.repeat(40),slots:widest});
    ok(savedWidest.status===200,'eleven players with the longest names and both arrows fit in one save: '+JSON.stringify(savedWidest));
  }finally{await formations.dispose()}
  // Data migrations upgrade a club saved before them.
  const oldClub=new Miniflare({...workerOptions,bindings:accessBindings});
  try{
    await migrate(oldClub,f=>f<'0004');
    await (await oldClub.getD1Database('DB')).prepare('INSERT INTO club (id,revision,data) VALUES (1,0,?)').bind(JSON.stringify({adminId:'owner',players:[{id:'legacy-owner',name:'Organiser',team:'red',userId:'owner',age:null,height:null,district:null,position:'All-rounder',photo:null},{id:'legacy-aged',name:'Aged player',team:'black',userId:'aged-user',age:31,height:null,district:null,position:'Forward',tier:2,scoringPosition:'Defender',photo:null}],days:[{id:'legacy-day',date:'2026-09-06',roster:[{id:'legacy-owner',team:'red'}],opening:['red','black'],firstExit:'red',rounds:[],poll:'ready'},...['open','closed'].map((poll,i)=>({id:'legacy-'+poll,date:'2026-09-1'+i,roster:[{id:'legacy-owner',team:'red'},{id:'legacy-aged',team:'black'}],opening:['red','black'],firstExit:'red',rounds:[],poll}))]})).run();
    await migrate(oldClub,f=>f>='0004');
    const view=await (await oldClub.dispatchFetch(origin+'/api/club',{headers:await headers('owner')})).json();
    ok(view.isOwner&&view.isAdmin&&view.owner==='legacy-owner'&&Array.isArray(view.admins)&&view.admins.length===0,'oldClub club gains an empty admin list');
    const added=await oldClub.dispatchFetch(origin+'/api/club',{method:'POST',headers:await headers('owner'),body:JSON.stringify({action:'addPlayer',revision:view.revision,...fields,name:'New signing',team:'black'})});
    ok(added.status===200,'owner keeps admin rights after migration');
    ok(JSON.stringify(view.teams)===JSON.stringify(model.DEFAULT_TEAMS),'legacy club gains the default team details');
    ok(view.days[0].start==='07:00'&&view.days[0].end==='08:30'&&model.isReady(view.days[0]),'legacy match days keep their 7:00–8:30 slot and setup');
    ok(view.players.length===2&&view.players.every(p=>!('age' in p))&&view.players.find(p=>p.id==='legacy-aged').name==='Aged player','ages are cleared from every player by the birth-month migration');
    ok(JSON.stringify(view.days.find(d=>d.id==='legacy-closed').scoring)==='{"legacy-owner":{"position":"Midfielder","tier":3},"legacy-aged":{"position":"Defender","tier":2}}','a matchday closed before scoring was frozen keeps each attending player\'s current position and tier, with unset ones at their defaults');
    ok(view.days.filter(d=>d.id!=='legacy-closed').every(d=>!('scoring' in d)),'matchdays whose voting has not closed are not frozen');
    const legacyPlayerView=await (await oldClub.dispatchFetch(origin+'/api/club',{headers:await headers('aged-user')})).json();
    ok(legacyPlayerView.days.length===3&&legacyPlayerView.days.every(d=>!('scoring' in d)),'players never receive a matchday\'s frozen positions and tiers');
  }finally{await oldClub.dispose()}
  // Leagues: the owner ends the current league and starts the next, reshuffling every active player in one save.
  const beforeLeague=(await get()).data,activeIds=beforeLeague.players.filter(p=>p.active!==false).map(p=>p.id);
  const reshuffle=Object.fromEntries(activeIds.map((pid,i)=>[pid,['red','black','white'][i%3]]));
  const newLeague={name:'League 2',previousName:'League 1',start:'2099-01-04',teams:reshuffle};
  ok((beforeLeague.leagues??[]).length===0,'a club starts with no leagues stored');
  ok((await post('startLeague',newLeague,'black-user')).status===403,'only the owner can start a league');
  ok((await post('startLeague',{...newLeague,previousName:undefined})).status===400,'the first new league names the one that is ending');
  ok((await post('startLeague',{...newLeague,start:'2020-01-05'})).status===400,'a league cannot start before a matchday that is set up');
  ok((await post('startLeague',{...newLeague,teams:Object.fromEntries(activeIds.slice(1).map(pid=>[pid,reshuffle[pid]]))})).status===400,'every active player needs a team');
  ok((await post('startLeague',{...newLeague,teams:Object.fromEntries(activeIds.map(pid=>[pid,'red']))})).status===400,'every team needs a player');
  await success('setCaptain',{team:reshuffle[owner.id],playerId:owner.id});
  await success('startLeague',newLeague);
  const afterLeague=(await get('black-user')).data;
  ok(afterLeague.leagues.length===2&&afterLeague.leagues[0].name==='League 1'&&afterLeague.leagues[1].name==='League 2'&&afterLeague.leagues[1].start==='2099-01-04','both leagues are stored, oldest first');
  ok(JSON.stringify(Object.keys(afterLeague.leagues[0].teams.red).sort())===JSON.stringify(['color','letter','motto','name'])&&afterLeague.leagues[0].teams.black.name===beforeLeague.teams.black.name&&!afterLeague.leagues[1].teams,'the ending league keeps a copy of its team names, without photos or captains');
  ok(afterLeague.players.filter(p=>activeIds.includes(p.id)).every(p=>p.team===reshuffle[p.id]&&!p.loan),'every active player is on their new team');
  ok(['red','black','white'].every(t=>!afterLeague.teams[t].captain),'starting a league clears the captaincies');
  ok(JSON.stringify(afterLeague.days)===JSON.stringify((await get('black-user')).data.days)&&afterLeague.days.length===beforeLeague.days.length,'past matchdays are untouched');
  ok((await get()).data.log[0].action==='startLeague'&&(await get()).data.log[0].league==='League 2','starting a league is in the edit log');
  ok((await post('startLeague',{...newLeague,name:'League 3'})).status===400,'the next league must start after the current one');
  console.log(JSON.stringify({passed:checks,productionDataTouched:false}));
}finally{await mf.dispose()}
