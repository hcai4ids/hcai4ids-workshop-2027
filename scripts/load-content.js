function parseCSV(csv) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < csv.length; i++) {
        const char = csv[i];
        const nextChar = csv[i + 1];

        if (char === '"' && inQuotes && nextChar === '"') {
            field += '"';
            i++;
        } else if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            row.push(field.trim());
            field = '';
        } else if ((char === '\n' || char === '\r') && !inQuotes) {
            if (char === '\r' && nextChar === '\n') i++;
            row.push(field.trim());
            if (row.some(value => value !== '')) rows.push(row);
            row = [];
            field = '';
        } else {
            field += char;
        }
    }

    row.push(field.trim());
    if (row.some(value => value !== '')) rows.push(row);

    const headers = (rows.shift() || []).map(header => header.trim());
    return rows.map(values => {
        const obj = {};
        headers.forEach((header, index) => {
            obj[header] = values[index] || '';
        });
        return obj;
    });
}


const escapeHTML = value => String(value || '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safeURL = value => {
    try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
    catch { return ''; }
};
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + 'T12:00:00Z').toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
    : (value === 'TBD' || !value ? 'To be announced' : value);

async function loadCSV(name) {
    const response = await fetch(`data/${name}.csv`, {cache:'no-cache'});
    if (!response.ok) throw new Error(`Unable to load ${name}: ${response.status}`);
    return parseCSV(await response.text());
}
const empty = text => `<p class="empty-state">${escapeHTML(text)}</p>`;
const cards = items => `<div class="cards">${items.join('')}</div>`;
const renderers = {
    dates: rows => rows.length ? rows.map(row => `<div class="date-row"><span>${escapeHTML(row.label)}</span><strong>${escapeHTML(dateLabel(row.date))}</strong><small>${escapeHTML(row.description)}</small></div>`).join('') : empty('Dates will be announced.'),
    topics: rows => rows.length ? cards(rows.map(row => `<article class="card"><h3>${escapeHTML(row.title)}</h3><p>${escapeHTML(row.description)}</p></article>`)) : empty('Topics will be announced as the workshop scope is developed.'),
    organizers: rows => rows.length ? cards(rows.map(row => `<article class="card"><h3>${escapeHTML(row.name)}</h3><p>${escapeHTML(row.affiliation)}</p><p>${escapeHTML(row.role)}</p><p>${escapeHTML(row.bio)}</p></article>`)) : empty('The organizing team will be announced.'),
    committee: rows => rows.length ? `<ul>${rows.map(row => `<li>${escapeHTML(row.name)} · ${escapeHTML(row.affiliation)}</li>`).join('')}</ul>` : empty('Program committee members will be announced.'),
    guidelines: rows => rows.length ? rows.map(row => `<div class="detail-row"><strong>${escapeHTML(row.guideline)}</strong><span>${escapeHTML(row.detail)}</span></div>`).join('') : empty('Submission guidelines will be announced.'),
    schedule: rows => rows.length ? rows.map(row => `<article class="schedule-row"><p>${escapeHTML(row.time)}</p><h3>${escapeHTML(row.activity)}</h3><p>${escapeHTML(row.description)}</p></article>`).join('') : empty('The programme will be announced.'),
    previous: rows => rows.length ? cards(rows.map(row => {
        const url = safeURL(row.url);
        return `<article class="card"><p class="year-label">${escapeHTML(row.year)} · ${escapeHTML(row.conference)}</p><h3>${escapeHTML(row.title)}</h3><p>${escapeHTML(row.description)}</p>${url ? `<a href="${escapeHTML(url)}">Visit the ${escapeHTML(row.year)} website →</a>` : ''}</article>`;
    })) : empty('Earlier editions will be listed here.')
};
const sources = {dates:'key-dates', topics:'topics', organizers:'organizers', committee:'program-committee', guidelines:'guidelines', schedule:'schedule', previous:'previous-events'};

async function initializeContent() {
    const tasks = Object.entries(sources).map(async ([name, file]) => {
        const containers = document.querySelectorAll(`[data-content="${name}"]`);
        if (!containers.length) return;
        try {
            const html = renderers[name](await loadCSV(file));
            containers.forEach(container => { container.innerHTML = html; });
        } catch (error) {
            console.error(error);
            containers.forEach(container => {
                const message = document.createElement('p');
                message.className = 'empty-state load-error';
                message.setAttribute('role', 'alert');
                message.textContent = 'Content could not be loaded. Please refresh or try again later.';
                container.replaceChildren(message);
            });
        }
    });
    tasks.push((async () => {
        try {
            const [workshop] = await loadCSV('workshops');
            if (!workshop) throw new Error('Workshop details are empty.');
            document.querySelectorAll('[data-workshop]').forEach(element => {
                if (workshop[element.dataset.workshop]) element.textContent = workshop[element.dataset.workshop];
            });
        } catch (error) { console.error(error); }
    })());
    await Promise.all(tasks);
}
initializeContent();
