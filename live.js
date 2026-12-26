const fs = require('fs');
const ID = 126781, NOW = 2026;
const { ESPN_S2, SWID } = process.env;
(async () => {
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${NOW}/segments/0/leagues/${ID}?view=mTeam&view=mMatchupScore&view=mMatchup&view=mSettings&view=mStatus`;
  const r = await fetch(url, { headers: { Cookie: `espn_s2=${ESPN_S2}; SWID=${SWID}` } });
  if (!r.ok) throw new Error('ESPN answered ' + r.status);
  const d = await r.json();
  const names = {};
  (d.members || []).forEach(m => names[m.id] = m.firstName ? `${m.firstName} ${(m.lastName || '')[0] || ''}`.trim() : m.displayName);
  const teams = {};
  d.teams.forEach(t => teams[t.id] = { name: t.name || `${t.location} ${t.nickname}`, manager: names[t.primaryOwner || (t.owners || [])[0]] || 'Unknown' });
  const s = d.settings.scheduleSettings;
  const out = {
    week: d.status.currentMatchupPeriod, weeks: s.matchupPeriodCount, spots: s.playoffTeamCount, teams,
    games: d.schedule.filter(g => g.home && g.away).map(g => [g.matchupPeriodId, g.home.teamId, g.home.totalPointsLive ?? g.home.totalPoints, g.away.teamId, g.away.totalPointsLive ?? g.away.totalPoints, g.winner !== 'UNDECIDED'])
  };
  const old = fs.existsSync('now.json') ? JSON.parse(fs.readFileSync('now.json', 'utf8')) : {};
  delete old.updated;
  if (JSON.stringify(old) !== JSON.stringify(out)) fs.writeFileSync('now.json', JSON.stringify({ ...out, updated: new Date().toISOString() }));
})().catch(e => { console.error(e.message); process.exit(1); });
