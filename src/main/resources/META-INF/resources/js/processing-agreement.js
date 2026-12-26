import {authenticatedFetch, rememberedAccount} from './auth.js';

const endpoint = '/api/processing-agreement';
const date = new Intl.DateTimeFormat('sv-SE', {dateStyle: 'medium', timeStyle: 'short'});

function readableAgreement(text) {
    // Keep the published text intact for approval and downloads. Stack table cells on small screens.
    const table = /^\|(.+)\|\r?\n\|(?:\s*-{3,}\s*\|)+\r?\n((?:\|[^\n]+\|(?:\r?\n|$))+)/gm;
    return text.replace(table, (original, header, rows) => {
        const labels = header.split('|').map(cell => cell.trim());
        const entries = rows.trimEnd().split(/\r?\n/).map(row => row.slice(1, -1).split('|').map(cell => cell.trim()));
        if (entries.some(cells => cells.length !== labels.length)) return original;
        return entries.map(([title, ...values]) => {
            const details = values.map((value, index) => labels.length === 2 ? value : `${labels[index + 1]}: ${value}`);
            return [title, ...details].join('\n');
        }).join('\n\n') + '\n';
    });
}

export function configureAgreementReader() {
    const dialog = document.getElementById('agreement-dialog');
    const title = document.getElementById('agreement-dialog-title');
    const content = document.getElementById('agreement-text');
    const status = document.getElementById('agreement-dialog-status');
    let documents = {};
    let request;

    function showText(text) {
        content.textContent = readableAgreement(text);
        content.scrollTop = 0;
        status.hidden = true;
    }

    async function open(button) {
        request?.abort();
        const key = button.dataset.document;
        const documentVersion = button.closest('#processing-agreement') && documents[key];
        title.textContent = key === 'terms' ? 'Allmänna villkor och biträdesavtal' : 'Underbiträden';
        content.textContent = '';
        status.hidden = true;
        button.focus({preventScroll: true});
        dialog.showModal();
        if (documentVersion) {
            showText(`Version ${documentVersion.version}\n\n${documentVersion.text}`);
            return;
        }
        status.textContent = 'Hämtar dokumentet …';
        status.hidden = false;
        const controller = new AbortController();
        request = controller;
        try {
            const response = await fetch('/api/' + key, {cache: 'no-store', signal: controller.signal});
            if (!response.ok) throw new Error();
            const text = await response.text();
            if (!controller.signal.aborted) showText(text);
        } catch {
            if (!controller.signal.aborted) status.textContent = 'Kunde inte hämta dokumentet. Stäng och försök igen.';
        }
    }

    document.querySelectorAll('[data-document]').forEach(button => {
        button.addEventListener('click', () => void open(button));
    });
    document.getElementById('agreement-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const bounds = dialog.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
        if (!dialog.open) request?.abort();
    });
    return {setDocuments(terms, subprocessors) {
        documents = {terms, subprocessors};
    }};
}

export function configureProcessingAgreement(onAccepted, reader) {
    const $ = id => document.getElementById(id);
    const panel = $('processing-agreement');
    const status = $('agreement-status');
    const history = $('agreement-history');
    const form = $('agreement-form');
    const accept = $('agreement-accept');
    const notice = $('agreement-notice');
    let accountId = rememberedAccount()?.accountId;
    let revision = 0;
    let noticeRequest;
    let noticeChecked = false;
    let current;
    let subprocessors;
    let busy = false;

    function showNotice(version) {
        noticeRequest?.abort();
        notice.hidden = !version;
        $('agreement-notice-text').textContent = version
            ? `Nya villkor finns att godkänna. Version ${version}.` : '';
    }

    async function checkNotice() {
        if (noticeChecked || !navigator.onLine || document.documentElement.dataset.sessionState !== 'ready') return;
        noticeChecked = true;
        const controller = new AbortController();
        noticeRequest = controller;
        try {
            const response = await authenticatedFetch(endpoint + '/notice', {
                cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
            });
            if (!response.ok) throw new Error();
            const result = await response.json();
            if (!controller.signal.aborted) showNotice(result.pendingVersion);
        } catch {
            if (!controller.signal.aborted) noticeChecked = false;
        }
    }

    function render(result) {
        current = result.current;
        subprocessors = result.subprocessors;
        reader.setDocuments(current, subprocessors);
        const acceptances = result.acceptances;
        history.replaceChildren();
        for (const acceptance of acceptances) {
            const row = document.createElement('li');
            const text = document.createElement('p');
            text.textContent = `${acceptance.companyName} · Version ${acceptance.version} · Godkänt ${date.format(new Date(acceptance.acceptedAt))}`;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'secondary-button';
            button.textContent = 'Ladda ner avtalet';
            button.addEventListener('click', () => void download(acceptance.id));
            row.append(text, button);
            history.append(row);
        }
        $('agreement-history-section').hidden = !acceptances.length;
        const approved = current && acceptances.some(acceptance =>
            acceptance.version === current.version && acceptance.digest === current.digest);
        showNotice(current && !approved && acceptances.length ? current.version : null);
        form.hidden = !current || approved || !subprocessors;
        $('agreement-version').textContent = current ? `Avtalsversion ${current.version}` : '';
        status.textContent = approved ? 'Du har godkänt den aktuella avtalsversionen.'
            : current && !subprocessors ? 'Kunde inte läsa listan över underbiträden. Öppna avsnittet igen.'
            : current ? '' : 'Inget aktivt biträdesavtal finns för godkännande just nu.';
    }

    async function load() {
        if (busy) return;
        busy = true;
        const started = revision;
        form.hidden = true;
        status.textContent = 'Hämtar biträdesavtal …';
        try {
            const response = await authenticatedFetch(endpoint, {cache: 'no-store', timeoutMs: 10000});
            if (!response.ok) throw new Error();
            const result = await response.json();
            if (started === revision) render(result);
        } catch {
            if (started === revision) status.textContent = 'Kunde inte hämta biträdesavtalet. Öppna avsnittet igen för att försöka på nytt.';
        } finally {
            if (started === revision) busy = false;
        }
    }

    async function download(id) {
        const started = revision;
        try {
            const response = await authenticatedFetch(`${endpoint}/${encodeURIComponent(id)}/copy`,
                {cache: 'no-store', timeoutMs: 10000});
            if (!response.ok) throw new Error();
            const blob = await response.blob();
            if (started !== revision) return;
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'Tidrapporten-avtal.txt';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
            if (started === revision) status.textContent = 'Kunde inte ladda ner avtalet. Försök igen.';
        }
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy || !current || form.hidden) return;
        const started = revision;
        busy = true;
        accept.disabled = true;
        status.textContent = 'Sparar godkännandet …';
        let reload = false;
        let changed = false;
        try {
            const response = await authenticatedFetch(endpoint, {method: 'POST', cache: 'no-store', timeoutMs: 10000,
                headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
                    version: current.version,
                    digest: current.digest,
                    subprocessorVersion: subprocessors.version,
                    companyName: $('agreement-company').value.trim(),
                    organizationNumber: $('agreement-org').value.trim(),
                    representativeName: $('agreement-representative').value.trim(),
                    authorized: $('agreement-authorized').checked
                })});
            if (!response.ok && response.status !== 409) throw new Error();
            if (started !== revision) return;
            changed = response.status === 409;
            reload = true;
            if (changed) $('agreement-authorized').checked = false;
            else {
                showNotice(null);
                form.reset();
            }
        } catch {
            if (started === revision) status.textContent = 'Kunde inte spara godkännandet. Kontrollera uppgifterna och försök igen.';
        } finally {
            if (started === revision) {
                busy = false;
                accept.disabled = false;
            }
        }
        if (reload) {
            await load();
            if (started === revision) {
                if (!changed) onAccepted();
                else if (!form.hidden)
                    status.textContent = 'Avtalet eller listan över underbiträden har uppdaterats. Läs den aktuella versionen innan du godkänner.';
            }
        }
    });

    window.addEventListener('auth-session-changed', event => {
        const next = rememberedAccount()?.accountId;
        if (next === accountId && event.detail !== 'expired') {
            if (event.detail === 'ready') void checkNotice();
            return;
        }
        accountId = next;
        noticeChecked = false;
        revision++;
        busy = false;
        accept.disabled = false;
        form.reset();
        render({current: null, acceptances: []});
        panel.open = false;
        if (event.detail === 'ready') void checkNotice();
    });
    window.addEventListener('online', checkNotice);
    void checkNotice();
    panel.addEventListener('toggle', () => { if (panel.open) void load(); });
    return {refreshIfOpen() { if (panel.open) void load(); }, open() {
        panel.open = true;
        panel.scrollIntoView({block: 'start'});
        panel.querySelector('summary').focus();
    }};
}
