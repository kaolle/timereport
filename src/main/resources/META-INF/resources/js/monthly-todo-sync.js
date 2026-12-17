import {authenticatedFetch} from './auth.js';
import {validDate} from './domain.js';

const sameContent = (a, b) => a && b && a.text === b.text && a.done === b.done && a.position === b.position;

export function configureTodoSync(accountId, {canRefresh, onChange, onStatus, onConflict}) {
    const prefix = 'timereport-todo-' + accountId + '-';
    let months = [];
    let timer;
    let running = false;
    let runAgain = false;

    function read(value) {
        const items = JSON.parse(localStorage.getItem(prefix + value) ?? '[]');
        // Tasks saved before server sync have never been uploaded. Keep their stable IDs.
        return items.map(item => item.version === undefined ? {...item, version: 0, changeId: item.id} : item);
    }

    function write(value, items) {
        if (items.length) localStorage.setItem(prefix + value, JSON.stringify(items));
        else localStorage.removeItem(prefix + value);
    }

    function replace(items, id, item) {
        const index = items.findIndex(row => row.id === id);
        if (index >= 0) items.splice(index, 1, ...(item ? [item] : []));
        else if (item) items.push(item);
    }

    function tasks(value) {
        return read(value).filter(item => item.text.trim()).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    }

    function save(value, item) {
        const items = read(value);
        const previous = items.find(row => row.id === item.id);
        const text = item.text.trim() ? item.text : '';
        const version = previous?.version ?? 0;
        const attempt = previous?.attempt;
        if (text || version || attempt) {
            replace(items, item.id, {...item, text, version, attempt, changeId: crypto.randomUUID()});
        } else {
            replace(items, item.id, null);
        }
        write(value, items);
        onStatus(navigator.onLine ? 'Sparat lokalt. Synkar snart …' : 'Sparat på den här enheten. Synkar när nätet är tillbaka.');
        if (navigator.onLine) schedule(1200);
    }

    function pendingMonths() {
        return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length))
            .filter(value => validDate(value + '-01'));
    }

    async function upload(value, id) {
        let items = read(value);
        const item = items.find(row => row.id === id);
        if (!item?.changeId) return;
        // Persist the exact request before sending. A retry must survive a lost response and later edits.
        const attempt = item.attempt ?? {
            position: item.position, text: item.text.trim(), done: item.done,
            changeId: item.changeId, expectedVersion: item.version
        };
        write(value, items.map(row => row.id === id ? {...row, attempt} : row));
        const response = await authenticatedFetch('/api/todos/' + value + '/' + encodeURIComponent(id), {
            method: 'PUT',
            cache: 'no-store',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(attempt)
        });
        if (!response.ok && response.status !== 409) throw new Error('Uppgiften kunde inte synkas.');
        const remote = response.ok ? await response.json() : await response.json().catch(() => null);
        items = read(value);
        const latest = items.find(row => row.id === id);
        if (latest?.attempt?.changeId !== attempt.changeId) return;

        if (response.ok) {
            if (latest.changeId !== attempt.changeId) {
                replace(items, id, {...latest, version: remote.version, attempt: undefined});
                runAgain = true;
            } else {
                replace(items, id, remote.text ? remote : null);
            }
            write(value, items);
            return;
        }

        // If another device changed this task, keep its version and preserve any different local text.
        const copy = latest.text && !sameContent({...latest, text: latest.text.trim()}, remote)
            ? {...latest, id: crypto.randomUUID(), version: 0, changeId: crypto.randomUUID(), attempt: undefined}
            : null;
        replace(items, id, remote?.text ? remote : null);
        if (copy) {
            items.push(copy);
            runAgain = true;
        }
        write(value, items);
        onChange(value, {previousId: id, currentId: copy?.id ?? id});
        if (copy || (!latest.text && remote?.text)) {
            onConflict(value, copy
                ? 'Uppgiften ändrades också på en annan enhet. Din ändring sparas som en egen rad.'
                : 'Uppgiften ändrades på en annan enhet och finns kvar i listan.');
        }
    }

    async function download(value) {
        if (!canRefresh(value)) return;
        const response = await authenticatedFetch('/api/todos/' + value, {cache: 'no-store'});
        if (!response.ok) throw new Error('Uppgifterna kunde inte hämtas.');
        const remote = await response.json();
        if (!canRefresh(value)) return;
        const items = read(value);
        const pending = items.filter(item => item.changeId);
        const edited = new Set(pending.map(item => item.id));
        const merged = [...remote.filter(item => !edited.has(item.id)), ...pending];
        if (JSON.stringify(merged) === JSON.stringify(items)) return;
        write(value, merged);
        onChange(value);
    }

    async function transfer() {
        for (const value of pendingMonths()) {
            for (const item of read(value).filter(row => row.changeId)) await upload(value, item.id);
        }
        const results = await Promise.allSettled(months.map(download));
        const failed = results.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
    }

    async function sync() {
        if (running) {
            runAgain = true;
            return;
        }
        if (!navigator.onLine) return;
        running = true;
        try {
            const lock = prefix + 'sync';
            if (navigator.locks) await navigator.locks.request(lock, transfer);
            else await transfer();
            if (months.length) {
                onStatus(months.some(value => read(value).some(item => item.changeId))
                    ? 'Lokala ändringar väntar på synk.' : 'Uppgifterna är synkroniserade.');
            }
        } catch {
            onStatus('Synkningen är tillfälligt otillgänglig. Dina lokala uppgifter finns kvar.');
        } finally {
            running = false;
            if (runAgain) {
                runAgain = false;
                schedule(1200);
            }
        }
    }

    function schedule(delay = 0) {
        clearTimeout(timer);
        timer = setTimeout(() => void sync(), delay);
    }

    function open(values, {announce = true} = {}) {
        months = values;
        if (navigator.onLine) {
            if (announce) onStatus('Hämtar uppgifter …');
            schedule(announce ? 0 : 250);
        } else if (announce) {
            onStatus('Visar uppgifter som sparats på den här enheten.');
        }
    }

    window.addEventListener('online', () => schedule());
    window.addEventListener('focus', () => schedule());
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) schedule();
    });
    setInterval(() => {
        if (!document.hidden) schedule();
    }, 30000);
    schedule();
    return {open, save, tasks};
}
