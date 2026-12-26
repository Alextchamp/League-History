const fs = require('fs');
const ID = 126781;
const { ESPN_S2, SWID } = process.env;
const BASE = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl';
async function get(y, query, filter) {
  const opt = { headers: { Cookie: `espn_s2=${ESPN_S2}; SWID=${SWID}`, ...(filter && { 'X-Fantasy-Filter': JSON.stringify(filter) }) } };
  if (y < 2018) {
    const h = await fetch(`${BASE}/leagueHistory/${ID}?seasonId=${y}&${query}`, opt);
    if (h.ok) { const j = await h.json(); return Array.isArray(j) ? j[0] : j; }
  }
  let r = await fetch(`${BASE}/seasons/${y}/segments/0/leagues/${ID}?${query}`, opt);
  if (r.status === 401 || r.status === 404) r = await fetch(`${BASE}/leagueHistory/${ID}?seasonId=${y}&${query}`, opt);
  if (!r.ok) throw new Error('ESPN answered ' + r.status + ' ' + (await r.text()).slice(0, 300));
  const j = await r.json(); return Array.isArray(j) ? j[0] : j;
}
(async () => {
  const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
  const out = fs.existsSync('picks.json') ? JSON.parse(fs.readFileSync('picks.json', 'utf8')) : {};
  for (const { year: y, draft } of data.seasons) {
    const ids = draft.map(p => p[3]), points = {}, moves = [], seen = new Set();
    try {
      for (let i = 0; i < ids.length; i += 50) {
        const p = await get(y, 'view=kona_playercard', { players: { filterIds: { value: ids.slice(i, i + 50) }, filterStatsForTopScoringPeriodIds: { value: 18, additionalValue: ['00' + y, '10' + y] } } });
        (p.players || []).forEach(x => {
          draft.filter(d => d[3] === x.player.id).forEach(d => d.splice(4, 3, x.player.fullName, x.player.defaultPositionId, x.player.proTeamId));
          const s = (x.player.stats || []).find(s => s.seasonId === y && s.statSourceId === 0 && s.statSplitTypeId === 0);
          if (s) points[x.id] = +s.appliedTotal.toFixed(1);
        });
      }
    } catch (e) { console.log(y + ' points failed: ' + e.message); }
    try {
      for (let w = 1; w <= 18; w++) {
        const t = await get(y, 'view=mTransactions2&scoringPeriodId=' + w);
        (t.transactions || []).forEach(m => {
          if (m.status !== 'EXECUTED' || !['WAIVER', 'FREEAGENT', 'ROSTER'].includes(m.type) || seen.has(m.id)) return;
          seen.add(m.id);
          (m.items || []).forEach(i => {
            if (i.type === 'ADD') moves.push([m.scoringPeriodId, 'ADD', i.playerId, i.toTeamId]);
            if (i.type === 'DROP') moves.push([m.scoringPeriodId, 'DROP', i.playerId, i.fromTeamId]);
          });
        });
      }
    } catch (e) { console.log(y + ' waiver moves failed: ' + e.message); }
    console.log(`${y}: ${ids.length} picks, points for ${Object.keys(points).length}, ${moves.length} moves`);
    if (Object.keys(points).length) out[y] = { points, moves: moves.length ? moves : null };
  }
  if (!Object.keys(out).length) throw new Error('No pick results found');
  fs.writeFileSync('picks.json', JSON.stringify(out));
  fs.writeFileSync('data.json', JSON.stringify(data));
})().catch(e => { console.error(e.message); process.exit(1); });

