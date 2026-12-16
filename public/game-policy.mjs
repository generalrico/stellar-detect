// Canonical game policy. The backend imports the same thresholds as the UI.
export const GAME_POLICY=Object.freeze({dailyTickets:3,dailyQuestions:3,dailyAttempts:1,dailyHints:1,dispatchPointsPerCorrect:100,resetZone:'UTC',labRuns:3});
export const RANKS=Object.freeze([
 {min:0,name:'Cadet',insignia:'I'},
 {min:300,name:'Field Detective',insignia:'II'},
 {min:1100,name:'Ledger Analyst',insignia:'III'},
 {min:2700,name:'Forensic Specialist',insignia:'IV'},
 {min:5500,name:'Orbit Commander',insignia:'V'}
].map(Object.freeze));
export const utcDay=(date=new Date())=>date.toISOString().slice(0,10);
export const nextDay=(day)=>utcDay(new Date(Date.parse(day+'T00:00:00Z')+86400000));
