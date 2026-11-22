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
const safePath = value => /^(?!.*\.\.)[\w\-./]+\.(jpe?g|png|webp)$/i.test(value || '') && !String(value).startsWith('/') ? value : '';
const initials = name => String(name || '').split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + 'T12:00:00Z').toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
    : (value === 'TBD' || !value ? 'To be announced' : value);

async function loadCSV(name) {
    const response = await fetch(`data/${name}.csv`, {cache:'no-cache'});
    if (!response.ok) throw new Error(`Unable to load ${name}: ${response.status}`);
    return parseCSV(await response.text());
}
const empty = text => `<p class="empty-state">${escapeHTML(text)}</p>`;
const renderers = {
    dates: rows => rows.length ? `<ul class="date-list">${rows.map(row => `<li><span class="date-label">${escapeHTML(row.label)}</span><span class="date-value">${escapeHTML(dateLabel(row.date))}</span>${row.description ? `<small>${escapeHTML(row.description)}</small>` : ''}</li>`).join('')}</ul>` : empty('Dates will be announced.'),
    topics: rows => rows.length ? `<ul class="topic-list">${rows.map(row => `<li><strong>${escapeHTML(row.title)}</strong>${row.description ? `<span>${escapeHTML(row.description)}</span>` : ''}</li>`).join('')}</ul>` : empty('Topics will be announced as the workshop scope is developed.'),
    organizers: rows => rows.length ? `<div class="people">${rows.map(row => {
        const photo = safePath(row.photo);
        const avatar = `<span class="avatar" aria-hidden="true"><span class="avatar-initials">${escapeHTML(initials(row.name))}</span>${photo ? `<img src="${escapeHTML(photo)}" alt="" loading="lazy">` : ''}</span>`;
        const lines = [row.role, row.affiliation].filter(Boolean).map(line => `<span class="person-meta">${escapeHTML(line)}</span>`).join('');
        const head = `${avatar}<span class="person-text"><span class="person-name">${escapeHTML(row.name)}</span>${lines}</span>`;
        const about = escapeHTML(row.bio);
        return about
            ? `<details class="person"><summary>${head}</summary><p>${about}</p></details>`
            : `<div class="person"><div class="person-head">${head}</div></div>`;
    }).join('')}</div>` : empty('The organizing team will be announced.'),
    committee: rows => rows.length ? `<ul class="plain-list">${rows.map(row => `<li>${escapeHTML(row.name)}${row.affiliation ? `, <span class="muted">${escapeHTML(row.affiliation)}</span>` : ''}</li>`).join('')}</ul>` : empty('Program committee members will be announced.'),
    schedule: rows => rows.length ? `<ol class="schedule">${rows.map(row => `<li><time>${escapeHTML(row.time)}</time><div><strong>${escapeHTML(row.activity)}</strong>${row.description ? `<span>${escapeHTML(row.description)}</span>` : ''}</div></li>`).join('')}</ol>` : empty('The programme will be announced.'),
    previous: rows => rows.length ? `<ul class="plain-list">${rows.map(row => {
        const url = safeURL(row.url);
        const title = `${escapeHTML(row.title)} at ${escapeHTML(row.conference)}`;
        return `<li>${url ? `<a href="${escapeHTML(url)}">${title}</a>` : title}${row.description ? `: ${escapeHTML(row.description)}` : ''}</li>`;
    }).join('')}</ul>` : empty('Earlier editions will be listed here.')
};
const sources = {dates:'key-dates', topics:'topics', organizers:'organizers', committee:'program-committee', schedule:'schedule', previous:'previous-events'};

async function initializeContent() {
    const tasks = Object.entries(sources).map(async ([name, file]) => {
        const containers = document.querySelectorAll(`[data-content="${name}"]`);
        if (!containers.length) return;
        try {
            const rows = await loadCSV(file);
            const html = renderers[name](rows);
            containers.forEach(container => {
                container.innerHTML = html;
                // Sections marked data-hide-when-empty stay hidden until their CSV has rows.
                const section = container.closest('[data-hide-when-empty]');
                if (section) section.hidden = rows.length === 0;
                // A missing photo falls back to the initials underneath it.
                container.querySelectorAll('.avatar img').forEach(img => {
                    if (img.complete && !img.naturalWidth) img.remove();
                    else img.addEventListener('error', () => img.remove());
                });
            });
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
    preventOrphans();
}

// Joins the last two words of each text block with a no-break space so that
// no paragraph, list item or caption ends with a single word on its own line.
const orphanTargets = 'main p, main li, main dd, .person-meta, .site-footer p, .site-footer li';
function preventOrphans() {
    const done = new WeakSet();
    document.querySelectorAll(orphanTargets).forEach(element => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let last = null;
        while (walker.nextNode()) if (walker.currentNode.nodeValue.trim()) last = walker.currentNode;
        if (!last || done.has(last)) return;
        done.add(last);
        const value = last.nodeValue;
        const trimmed = value.replace(/\s+$/, '');
        const gap = trimmed.lastIndexOf(' ');
        if (gap > 0) last.nodeValue = trimmed.slice(0, gap) + '\u00A0' + trimmed.slice(gap + 1) + value.slice(trimmed.length);
    });
}
initializeContent();
