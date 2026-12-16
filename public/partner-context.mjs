// Only non-evidence context enters the assistant. No hashes, choices, case answers or private operator credentials.
const state=new Map();
export function publishPartnerContext(section,details){state.set(section,{...(state.get(section)??{}),...details});if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('orbit:partner-context',{detail:section}));}
export const getPartnerContext=section=>state.get(section)??{};
export const stationNames={campaign:'Campaign practice',career:'Investigator record',daily:'Field Test · Daily Dispatch',squad:'Leaderboard',operation:'Special operations',lab:'Judge case lab',director:'Bureau Control'};
export const stationLinks={campaign:'#workspace',career:'#career',daily:'#daily',squad:'#squads',operation:'#operations',lab:'#case-lab',director:'#director'};
