const STORAGE_KEY = 'hallenturnier_2027_4teams';
const DB_URL = 'https://hallenturnier2027-default-rtdb.firebaseio.com/turnier.json';

const defaultState = {
  teams: ['Team A', 'Team B', 'Team C', 'Team D'],
  matches: [
    { id: 1, time: '16:40', home: 0, away: 1, homeGoals: '', awayGoals: '' },
    { id: 2, time: '16:58', home: 2, away: 3, homeGoals: '', awayGoals: '' },
    { id: 3, time: '17:16', home: 0, away: 2, homeGoals: '', awayGoals: '' },
    { id: 4, time: '17:34', home: 1, away: 3, homeGoals: '', awayGoals: '' },
    { id: 5, time: '17:52', home: 0, away: 3, homeGoals: '', awayGoals: '' },
    { id: 6, time: '18:10', home: 1, away: 2, homeGoals: '', awayGoals: '' }
  ],
  finals: {
    thirdHome: '',
    thirdAway: '',
    finalHome: '',
    finalAway: ''
  }
};

let state = loadState();

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : structuredClone(defaultState);
  } catch {
    return structuredClone(defaultState);
  }
}

let saveTimeout = null;

function saveState() {
  // Lokal sofort speichern (damit bei Reload nichts weg ist)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

  // Server-Upload verzögern, bis 500ms nicht mehr getippt wurde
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

  // Nicht überschreiben, falls gerade aktiv in ein Feld getippt wird
  if (document.activeElement && document.activeElement.tagName === 'INPUT') {
    return;
  }

  try {
    const res = await fetch(DB_URL);
    const serverState = await res.json();

    if (serverState && JSON.stringify(serverState) !== JSON.stringify(state)) {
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

function calculateStandings() {
  const stats = state.teams.map((name, index) => ({
    index,
    name,
    played: 0,
    gf: 0,
    ga: 0,
    pts: 0
  }));

  state.matches.forEach((match) => {
    if (match.homeGoals !== '' && match.awayGoals !== '') {
      const hg = Number(match.homeGoals);
      const ag = Number(match.awayGoals);

      stats[match.home].played++;
      stats[match.away].played++;
      stats[match.home].gf += hg;
      stats[match.home].ga += ag;
      stats[match.away].gf += ag;
      stats[match.away].ga += hg;

      if (hg > ag) {
        stats[match.home].pts += 3;
      } else if (ag > hg) {
        stats[match.away].pts += 3;
      } else {
        stats[match.home].pts += 1;
        stats[match.away].pts += 1;
      }
    }
  });

  return stats.sort((a, b) => {
    // 1. Punkte
    if (b.pts !== a.pts) return b.pts - a.pts;

    // 2. Direktvergleich (nur wenn genau diese 2 Teams dieselbe Punktzahl haben)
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

    // 3. Tordifferenz
    const diffA = a.gf - a.ga;
    const diffB = b.gf - b.ga;
    if (diffB !== diffA) return diffB - diffA;

    // 4. Mehr geschossene Tore
    if (b.gf !== a.gf) return b.gf - a.gf;

    // 5. Fallback: Ursprüngliche Reihenfolge
    return a.index - b.index;
  });
}

function renderSchedule() {
  const container = document.getElementById('schedule-container');

  const openingHtml = `
    <div class="event-row info-row">
      <div class="time-badge">16:30</div>
      <div class="match-info"><span>Turniereröffnung</span></div>
    </div>
  `;

  const matchesHtml = state.matches
    .map(
      (m, idx) => `
      <span class="match-label">Spiel ${m.id}</span>
      <div class="event-row">
        <div class="time-badge">${m.time}</div>
        <div class="match-info">
          <div class="teamContainer">
            <div class="teamsBox">
              <span>${escapeHtml(state.teams[m.home])}</span> <p>vs</p> <span>${escapeHtml(state.teams[m.away])}</span>
            </div>
          </div>
          <div class="scoreInputs">
            <input type="number" min="0" value="${m.homeGoals}" placeholder="-"
              data-match="${idx}" data-side="homeGoals">
            <span>:</span>
            <input type="number" min="0" value="${m.awayGoals}" placeholder="-"
              data-match="${idx}" data-side="awayGoals">
          </div>
        </div>
      </div>
    `
    )
    .join('');

  const breakHtml = `
    <span class="match-label">Pause</span>
    <div class="event-row info-row">
      <div class="time-badge">18:25</div>
      <div class="match-info"><span>Auswertungspause</span></div>
    </div>
  `;

  container.innerHTML = openingHtml + matchesHtml + breakHtml;
}

function renderTableAndFinals() {
  const standings = calculateStandings();
  const tbody = document.getElementById('standings-body');

  tbody.innerHTML = standings
    .map((team, pos) => {
      const diff = team.gf - team.ga;
      const diffStr = diff > 0 ? `+${diff}` : `${diff}`;
      return `
        <tr class="rank-${pos + 1}">
          <td>${pos + 1}.</td>
          <td>${escapeHtml(team.name)}</td>
          <td>${team.played}</td>
          <td>${team.gf}:${team.ga}</td>
          <td>${diffStr}</td>
          <td class="pts-col">${team.pts}</td>
        </tr>
      `;
    })
    .join('');

  const hasMatchesPlayed = state.matches.some(
    (m) => m.homeGoals !== '' && m.awayGoals !== ''
  );

  const p1 = hasMatchesPlayed ? escapeHtml(standings[0].name) : '1. Platz';
  const p2 = hasMatchesPlayed ? escapeHtml(standings[1].name) : '2. Platz';
  const p3 = hasMatchesPlayed ? escapeHtml(standings[2].name) : '3. Platz';
  const p4 = hasMatchesPlayed ? escapeHtml(standings[3].name) : '4. Platz';

  document.getElementById('finals-container').innerHTML = `
    <span class="match-label">Spiel um Platz 3</span>
    <div class="event-row">
      <div class="time-badge">18:35</div>
      <div class="match-info">
        <div class="teamContainer">
          <div class="teamsBox">
            <span>${p3}</span> <p>vs</p> <span>${p4}</span>
          </div>
        </div>
        <div class="scoreInputs">
          <input type="number" min="0" value="${state.finals.thirdHome}" placeholder="-"
            data-final="thirdHome">
          <span>:</span>
          <input type="number" min="0" value="${state.finals.thirdAway}" placeholder="-"
            data-final="thirdAway">
        </div>
      </div>
    </div>

    <span class="match-label final-label">🏆 FINALE</span>
    <div class="event-row final-row">
      <div class="time-badge">18:53</div>
      <div class="match-info">
        <div class="teamContainer">
          <div class="teamsBox">
            <span>${p1}</span> <p>vs</p> <span>${p2}</span>
          </div>
        </div>
        <div class="scoreInputs">
          <input type="number" min="0" value="${state.finals.finalHome}" placeholder="-"
            data-final="finalHome">
          <span>:</span>
          <input type="number" min="0" value="${state.finals.finalAway}" placeholder="-"
            data-final="finalAway">
        </div>
      </div>
    </div>

    <div class="event-row info-row end-row">
      <div class="time-badge">19:15</div>
      <div class="match-info"><span>Siegerehrung &amp; Verabschiedung</span></div>
    </div>
  `;
}

function renderAll() {
  state.teams.forEach((name, idx) => {
    const input = document.getElementById(`team-${idx}`);
    if (input && document.activeElement !== input) {
      input.value = name;
    }
  });

  if (!document.activeElement || !document.activeElement.matches('input[data-match]')) {
    renderSchedule();
  }

  if (!document.activeElement || !document.activeElement.matches('input[data-final]')) {
    renderTableAndFinals();
  }

  if (typeof window.lockInputsForViewers === 'function') {
    window.lockInputsForViewers();
  }
}


function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function setupEventListeners() {
  // Teamnamen ändern
  document.querySelectorAll('.team-inputs input').forEach((input) => {
    input.addEventListener('input', (e) => {
      const index = Number(e.target.dataset.index);
      const fallback = `Team ${String.fromCharCode(65 + index)}`;
      state.teams[index] = e.target.value || fallback;
      saveState();
      renderSchedule();
      renderTableAndFinals();
    });
  });

  // Vorrunden-Ergebnisse (Event Delegation)
  document.getElementById('schedule-container').addEventListener('input', (e) => {
    if (e.target.matches('input[data-match]')) {
      const matchIdx = Number(e.target.dataset.match);
      const side = e.target.dataset.side;
      state.matches[matchIdx][side] = sanitizeGoals(e.target.value);
      saveState();
      renderTableAndFinals();
    }
  });

  // Finalrunden-Ergebnisse (Event Delegation)
  document.getElementById('finals-container').addEventListener('input', (e) => {
    if (e.target.matches('input[data-final]')) {
      const key = e.target.dataset.final;
      state.finals[key] = sanitizeGoals(e.target.value);
      saveState();
    }
  });

  // Reset-Button
  document.getElementById('reset-btn').addEventListener('click', () => {
    if (confirm('Alle eingetragenen Ergebnisse wirklich löschen?')) {
      state = structuredClone(defaultState);
      saveState();
      renderAll();
    }
  });

  // Live-Sync zwischen Admin-Tab und Zuschauer-Tab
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

  // Nur vom Server laden, wenn wir im Zuschauer-Modus sind!
  if (document.body.classList.contains('viewMode')) {
    await fetchFromServer();
    setInterval(fetchFromServer, 3000);
  }
});

