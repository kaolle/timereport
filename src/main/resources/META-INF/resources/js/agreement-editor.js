import {authenticatedFetch, rememberedAccount} from './auth.js';

const endpoint = '/api/admin/processing-agreement';

export function configureAgreementEditor(showAdministration) {
    const $ = id => document.getElementById(id);
    const shortcut = $('agreement-admin-open');
    const terms = editor('agreement', endpoint, 'Version {version} är publicerad och kan godkännas under Konto.');
    const list = editor('subprocessors', endpoint + '/subprocessors', 'Listan har publicerats i version {version}.');
    let revision = 0;
    let accountId;

    function updateAccess() {
        const session = document.documentElement.dataset.sessionState;
        if (session === 'checking' || session === 'unavailable') return;
        const account = rememberedAccount();
        const next = session === 'ready' && account?.roles?.includes('admin')
            ? account.accountId : null;
        shortcut.hidden = !next;
        if (next === accountId) return;
        accountId = next;
        revision++;
        terms.reset();
        list.reset();
    }

    function editor(prefix, path, successMessage) {
        const open = $(prefix + '-editor-open');
        const form = $(prefix + '-editor');
        const version = $(prefix + '-publication-version');
        const text = $(prefix + '-publication-text');
        const status = $(prefix + '-publication-status');
        const publicationError = $(prefix + '-publication-error');
        const progress = $(prefix + '-publication-progress');
        const publish = $(prefix + '-publish');
        function reset() {
            publish.disabled = false;
            form.reset();
            form.hidden = true;
            open.disabled = false;
            open.setAttribute('aria-expanded', 'false');
            status.textContent = '';
            publicationError.hidden = true;
            progress.hidden = true;
        }

        async function openEditor() {
            if (!accountId || open.disabled) return;
            if (!form.hidden) {
                version.focus();
                return;
            }
            const started = revision;
            open.disabled = true;
            status.textContent = 'Hämtar aktuell version …';
            try {
                const response = await authenticatedFetch(path, {cache: 'no-store', timeoutMs: 10000});
                if (!response.ok) throw new Error();
                const result = await response.json();
                if (started !== revision) return;
                text.value = result.text;
                form.hidden = false;
                publish.disabled = false;
                open.setAttribute('aria-expanded', 'true');
                status.textContent = result.currentVersion ? `Publicerad version: ${result.currentVersion}.` : 'Inget avtal är publicerat ännu.';
                version.focus();
            } catch {
                if (started === revision) status.textContent = 'Kunde inte hämta aktuell version. Försök igen.';
            } finally {
                if (started === revision) open.disabled = false;
            }
        }

        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (!accountId || form.hidden || publish.disabled) return;
            const started = revision;
            publish.disabled = true;
            publicationError.hidden = true;
            progress.textContent = 'Publicerar …';
            progress.hidden = false;
            try {
                const response = await authenticatedFetch(path, {method: 'POST', cache: 'no-store', timeoutMs: 10000,
                    headers: {'Content-Type': 'application/json'}, body: JSON.stringify({version: version.value.trim(), text: text.value})});
                const result = await response.json().catch(() => null);
                if (!response.ok) throw new Error(result?.message || (response.status === 400
                    ? 'Kontrollera versionsnamnet och att utkastmarkeringen och alla platshållare är borttagna.'
                    : 'Publiceringen misslyckades.'));
                if (!result?.version) throw new Error('Publiceringen kunde inte bekräftas.');
                if (started !== revision) return;
                status.textContent = successMessage.replace('{version}', result.version);
                form.reset();
                form.hidden = true;
                open.setAttribute('aria-expanded', 'false');
                open.focus();
            } catch (error) {
                if (started === revision) {
                    publicationError.textContent = error.message || 'Kunde inte publicera avtalet. Försök igen.';
                    publicationError.hidden = false;
                    publicationError.focus();
                }
            } finally {
                if (started === revision) {
                    progress.hidden = true;
                    publish.disabled = false;
                }
            }
        });

        open.addEventListener('click', openEditor);
        return {reset, openEditor};
    }

    window.addEventListener('auth-session-changed', updateAccess);
    updateAccess();
    shortcut.addEventListener('click', () => {
        showAdministration();
        void terms.openEditor();
    });
}
