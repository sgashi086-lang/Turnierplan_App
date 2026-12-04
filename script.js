const STORAGE_KEY = 'hallenturnier_2027_4teams';
const DB_URL = 'https://hallenturnier2027-default-rtdb.firebaseio.com/turnier.json';

const defaultConfig = {
  turnierName: 'Hallenturnier',
  date: '03.01.2027',
  headerTime: '16:30 - 19:30',
  teamCount: 4,
  mode: 'round_robin',
  openTime: '16:30',
  firstMatchTime: '16:40',
  matchDuration: 15,
  breakBetween: 3,
  evalPause: 10,
  ceremonyTime: '19:15',
  ko: {
    round16: false,
    quarter: false,
    semi: false,
    third: true,
    final: true
  },
  points: {
    win: 3,
    draw: 1,
    loss: 0
  },
  tieBreaker: 'direct_first'
};

function getDefaultTeams(count) {
  return Array.from({ length: count }, (_, i) => {
    if (i < 26) return `Team ${String.fromCharCode(65 + i)}`;
    return `Team ${i + 1}`;
  });
}

function getGroupCount(teamCount, mode) {
  if (mode !== 'groups' || teamCount < 6) return 1;
  const pairs = Math.floor(teamCount / 6);
  return Math.max(2, pairs * 2);
}

function getTeamGroup(teamIndex, teamCount, mode) {
  const numGroups = getGroupCount(teamCount, mode);
  if (numGroups <= 1) return 0;
  return teamIndex % numGroups;
}

function timeToMinutes(timeStr) {
  if (!timeStr || !timeStr.includes(':')) return 1000;
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMinutes) {
  const mins = ((totalMinutes % 1440) + 1440) % 1440;
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function generateRoundRobinPairs(teamIndices) {
  const list = [...teamIndices];
  if (list.length % 2 === 1) {
    list.push(null);
  }
  const rounds = list.length - 1;
  const half = list.length / 2;
  const pairs = [];

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const home = list[i];
      const away = list[list.length - 1 - i];
      if (home !== null && away !== null) {
        pairs.push([home, away]);
      }
    }
    const last = list.pop();
    list.splice(1, 0, last);
  }
  return pairs;
}

function generateMatches(config) {
  const numGroups = getGroupCount(config.teamCount, config.mode);
  const groupPairs = [];

  for (let g = 0; g < numGroups; g++) {
    const members = [];
    for (let t = 0; t < config.teamCount; t++) {
      if (getTeamGroup(t, config.teamCount, config.mode) === g) {
        members.push(t);
      }
    }
    groupPairs.push(generateRoundRobinPairs(members));
  }

  const interleaved = [];
  const maxLen = Math.max(...groupPairs.map((p) => p.length));
  for (let i = 0; i < maxLen; i++) {
    for (let g = 0; g < numGroups; g++) {
      if (groupPairs[g][i]) {
        interleaved.push({
          group: g,
          home: groupPairs[g][i][0],
          away: groupPairs[g][i][1]
        });
      }
    }
  }

  const startMin = timeToMinutes(config.firstMatchTime);
  const stepMin = Number(config.matchDuration) + Number(config.breakBetween);

  return interleaved.map((pair, idx) => ({
    id: idx + 1,
    group: pair.group,
    time: minutesToTime(startMin + idx * stepMin),
    home: pair.home,
    away: pair.away,
    homeGoals: '',
    awayGoals: ''
  }));
}

function createInitialState() {
  const config = structuredClone(defaultConfig);
  return {
    config,
    teams: getDefaultTeams(config.teamCount),
    matches: generateMatches(config),
    koScores: {},
    selectedGroup: 0
  };
}

let state = loadState();

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return createInitialState();
    const parsed = JSON.parse(saved);
    if (!parsed.config) {
      const fresh = createInitialState();
      if (Array.isArray(parsed.teams)) {
        fresh.config.teamCount = parsed.teams.length;
        fresh.teams = parsed.teams;
        fresh.matches = generateMatches(fresh.config);
      }
      return fresh;
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

let saveTimeout = null;

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

  if (!document.body.classList.contains('viewMode')) {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
      fetch(DB_URL, {
        method: 'PUT',
        body: JSON.stringify(state)
      }).catch((err) => console.error('Firebase-Speicherfehler:', err));
    }, 500);
  }
}

async function fetchFromServer() {
  if (!document.body.classList.contains('viewMode')) return;

  if (document.activeElement && document.activeElement.tagName === 'INPUT') {
    return;
  }

  try {
    const res = await fetch(DB_URL);
    const serverState = await res.json();

    if (serverState && serverState.config && JSON.stringify(serverState) !== JSON.stringify(state)) {
      state = serverState;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      renderAll();
    }
  } catch (err) {
    console.error('Firebase-Ladefehler:', err);
  }
}

function sanitizeGoals(value) {
  if (value === '') return '';
  const parsed = parseInt(value, 10);
  return isNaN(parsed) ? '' : Math.max(0, parsed);
}

function calculateStandings(groupIndex = null) {
  const cfg = state.config;
  const numGroups = getGroupCount(cfg.teamCount, cfg.mode);

  const teamIndices = [];
  for (let i = 0; i < state.teams.length; i++) {
    if (groupIndex === null || numGroups === 1 || getTeamGroup(i, cfg.teamCount, cfg.mode) === groupIndex) {
      teamIndices.push(i);
    }
  }

  const statsMap = {};
  teamIndices.forEach((idx) => {
    statsMap[idx] = {
      index: idx,
      name: state.teams[idx],
      played: 0,
      gf: 0,
      ga: 0,
      pts: 0
    };
  });

  state.matches.forEach((match) => {
    if (match.homeGoals !== '' && match.awayGoals !== '') {
      if (statsMap[match.home] && statsMap[match.away]) {
        const hg = Number(match.homeGoals);
        const ag = Number(match.awayGoals);

        statsMap[match.home].played++;
        statsMap[match.away].played++;
        statsMap[match.home].gf += hg;
        statsMap[match.home].ga += ag;
        statsMap[match.away].gf += ag;
        statsMap[match.away].ga += hg;

        if (hg > ag) {
          statsMap[match.home].pts += Number(cfg.points.win);
          statsMap[match.away].pts += Number(cfg.points.loss);
        } else if (ag > hg) {
          statsMap[match.away].pts += Number(cfg.points.win);
          statsMap[match.home].pts += Number(cfg.points.loss);
        } else {
          statsMap[match.home].pts += Number(cfg.points.draw);
          statsMap[match.away].pts += Number(cfg.points.draw);
        }
      }
    }
  });

  const stats = Object.values(statsMap);

  return stats.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;

    const checkDirect = () => {
      const tiedTeamsCount = stats.filter((t) => t.pts === a.pts).length;
      if (tiedTeamsCount === 2) {
        const directMatch = state.matches.find(
          (m) =>
            m.homeGoals !== '' &&
            m.awayGoals !== '' &&
            ((m.home === a.index && m.away === b.index) ||
              (m.home === b.index && m.away === a.index))
        );
        if (directMatch) {
          const hg = Number(directMatch.homeGoals);
          const ag = Number(directMatch.awayGoals);
          if (hg !== ag) {
            const winnerIndex = hg > ag ? directMatch.home : directMatch.away;
            return winnerIndex === a.index ? -1 : 1;
          }
        }
      }
      return 0;
    };

    const diffA = a.gf - a.ga;
    const diffB = b.gf - b.ga;

    if (cfg.tieBreaker === 'direct_first') {
      const dir = checkDirect();
      if (dir !== 0) return dir;
      if (diffB !== diffA) return diffB - diffA;
      if (b.gf !== a.gf) return b.gf - a.gf;
    } else {
      if (diffB !== diffA) return diffB - diffA;
      if (b.gf !== a.gf) return b.gf - a.gf;
      const dir = checkDirect();
      if (dir !== 0) return dir;
    }

    return a.index - b.index;
  });
}

function getAllGroupStandings() {
  const numGroups = getGroupCount(state.config.teamCount, state.config.mode);
  const all = [];
  for (let g = 0; g < numGroups; g++) {
    all.push(calculateStandings(g));
  }
  return all;
}

function getQualifiedSeeds(neededCount) {
  const cfg = state.config;
  const numGroups = getGroupCount(cfg.teamCount, cfg.mode);
  const hasPlayed = state.matches.some((m) => m.homeGoals !== '' && m.awayGoals !== '');
  const groupStandings = getAllGroupStandings();

  if (numGroups === 1) {
    const table = groupStandings[0];
    return Array.from({ length: neededCount }, (_, pos) => {
      if (hasPlayed && table[pos]) return table[pos].name;
      return `${pos + 1}. Platz`;
    });
  }

  const seeds = [];
  let rank = 0;
  while (seeds.length < neededCount) {
    for (let g = 0; g < numGroups && seeds.length < neededCount; g++) {
      const groupLetter = String.fromCharCode(65 + g);
      const teamObj = groupStandings[g][rank];
      if (hasPlayed && teamObj) {
        seeds.push(teamObj.name);
      } else {
        seeds.push(`${rank + 1}. Gr. ${groupLetter}`);
      }
    }
    rank++;
  }
  return seeds;
}

function getMatchWinnerOrLoser(matchKey, fallbackWinner, fallbackLoser) {
  const score = state.koScores[matchKey];
  if (!score || score.home === '' || score.away === '') {
    return { winner: fallbackWinner, loser: fallbackLoser };
  }
  const hg = Number(score.home);
  const ag = Number(score.away);
  if (hg > ag) return { winner: score.homeName, loser: score.awayName };
  if (ag > hg) return { winner: score.awayName, loser: score.homeName };
  return { winner: fallbackWinner, loser: fallbackLoser };
}

function buildKoMatches() {
  const cfg = state.config;
  const stepMin = Number(cfg.matchDuration) + Number(cfg.breakBetween);
  const lastMatchStart = state.matches.length
    ? timeToMinutes(state.matches[state.matches.length - 1].time)
    : timeToMinutes(cfg.firstMatchTime);

  const evalStartMin = lastMatchStart + Number(cfg.matchDuration);
  let currentKoMin = evalStartMin + Number(cfg.evalPause);

  const koList = [];
  const addMatch = (key, label, homeName, awayName, isFinal = false) => {
    if (!state.koScores[key]) {
      state.koScores[key] = { home: '', away: '' };
    }
    state.koScores[key].homeName = homeName;
    state.koScores[key].awayName = awayName;

    koList.push({
      key,
      label,
      time: minutesToTime(currentKoMin),
      homeName,
      awayName,
      homeGoals: state.koScores[key].home,
      awayGoals: state.koScores[key].away,
      isFinal
    });
    currentKoMin += stepMin;
  };

  let currentRoundTeams = [];

  if (cfg.ko.round16 && cfg.teamCount >= 16) {
    const seeds = getQualifiedSeeds(16);
    const pairings = [[0, 15], [7, 8], [3, 12], [4, 11], [1, 14], [6, 9], [2, 13], [5, 10]];

    pairings.forEach(([a, b], i) => {
      const key = 'r16_' + (i + 1);
      addMatch(key, 'Achtelfinale ' + (i + 1), seeds[a], seeds[b]);
      const res = getMatchWinnerOrLoser(key, 'Sieger AF ' + (i + 1), '');
      currentRoundTeams.push(res.winner);
    });
  }

  if (cfg.ko.quarter && cfg.teamCount >= 8) {
    if (currentRoundTeams.length !== 8) {
      const seeds = getQualifiedSeeds(8);
      currentRoundTeams = [
        seeds[0], seeds[7],
        seeds[3], seeds[4],
        seeds[1], seeds[6],
        seeds[2], seeds[5]
      ];
    }
    const nextTeams = [];
    for (let i = 0; i < 4; i++) {
      const key = 'qf_' + (i + 1);
      addMatch(key, 'Viertelfinale ' + (i + 1), currentRoundTeams[i * 2], currentRoundTeams[i * 2 + 1]);
      const res = getMatchWinnerOrLoser(key, 'Sieger VF ' + (i + 1), '');
      nextTeams.push(res.winner);
    }
    currentRoundTeams = nextTeams;
  }

  let finalPair = [];
  let thirdPair = [];

  if (cfg.ko.semi && cfg.teamCount >= 4) {
    if (currentRoundTeams.length !== 4) {
      const seeds = getQualifiedSeeds(4);
      currentRoundTeams = [seeds[0], seeds[3], seeds[1], seeds[2]];
    }
    const key1 = 'sf_1';
    addMatch(key1, 'Halbfinale 1', currentRoundTeams[0], currentRoundTeams[1]);
    const res1 = getMatchWinnerOrLoser(key1, 'Sieger HF 1', 'Verlierer HF 1');

    const key2 = 'sf_2';
    addMatch(key2, 'Halbfinale 2', currentRoundTeams[2], currentRoundTeams[3]);
    const res2 = getMatchWinnerOrLoser(key2, 'Sieger HF 2', 'Verlierer HF 2');

    finalPair = [res1.winner, res2.winner];
    thirdPair = [res1.loser, res2.loser];
  } else {
    const seeds = getQualifiedSeeds(4);
    finalPair = [seeds[0], seeds[1]];
    thirdPair = [seeds[2], seeds[3]];
  }

  if (cfg.ko.third && cfg.teamCount >= 4) {
    addMatch('third', 'Spiel um Platz 3', thirdPair[0], thirdPair[1], false);
  }

  addMatch('final', '🏆 FINALE', finalPair[0], finalPair[1], true);

  return {
    evalTime: minutesToTime(evalStartMin),
    koList
  };
}

function renderHeaderAndTeams() {
  const cfg = state.config;
  document.getElementById('turnierName').textContent = cfg.turnierName;
  document.getElementById('turnierHeaderInfo').innerHTML =
    escapeHtml(cfg.date) + ' &nbsp;|&nbsp; ' + escapeHtml(cfg.headerTime) + ' Uhr';
  document.getElementById('vorrunde-sub').textContent =
    cfg.matchDuration + ' Min. Spielzeit · ' + cfg.breakBetween + ' Min. Pause';

  const container = document.getElementById('team-inputs-container');
  const numGroups = getGroupCount(cfg.teamCount, cfg.mode);

  if (document.activeElement && document.activeElement.closest('#team-inputs-container')) {
    return;
  }

  container.innerHTML = state.teams
    .map((name, idx) => {
      const groupBadge =
        numGroups > 1 ? ' (Gruppe ' + String.fromCharCode(65 + getTeamGroup(idx, cfg.teamCount, cfg.mode)) + ')' : '';
      return '<div class="team-input-group">' +
        '<label for="team-' + idx + '">Team ' + (idx + 1) + groupBadge + '</label>' +
        '<input type="text" id="team-' + idx + '" data-index="' + idx + '" value="' + escapeHtml(name) + '">' +
        '</div>';
    })
    .join('');
}

function renderSchedule() {
  const container = document.getElementById('schedule-container');
  const cfg = state.config;
  const numGroups = getGroupCount(cfg.teamCount, cfg.mode);

  const openingHtml =
    '<div class="event-row info-row">' +
    '<div class="time-badge">' + escapeHtml(cfg.openTime) + '</div>' +
    '<div class="match-info"><span>Turniereröffnung</span></div>' +
    '</div>';

  const matchesHtml = state.matches
    .map((m, idx) => {
      const groupInfo =
        numGroups > 1 ? ' · Gruppe ' + String.fromCharCode(65 + m.group) : '';
      return '<span class="match-label">Spiel ' + m.id + groupInfo + '</span>' +
        '<div class="event-row">' +
        '<div class="time-badge">' + m.time + '</div>' +
        '<div class="match-info">' +
        '<div class="teamContainer">' +
        '<div class="teamsBox">' +
        '<span>' + escapeHtml(state.teams[m.home]) + '</span> <p>vs</p> <span>' + escapeHtml(state.teams[m.away]) + '</span>' +
        '</div>' +
        '</div>' +
        '<div class="scoreInputs">' +
        '<input type="number" min="0" value="' + m.homeGoals + '" placeholder="-" data-match="' + idx + '" data-side="homeGoals">' +
        '<span>:</span>' +
        '<input type="number" min="0" value="' + m.awayGoals + '" placeholder="-" data-match="' + idx + '" data-side="awayGoals">' +
        '</div>' +
        '</div>' +
        '</div>';
    })
    .join('');

  const koResult = buildKoMatches();

  const breakHtml =
    '<span class="match-label">Pause</span>' +
    '<div class="event-row info-row">' +
    '<div class="time-badge">' + koResult.evalTime + '</div>' +
    '<div class="match-info"><span>Auswertungspause (' + cfg.evalPause + ' Min.)</span></div>' +
    '</div>';

  container.innerHTML = openingHtml + matchesHtml + breakHtml;
}

function renderTableAndFinals() {
  const cfg = state.config;
  const numGroups = getGroupCount(cfg.teamCount, cfg.mode);
  const groupSelect = document.getElementById('group-select');

  if (numGroups > 1) {
    groupSelect.style.display = 'inline-block';
    if (state.selectedGroup >= numGroups) state.selectedGroup = 0;
    groupSelect.innerHTML = Array.from({ length: numGroups }, (_, g) => {
      const letter = String.fromCharCode(65 + g);
      const selectedAttr = state.selectedGroup === g ? 'selected' : '';
      return '<option value="' + g + '" ' + selectedAttr + '>Gruppe ' + letter + '</option>';
    }).join('');
  } else {
    groupSelect.style.display = 'none';
    state.selectedGroup = 0;
  }

  const standings = calculateStandings(numGroups > 1 ? state.selectedGroup : null);
  const tbody = document.getElementById('standings-body');

  tbody.innerHTML = standings
    .map((team, pos) => {
      const diff = team.gf - team.ga;
      const diffStr = diff > 0 ? '+' + diff : String(diff);
      return '<tr class="rank-' + (pos + 1) + '">' +
        '<td>' + (pos + 1) + '.</td>' +
        '<td>' + escapeHtml(team.name) + '</td>' +
        '<td>' + team.played + '</td>' +
        '<td>' + team.gf + ':' + team.ga + '</td>' +
        '<td>' + diffStr + '</td>' +
        '<td class="pts-col">' + team.pts + '</td>' +
        '</tr>';
    })
    .join('');

  const koResult = buildKoMatches();
  const koList = koResult.koList;

  const koHtml = koList
    .map((m) => {
      const labelClass = m.isFinal ? 'final-label' : '';
      const rowClass = m.isFinal ? 'final-row' : '';
      return '<span class="match-label ' + labelClass + '">' + m.label + '</span>' +
        '<div class="event-row ' + rowClass + '">' +
        '<div class="time-badge">' + m.time + '</div>' +
        '<div class="match-info">' +
        '<div class="teamContainer">' +
        '<div class="teamsBox">' +
        '<span>' + escapeHtml(m.homeName) + '</span> <p>vs</p> <span>' + escapeHtml(m.awayName) + '</span>' +
        '</div>' +
        '</div>' +
        '<div class="scoreInputs">' +
        '<input type="number" min="0" value="' + m.homeGoals + '" placeholder="-" data-ko="' + m.key + '" data-side="home">' +
        '<span>:</span>' +
        '<input type="number" min="0" value="' + m.awayGoals + '" placeholder="-" data-ko="' + m.key + '" data-side="away">' +
        '</div>' +
        '</div>' +
        '</div>';
    })
    .join('');

  const ceremonyHtml =
    '<div class="event-row info-row end-row">' +
    '<div class="time-badge">' + escapeHtml(cfg.ceremonyTime) + '</div>' +
    '<div class="match-info"><span>Siegerehrung &amp; Verabschiedung</span></div>' +
    '</div>';

  document.getElementById('finals-container').innerHTML = koHtml + ceremonyHtml;

  const finalMatch = koList.find((m) => m.key === 'final');
  const thirdMatch = koList.find((m) => m.key === 'third');

  const isMobile = window.innerWidth <= 600;
  const tieText =
    cfg.tieBreaker === 'direct_first'
      ? (isMobile
          ? '<br>&nbsp;&nbsp;1. Direktvergleich<br>&nbsp;&nbsp;2. Tordifferenz<br>&nbsp;&nbsp;3. Tore'
          : 'Direktvergleich → Tordifferenz → Tore.')
      : (isMobile
          ? '<br>&nbsp;&nbsp;1. Tordifferenz<br>&nbsp;&nbsp;2. Tore<br>&nbsp;&nbsp;3. Direktvergleich'
          : 'Tordifferenz → Tore → Direktvergleich.');

  const legendLines = [];
  if (finalMatch) {
    legendLines.push('• <strong>Finale</strong> findet um <strong>' + finalMatch.time + ' Uhr</strong> statt.');
  }
  if (thirdMatch) {
    legendLines.push('• <strong>Spiel um Platz 3</strong> findet um <strong>' + thirdMatch.time + ' Uhr</strong> statt.');
  }
  legendLines.push(
    '• Wertung: Sieg = ' + cfg.points.win + ' Pkt. / Remis = ' + cfg.points.draw + ' Pkt. / Niederlage = ' + cfg.points.loss + ' Pkt.'
  );
  legendLines.push('• Gleicher Punktestand: ' + tieText);

  document.getElementById('table-legend').innerHTML = legendLines.join('<br>');
}


function renderAll() {
  renderHeaderAndTeams();

  if (!document.activeElement || !document.activeElement.matches('input[data-match]')) {
    renderSchedule();
  }

  if (!document.activeElement || !document.activeElement.matches('input[data-ko]')) {
    renderTableAndFinals();
  }

  if (typeof window.lockInputsForViewers === 'function') {
    window.lockInputsForViewers();
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}

function updateKoCheckboxesAvailability() {
  const count = Math.max(3, parseInt(document.getElementById('cfg-team-count').value, 10) || 3);

  const thirdCb = document.getElementById('cfg-ko-third');
  const semiCb = document.getElementById('cfg-ko-semi');
  const quarterCb = document.getElementById('cfg-ko-quarter');
  const r16Cb = document.getElementById('cfg-ko-round16');

  thirdCb.disabled = count < 4;
  if (count < 4) thirdCb.checked = false;

  semiCb.disabled = count < 4;
  if (count < 4) semiCb.checked = false;

  quarterCb.disabled = count < 8;
  if (count < 8) quarterCb.checked = false;

  r16Cb.disabled = count < 16;
  if (count < 16) r16Cb.checked = false;
}

function openSettingsModal() {
  const cfg = state.config;
  document.getElementById('cfg-name').value = cfg.turnierName;
  document.getElementById('cfg-date').value = cfg.date;
  document.getElementById('cfg-header-time').value = cfg.headerTime;
  document.getElementById('cfg-team-count').value = cfg.teamCount;
  document.getElementById('cfg-mode').value = cfg.mode;
  document.getElementById('cfg-open-time').value = cfg.openTime;
  document.getElementById('cfg-first-match').value = cfg.firstMatchTime;
  document.getElementById('cfg-match-duration').value = cfg.matchDuration;
  document.getElementById('cfg-break-between').value = cfg.breakBetween;
  document.getElementById('cfg-eval-pause').value = cfg.evalPause;
  document.getElementById('cfg-ceremony-time').value = cfg.ceremonyTime;

  document.getElementById('cfg-ko-third').checked = cfg.ko.third;
  document.getElementById('cfg-ko-semi').checked = cfg.ko.semi;
  document.getElementById('cfg-ko-quarter').checked = cfg.ko.quarter;
  document.getElementById('cfg-ko-round16').checked = cfg.ko.round16;

  document.getElementById('cfg-pts-win').value = cfg.points.win;
  document.getElementById('cfg-pts-draw').value = cfg.points.draw;
  document.getElementById('cfg-pts-loss').value = cfg.points.loss;
  document.getElementById('cfg-tiebreaker').value = cfg.tieBreaker;

  updateKoCheckboxesAvailability();
  document.getElementById('settingsModal').style.display = 'flex';
}

function applySettingsFromModal() {
  const newCount = Math.max(3, Math.min(32, parseInt(document.getElementById('cfg-team-count').value, 10) || 4));
  const newMode = document.getElementById('cfg-mode').value;

  const structureChanged =
    newCount !== state.config.teamCount || newMode !== state.config.mode;

  if (structureChanged && state.matches.some((m) => m.homeGoals !== '' || m.awayGoals !== '')) {
    if (!confirm('Durch das Ändern der Team-Anzahl oder des Turniermodus wird der Spielplan neu erstellt und bisherige Ergebnisse werden zurückgesetzt. Fortfahren?')) {
      return;
    }
  }

  state.config = {
    turnierName: document.getElementById('cfg-name').value.trim() || 'Hallenturnier',
    date: document.getElementById('cfg-date').value.trim() || '03.01.2027',
    headerTime: document.getElementById('cfg-header-time').value.trim() || '16:30 - 19:30',
    teamCount: newCount,
    mode: newMode,
    openTime: document.getElementById('cfg-open-time').value || '16:30',
    firstMatchTime: document.getElementById('cfg-first-match').value || '16:40',
    matchDuration: Math.max(1, parseInt(document.getElementById('cfg-match-duration').value, 10) || 15),
    breakBetween: Math.max(0, parseInt(document.getElementById('cfg-break-between').value, 10) || 0),
    evalPause: Math.max(0, parseInt(document.getElementById('cfg-eval-pause').value, 10) || 0),
    ceremonyTime: document.getElementById('cfg-ceremony-time').value || '19:15',
    ko: {
      final: true,
      third: newCount >= 4 && document.getElementById('cfg-ko-third').checked,
      semi: newCount >= 4 && document.getElementById('cfg-ko-semi').checked,
      quarter: newCount >= 8 && document.getElementById('cfg-ko-quarter').checked,
      round16: newCount >= 16 && document.getElementById('cfg-ko-round16').checked
    },
    points: {
      win: parseInt(document.getElementById('cfg-pts-win').value, 10) || 0,
      draw: parseInt(document.getElementById('cfg-pts-draw').value, 10) || 0,
      loss: parseInt(document.getElementById('cfg-pts-loss').value, 10) || 0
    },
    tieBreaker: document.getElementById('cfg-tiebreaker').value
  };

  if (structureChanged) {
    const oldTeams = state.teams;
    state.teams = getDefaultTeams(newCount).map((defName, idx) => oldTeams[idx] || defName);
    state.matches = generateMatches(state.config);
    state.koScores = {};
    state.selectedGroup = 0;
  } else {
    const startMin = timeToMinutes(state.config.firstMatchTime);
    const stepMin = Number(state.config.matchDuration) + Number(state.config.breakBetween);
    state.matches.forEach((m, idx) => {
      m.time = minutesToTime(startMin + idx * stepMin);
    });
  }

  document.getElementById('settingsModal').style.display = 'none';
  saveState();
  renderAll();
}

function setupEventListeners() {
  document.getElementById('team-inputs-container').addEventListener('input', (e) => {
    if (e.target.matches('input[data-index]')) {
      const index = Number(e.target.dataset.index);
      const fallback = index < 26 ? 'Team ' + String.fromCharCode(65 + index) : 'Team ' + (index + 1);
      state.teams[index] = e.target.value || fallback;
      saveState();
      renderSchedule();
      renderTableAndFinals();
    }
  });

  document.getElementById('schedule-container').addEventListener('input', (e) => {
    if (e.target.matches('input[data-match]')) {
      const matchIdx = Number(e.target.dataset.match);
      const side = e.target.dataset.side;
      state.matches[matchIdx][side] = sanitizeGoals(e.target.value);
      saveState();
      renderTableAndFinals();
    }
  });

  document.getElementById('finals-container').addEventListener('input', (e) => {
    if (e.target.matches('input[data-ko]')) {
      const key = e.target.dataset.ko;
      const side = e.target.dataset.side;
      if (!state.koScores[key]) state.koScores[key] = { home: '', away: '' };
      state.koScores[key][side] = sanitizeGoals(e.target.value);
      saveState();
      renderTableAndFinals();
    }
  });

  document.getElementById('group-select').addEventListener('change', (e) => {
    state.selectedGroup = Number(e.target.value);
    renderTableAndFinals();
  });

  document.getElementById('reset-btn').addEventListener('click', () => {
    if (confirm('Alle eingetragenen Ergebnisse wirklich löschen?')) {
      state.matches.forEach((m) => {
        m.homeGoals = '';
        m.awayGoals = '';
      });
      state.koScores = {};
      saveState();
      renderAll();
    }
  });

  document.getElementById('openSettingsBtn').addEventListener('click', openSettingsModal);
  document.getElementById('closeSettingsBtn').addEventListener('click', () => {
    document.getElementById('settingsModal').style.display = 'none';
  });
  document.getElementById('cfg-team-count').addEventListener('input', updateKoCheckboxesAvailability);
  document.getElementById('saveSettingsBtn').addEventListener('click', applySettingsFromModal);

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      state = JSON.parse(event.newValue);
      renderAll();
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  renderAll();

  // Beim Start IMMER einmal den aktuellen Stand aus Firebase laden (auch als Admin!)
  try {
    const res = await fetch(DB_URL);
    const serverState = await res.json();
    if (serverState && serverState.config) {
      // Mit defaultConfig mergen, falls neue Felder dazugekommen sind
      serverState.config = { ...structuredClone(defaultConfig), ...serverState.config };
      state = serverState;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      renderAll();
    }
  } catch (err) {
    console.error('Initiales Laden aus Firebase fehlgeschlagen:', err);
  }

  // Im ViewMode weiterhin alle 3 Sekunden live aktualisieren
  if (document.body.classList.contains('viewMode')) {
    setInterval(fetchFromServer, 3000);
  }
});



function updateSelectText() {
  const select = document.getElementById('cfg-tiebreaker');
  const isMobile = window.innerWidth <= 600;

  select.options[0].text = isMobile 
    ? "1. Direktvergleich / 2. Tordifferenz / 3. Tore" 
    : "1. Direktvergleich   •   2. Tordifferenz   •   3. Tore";

  select.options[1].text = isMobile 
    ? "1. Tordifferenz / 2. Tore / 3. Direktvergleich" 
    : "1. Tordifferenz   •   2. Tore   •   3. Direktvergleich";
}

window.addEventListener('resize', updateSelectText);
updateSelectText();
