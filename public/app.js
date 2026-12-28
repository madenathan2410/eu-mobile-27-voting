'use strict';

const form = document.getElementById('vote-form');
const submitButton = document.getElementById('submit-button');
const voteNotice = document.getElementById('vote-notice');
const alreadyVoted = document.getElementById('already-voted');
const idSelect = document.getElementById('id-name');
const intlSelect = document.getElementById('intl-name');
let creatorLists = { indonesia: [], international: [] };

function showNotice(message, kind = 'error') {
  voteNotice.textContent = message;
  voteNotice.className = `notice ${kind}`;
}

function lockVoting() {
  form.classList.add('hidden');
  alreadyVoted.classList.remove('hidden');
}

function fillCreatorSelect(select, creators, placeholder) {
  select.replaceChildren();
  const first = document.createElement('option');
  first.value = '';
  first.textContent = placeholder;
  select.appendChild(first);
  for (const creator of creators) {
    const option = document.createElement('option');
    option.value = creator.id;
    option.textContent = `${creator.name} — ${creator.position} — ${creator.country}`;
    select.appendChild(option);
  }
}

function updateCreatorMeta(select, creators, targetId, emptyText) {
  const creator = creators.find((item) => item.id === select.value);
  document.getElementById(targetId).textContent = creator
    ? `${creator.position} · ${creator.country}`
    : emptyText;
}

async function loadCreators() {
  const response = await fetch('/api/creators', { cache: 'no-store' });
  if (!response.ok) throw new Error('Daftar kreator gagal dimuat.');
  creatorLists = await response.json();
  fillCreatorSelect(idSelect, creatorLists.indonesia, 'Pilih kreator Indonesia');
  fillCreatorSelect(intlSelect, creatorLists.international, 'Choose an international creator');
  idSelect.addEventListener('change', () => updateCreatorMeta(idSelect, creatorLists.indonesia, 'id-creator-meta', 'Pilih kreator terlebih dahulu'));
  intlSelect.addEventListener('change', () => updateCreatorMeta(intlSelect, creatorLists.international, 'intl-creator-meta', 'Select a creator first'));
}

async function checkVoteStatus() {
  try {
    const response = await fetch('/api/status', { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    if (data.hasVoted) lockVoting();
  } catch (error) {
    console.warn('Could not check voting status:', error);
  }
}

function renderCategory(containerId, totalId, entries, total, emptyMessage) {
  document.getElementById(totalId).textContent = total.toLocaleString('id-ID');
  const container = document.getElementById(containerId);
  container.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = emptyMessage;
    container.appendChild(empty);
    return;
  }

  entries.slice(0, 3).forEach((entry, index) => {
    const item = document.createElement('div');
    item.className = `rank-item top-rank rank-${index + 1}`;
    const top = document.createElement('div');
    top.className = 'rank-top';
    const left = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'rank-name';
    name.textContent = `${['🥇', '🥈', '🥉'][index]} ${index + 1}. ${entry.name}`;
    const meta = document.createElement('div');
    meta.className = 'rank-meta';
    meta.textContent = `${entry.positions} · ${entry.country}`;
    left.append(name, meta);
    const score = document.createElement('div');
    score.className = 'rank-score';
    const percent = document.createElement('b');
    percent.textContent = `${Number(entry.percentage).toFixed(1)}%`;
    const votes = document.createElement('small');
    votes.textContent = `${entry.votes.toLocaleString('id-ID')} votes`;
    score.append(percent, votes);
    top.append(left, score);
    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${Math.max(0, Math.min(100, Number(entry.percentage)))}%`;
    track.appendChild(fill);
    item.append(top, track);
    container.appendChild(item);
  });
}

async function loadResults() {
  try {
    const response = await fetch('/api/results', { cache: 'no-store' });
    if (!response.ok) throw new Error('Gagal mengambil hasil.');
    const data = await response.json();
    renderCategory('id-results', 'id-total', data.results.indonesia, data.totals.indonesia, 'Belum ada vote. Jadilah yang pertama!');
    renderCategory('intl-results', 'intl-total', data.results.international, data.totals.international, 'No votes yet. Be the first!');
    const updated = new Date(data.updatedAt);
    document.getElementById('updated-at').textContent = `Terakhir diperbarui: ${updated.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  } catch (error) {
    document.getElementById('updated-at').textContent = 'Hasil belum dapat dimuat. Coba segarkan halaman.';
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  voteNotice.classList.add('hidden');
  submitButton.disabled = true;
  submitButton.textContent = 'SENDING VOTE…';

  const payload = {
    indonesia: { creatorId: idSelect.value },
    international: { creatorId: intlSelect.value }
  };

  try {
    const response = await fetch('/api/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (response.status === 409) {
      lockVoting();
      showNotice(data.error, 'error');
    } else if (!response.ok) {
      showNotice(data.error || 'Vote gagal dikirim.');
    } else {
      showNotice(data.message, 'success');
      lockVoting();
      await loadResults();
    }
  } catch (error) {
    showNotice('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'SUBMIT MY VOTE <span>↗</span>';
  }
});

(async function init() {
  try {
    await loadCreators();
    await checkVoteStatus();
    await loadResults();
    setInterval(loadResults, 15000);
  } catch (error) {
    showNotice('Daftar kreator gagal dimuat. Silakan refresh halaman.');
  }
})();
