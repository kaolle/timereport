import {authenticatedFetch, rememberedAccount} from './auth.js';

const money = new Intl.NumberFormat('sv-SE', {style: 'currency', currency: 'SEK'});
const date = value => new Intl.DateTimeFormat('sv-SE', {dateStyle: 'long', timeZone: 'Europe/Stockholm'}).format(new Date(value));
const period = plan => plan === 'MONTHLY' ? 'månad' : 'år';

export function configureSubscription() {
    const $ = id => document.getElementById(id);
    const view = $('account-view');
    const panel = $('subscription-sandbox');
    const status = $('subscription-sandbox-status');
    const monthly = $('subscription-buy-monthly');
    const yearly = $('subscription-buy-yearly');
    const manage = $('subscription-manage');
    const cancel = $('subscription-cancel');
    const showPrices = $('subscription-show-prices');
    let pricesExpanded = false;
    let pending = false;
    let loading = false;
    let latest;
    let offers = [];
    let accountId = rememberedAccount()?.accountId;
    let revision = 0;
    let checked = false;
    let returnRefreshes = 0;
    let returnTimer;
    let awaitingPayment = false;

    function hasCurrentSubscription() {
        return awaitingPayment || latest && (['PENDING', 'ACTIVE', 'PAST_DUE'].includes(latest.status)
            || latest.paidUntil && new Date(latest.paidUntil).getTime() > Date.now());
    }

    function offerVisibility() {
        $('subscription-payment-pending').hidden = !awaitingPayment && latest?.status !== 'PENDING';
        const sandbox = latest?.sandboxCheckoutAvailable === true;
        const active = Boolean(hasCurrentSubscription());
        showPrices.hidden = !sandbox || !active;
        showPrices.textContent = pricesExpanded ? 'Dölj nya priser' : 'Se nya priser';
        showPrices.setAttribute('aria-expanded', String(pricesExpanded));
        $('subscription-offers').hidden = !sandbox || active && !pricesExpanded;
        $('subscription-price-help').hidden = !sandbox || !active || !pricesExpanded;
        $('subscription-price-help').textContent = awaitingPayment || latest?.status === 'PENDING'
            ? 'Ditt köp behandlas. Vänta tills betalningen är bekräftad innan du försöker köpa ett nytt abonnemang.'
            : 'De här priserna gäller nya köp. Ditt nuvarande pris ändras inte. Du kan köpa ett nytt abonnemang när ditt nuvarande abonnemang är avslutat och din betalda period har löpt ut.'
                + (latest?.portalAvailable && !latest.cancelAtPeriodEnd && latest.status !== 'CANCELED'
                    ? ' Säg upp via Hantera abonnemang för att stoppa nästa förnyelse.' : '');
        monthly.hidden = yearly.hidden = active;
    }

    function controls() {
        const active = hasCurrentSubscription();
        const unavailable = pending || loading || !checked || !navigator.onLine;
        monthly.disabled = unavailable || active || !offers.some(offer => offer.plan === 'MONTHLY');
        yearly.disabled = unavailable || active || !offers.some(offer => offer.plan === 'YEARLY');
        manage.disabled = cancel.disabled = unavailable;
        $('subscription-status-refresh').disabled = pending || loading || !navigator.onLine;
    }

    function detail(label, value) {
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        $('subscription-details').append(dt, dd);
    }

    function clear() {
        clearTimeout(returnTimer);
        returnRefreshes = 0;
        awaitingPayment = false;
        latest = undefined;
        offers = [];
        checked = false;
        pricesExpanded = false;
        offerVisibility();
        $('subscription-details').replaceChildren();
        $('subscription-details').hidden = true;
        $('subscription-offers').hidden = $('subscription-purchase-terms').hidden = $('subscription-renewal-info').hidden = true;
        $('subscription-test-mode').hidden = manage.hidden = cancel.hidden = $('subscription-portal-help').hidden = true;
        status.textContent = '';
        controls();
    }

    function render(subscription) {
        latest = subscription;
        checked = true;
        offers = Array.isArray(subscription.offers) ? subscription.offers : [];
        const state = subscription.status || 'NONE';
        if (['ACTIVE', 'PAST_DUE', 'CANCELED'].includes(state)) awaitingPayment = false;
        const sandbox = subscription.sandboxCheckoutAvailable === true;
        $('subscription-test-mode').hidden = !sandbox;
        $('subscription-purchase-terms').hidden = $('subscription-renewal-info').hidden = !sandbox;
        if (!hasCurrentSubscription()) pricesExpanded = false;
        offerVisibility();
        manage.hidden = subscription.portalAvailable !== true;
        cancel.hidden = manage.hidden || subscription.cancelAtPeriodEnd === true || !['ACTIVE', 'PAST_DUE'].includes(state);
        $('subscription-portal-help').hidden = manage.hidden;
        for (const [plan, suffix] of [['MONTHLY', 'monthly'], ['YEARLY', 'yearly']]) {
            const offer = offers.find(value => value.plan === plan);
            $(`subscription-${suffix}-price`).textContent = offer ? `${money.format(offer.totalIncludingVat)} / ${period(plan)}` : 'Priset är inte tillgängligt ännu.';
            $(`subscription-${suffix}-vat`).textContent = offer ? `Inklusive ${offer.vatPercent} % moms${offer.vatInclusive ? '' : ` (${money.format(offer.amount)} exklusive moms)`}.` : '';
        }
        $('subscription-details').replaceChildren();
        $('subscription-details').hidden = false;
        detail('Plan', subscription.plan ? subscription.plan === 'MONTHLY' ? 'Månadsabonnemang' : 'Årsabonnemang'
            : awaitingPayment || state === 'PENDING' ? 'Inväntar betalningsbekräftelse' : 'Inget betalt abonnemang');
        if (subscription.ownerAccess) detail('Särskild åtkomst', 'Ägaråtkomst till Fakturering');
        if (subscription.currentPrice) detail('Ditt pris', `${money.format(subscription.currentPrice.totalIncludingVat)} per ${period(subscription.currentPrice.plan)}, inklusive moms`);
        if (subscription.paidUntil) detail('Betalt till', date(subscription.paidUntil));
        if (subscription.nextBillingAt && !subscription.cancelAtPeriodEnd) detail('Nästa debitering', date(subscription.nextBillingAt));
        if (state === 'PAST_DUE') {
            status.textContent = subscription.graceUntil ? `Förnyelsen är inte betald. Betala före ${date(subscription.graceUntil)} för att behålla abonnemanget.`
                : 'Förnyelsen är inte betald. Öppna Hantera abonnemang för att kontrollera betalningen.';
        } else if (state === 'PENDING' || awaitingPayment) {
            status.textContent = 'Betalningen behandlas. Uppdatera status om en stund. Fakturering öppnas när betalningen är bekräftad.';
        } else if (subscription.paidUntil && ['ACTIVE', 'CANCELED'].includes(state) && new Date(subscription.paidUntil).getTime() > Date.now()) {
            status.textContent = subscription.cancelAtPeriodEnd || state === 'CANCELED'
                ? `Abonnemanget är uppsagt och förnyas inte. Betalt till ${date(subscription.paidUntil)}.`
                : `Abonnemanget är betalt till ${date(subscription.paidUntil)} och förnyas automatiskt.`;
        } else if (state === 'CANCELED') {
            status.textContent = 'Abonnemanget är avslutat. Du kan starta ett nytt abonnemang.';
        } else if (subscription.ownerAccess) {
            status.textContent = 'Du har ägaråtkomst till Fakturering utan att köpa ett abonnemang.';
        } else {
            status.textContent = sandbox ? 'Välj ett abonnemang för Fakturering. Tidregistrering och månadsrapport är gratis.'
                : 'Abonnemangsköp är inte tillgängligt för ditt konto ännu. Du kan fortsätta registrera tid som vanligt.';
        }
        controls();
    }

    async function refreshIfOpen(synchronize = false) {
        if (view.hidden || pending || loading) return;
        if (!navigator.onLine) {
            checked = false;
            status.textContent = 'Anslut till nätet för att kontrollera eller ändra abonnemanget. Tidregistrering fungerar offline.';
            controls();
            return;
        }
        loading = true;
        const started = revision;
        const returning = returnRefreshes > 0;
        if (returning) returnRefreshes--;
        clearTimeout(returnTimer);
        const synchronizeWithStripe = synchronize || returning;
        let retryReturn = false;
        const refreshButton = $('subscription-status-refresh');
        refreshButton.textContent = 'Uppdaterar abonnemangsstatus …';
        status.textContent = synchronizeWithStripe ? 'Kontrollerar abonnemanget hos Stripe …' : 'Hämtar abonnemangsstatus …';
        controls();
        try {
            const response = await authenticatedFetch(synchronizeWithStripe ? '/api/subscription/refresh' : '/api/subscription', {
                method: synchronizeWithStripe ? 'POST' : 'GET', cache: 'no-store', timeoutMs: synchronizeWithStripe ? 30000 : 10000});
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.message || 'Abonnemanget kunde inte hämtas. Försök igen.');
            if (started === revision) {
                render(result);
                if (synchronize) status.textContent = `Abonnemangsstatus uppdaterad. ${status.textContent}`;
                retryReturn = returning && ['NONE', 'PENDING'].includes(result.status) && returnRefreshes > 0;
                if (!retryReturn) returnRefreshes = 0;
                else status.textContent = 'Betalningen behandlas. Kontrollerar automatiskt igen om en stund …';
            }
        } catch (error) {
            if (started === revision) {
                checked = false;
                returnRefreshes = 0;
                status.textContent = error.message || 'Abonnemanget kunde inte hämtas. Tidregistrering fungerar fortfarande.';
            }
        } finally {
            loading = false;
            refreshButton.textContent = 'Uppdatera abonnemangsstatus';
            controls();
            if (started === revision && retryReturn)
                returnTimer = setTimeout(() => void refreshIfOpen(), 2000);
        }
    }

    async function navigate(path, expectedHost, body) {
        if (pending || !checked || !navigator.onLine) return;
        pending = true;
        const started = revision;
        controls();
        status.textContent = expectedHost === 'checkout.stripe.com' ? 'Öppnar Stripe Checkout …' : 'Öppnar Stripe kundportal …';
        let destination;
        try {
            const response = await authenticatedFetch(path, {method: 'POST', cache: 'no-store', timeoutMs: 30000,
                headers: body ? {'Content-Type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.message || (body ? 'Köpet kunde inte startas.' : 'Kundportalen kunde inte öppnas.'));
            const url = new URL(result.url);
            if (url.protocol !== 'https:' || url.hostname !== expectedHost || url.username || url.password)
                throw new Error('Stripe returnerade en ogiltig länk.');
            if (started === revision) destination = url.href;
        } catch (error) {
            if (started === revision) status.textContent = error.message || 'Stripe kunde inte nås. Försök igen.';
        } finally { pending = false; controls(); }
        if (destination) window.location.assign(destination);
    }

    monthly.addEventListener('click', () => { if (!monthly.disabled) void navigate('/api/subscription/checkout', 'checkout.stripe.com', {plan: 'MONTHLY', expectedPriceModelId: offers.find(offer => offer.plan === 'MONTHLY').id}); });
    yearly.addEventListener('click', () => { if (!yearly.disabled) void navigate('/api/subscription/checkout', 'checkout.stripe.com', {plan: 'YEARLY', expectedPriceModelId: offers.find(offer => offer.plan === 'YEARLY').id}); });
    for (const button of [manage, cancel]) button.addEventListener('click', () => {
        if (!button.disabled && !button.hidden) void navigate('/api/subscription/portal', 'billing.stripe.com');
    });
    $('subscription-status-refresh').addEventListener('click', () => void refreshIfOpen(true));
    showPrices.addEventListener('click', () => {
        pricesExpanded = !pricesExpanded;
        offerVisibility();
    });
    for (const event of ['focus', 'pageshow', 'online']) window.addEventListener(event, () => void refreshIfOpen());
    window.addEventListener('offline', () => void refreshIfOpen());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshIfOpen(); });
    window.addEventListener('auth-session-changed', event => {
        const next = rememberedAccount()?.accountId;
        if (next !== accountId || event.detail === 'expired') { revision++; clear(); accountId = next; }
        if (event.detail === 'ready') void refreshIfOpen();
    });
    clear();
    const returnedFromStripe = new URLSearchParams(window.location.search).get('subscription');
    if (['processing', 'returned'].includes(returnedFromStripe)) returnRefreshes = 6;
    if (returnedFromStripe === 'processing') {
        awaitingPayment = true;
        offerVisibility();
        controls();
    }
    return {refreshIfOpen};
}
