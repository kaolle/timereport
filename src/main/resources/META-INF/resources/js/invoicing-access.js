import {authenticatedFetch} from './auth.js';

export function configureInvoicingAccess(onAvailable) {
    const view = document.getElementById('invoicing-view');
    const notice = document.getElementById('invoicing-coming-soon');
    const title = document.getElementById('invoicing-availability-title');
    const message = document.getElementById('invoicing-availability-message');
    const retry = document.getElementById('invoicing-availability-retry');
    const subscribe = document.getElementById('invoicing-subscription-open');
    let pending = false;
    let preserveDraft = false;

    function required() {
        title.textContent = 'Abonnemang krävs för fakturering';
        message.textContent = 'För att använda Fakturering behöver du ett betalt abonnemang. Öppna Abonnemang för att köpa eller hantera det. Dina formuläruppgifter finns kvar och du kan fortsätta registrera tid och se månadsrapporter som vanligt.';
        subscribe.hidden = false;
    }

    window.addEventListener('subscription-required', () => {
        preserveDraft = !view.classList.contains('invoicing-restricted') || preserveDraft;
        view.classList.add('invoicing-restricted');
        notice.hidden = false;
        required();
    });

    async function refreshIfOpen() {
        if (view.hidden || pending) return;
        pending = true;
        const wasAvailable = !view.classList.contains('invoicing-restricted');
        if (!wasAvailable) notice.hidden = false;
        subscribe.hidden = true;
        title.textContent = 'Kontrollerar fakturering';
        message.textContent = 'Kontrollerar åtkomst …';
        try {
            const response = await authenticatedFetch('/api/subscription', {cache: 'no-store', timeoutMs: 10000});
            if (!response.ok) throw new Error();
            const subscription = await response.json();
            if (subscription.invoicingAvailable === true && subscription.entitled === true) {
                view.classList.remove('invoicing-restricted');
                notice.hidden = true;
                if (!wasAvailable && !preserveDraft) void onAvailable();
                preserveDraft = false;
            } else if (subscription.invoicingAvailable === true
                || subscription.invoicingBlockReason === 'SUBSCRIPTION_REQUIRED') {
                preserveDraft = preserveDraft || wasAvailable;
                view.classList.add('invoicing-restricted');
                notice.hidden = false;
                required();
            } else if (subscription.invoicingAvailable === false) {
                view.classList.add('invoicing-restricted');
                notice.hidden = false;
                title.textContent = 'Fakturering kommer snart';
                message.textContent = 'Faktureringen planeras att öppna kring årsskiftet. Du kan redan nu registrera tid och kundkoder.';
            } else {
                throw new Error();
            }
        } catch {
            if (!wasAvailable) view.classList.add('invoicing-restricted');
            notice.hidden = false;
            title.textContent = 'Faktureringen kan inte öppnas just nu';
            message.textContent = 'Kunde inte kontrollera åtkomsten. Anslut till nätet och försök igen.';
        } finally {
            pending = false;
        }
    }

    retry.addEventListener('click', () => void refreshIfOpen());
    for (const event of ['focus', 'pageshow', 'online']) window.addEventListener(event, () => void refreshIfOpen());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshIfOpen(); });
    return {refreshIfOpen};
}
