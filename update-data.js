const fs = require('fs');
const { ESPN_S2, SWID } = process.env;
(async () => {
  if (!ESPN_S2 || !SWID) throw new Error('Add the ESPN_S2 and SWID secrets in GitHub');
  const ID = 126781, NOW = 2026;
  const BASE = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
  async function get(year, views, extra = '', filter) {
    const q = views.map(v => 'view=' + v).join('&') + extra;
    const opt = { headers: { Cookie: `espn_s2=${ESPN_S2}; SWID=${SWID}`, ...(filter && { 'X-Fantasy-Filter': JSON.stringify(filter) }) } };
    let r = await fetch(`${BASE}/seasons/${year}/segments/0/leagues/${ID}?${q}`, opt);
    if (!r.ok) r = await fetch(`${BASE}/leagueHistory/${ID}?seasonId=${year}&${q}`, opt);
    if (!r.ok) throw new Error(year + ': ' + r.status);
    const j = await r.json(); return Array.isArray(j) ? j[0] : j;
  }
  const first = await get(NOW, ['mStatus']);
  const years = [...(first.status.previousSeasons || []), NOW].sort();
  const out = { league: '', seasons: [], starts: [] };
  const missed = [];
  for (const y of years) {
    console.log('Reading ' + y);
    try {
      const d = await get(y, ['mTeam', 'mSettings', 'mMatchupScore', 'mDraftDetail', 'mStatus']);
      out.league = d.settings.name;
      const names = {};
      (d.members || []).forEach(m => names[m.id] = m.firstName ? `${m.firstName} ${(m.lastName || '')[0] || ''}`.trim() : m.displayName);
      const teams = {};
      d.teams.forEach(t => {
        const o = t.primaryOwner || (t.owners || [])[0] || 'team' + t.id;
        teams[t.id] = { owner: o, manager: names[o] || 'Unknown', name: t.name || `${t.location} ${t.nickname}`, final: t.rankCalculatedFinal || 0 };
      });
      const games = (d.schedule || []).filter(g => g.home && g.away && g.winner !== 'UNDECIDED').map(g =>
        [g.matchupPeriodId, g.home.teamId, g.home.totalPoints, g.away.teamId, g.away.totalPoints, g.playoffTierType && g.playoffTierType !== 'NONE' ? g.playoffTierType : '']);
      const picks = (d.draftDetail && d.draftDetail.picks) || [];
      const players = {};
      if (picks.length) {
        try {
          const p = await get(y, ['kona_player_info'], '', { players: { filterIds: { value: picks.map(x => x.playerId) }, limit: 1000 } });
          (p.players || []).forEach(x => players[x.id] = [x.player.fullName, x.player.defaultPositionId, x.player.proTeamId]);
        } catch (e) { missed.push(y + ' draft names'); }
      }
      if (y >= 2018) {
        const last = Math.min(d.status.finalScoringPeriod || 17, d.status.latestScoringPeriod || 17);
        for (let w = 1; w <= last; w++) {
          try {
            const b = await get(y, ['mMatchup', 'mMatchupScore'], '&scoringPeriodId=' + w);
            (b.schedule || []).forEach(g => ['home', 'away'].forEach(side => {
              const s = g[side], r = s && s.rosterForCurrentScoringPeriod;
              if (!r || g.winner === 'UNDECIDED') return;
              r.entries.forEach(e => {
                if (e.lineupSlotId === 20 || e.lineupSlotId === 21) return;
                const pp = e.playerPoolEntry, p = pp.player;
                players[p.id] = [p.fullName, p.defaultPositionId, p.proTeamId];
                out.starts.push([y, w, teams[s.teamId].owner, p.id, p.fullName, p.defaultPositionId, p.proTeamId, +pp.appliedStatTotal.toFixed(2)]);
              });
            }));
          } catch (e) { missed.push(y + ' week ' + w); }
        }
      }
      out.seasons.push({ year: y, teams, games, draft: picks.map(x => [x.overallPickNumber, x.roundId, x.teamId, x.playerId, ...(players[x.playerId] || ['Player ' + x.playerId, 0, 0])]) });
    } catch (e) { missed.push(String(y)); console.warn(e); }
  }
  // Keep the old file if this run came back with less than before
  if (fs.existsSync('data.json')) {
    const old = JSON.parse(fs.readFileSync('data.json', 'utf8'));
    if (out.seasons.length < old.seasons.length || out.starts.length < old.starts.length) throw new Error('Incomplete data, not saved. Missed: ' + missed.join(', '));
  }
  if (!out.seasons.length) throw new Error('No seasons read');
  fs.writeFileSync('data.json', JSON.stringify(out));
  console.log('Saved ' + out.seasons.length + ' seasons. Missed: ' + (missed.join(', ') || 'nothing'));
})().catch(e => { console.error(e.message); process.exit(1); });
