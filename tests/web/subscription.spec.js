import {expect, test} from '@playwright/test';

const monthly = {id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Månad', plan: 'MONTHLY', amount: 49,
    vatPercent: 25, vatInclusive: false, totalIncludingVat: 61.25};
const yearly = {...monthly, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'År', plan: 'YEARLY', amount: 499, totalIncludingVat: 623.75};
const account = {accountId: '11111111-1111-4111-8111-111111111111', email: 'buyer@example.test'};
const pendingNotice = 'Vi väntar på betalningsbekräftelse. Fakturering öppnas när betalningen är bekräftad. Du behöver inte starta ett nytt köp.';

async function setup(page, context, subscription = {}) {
    const state = {status: {status: 'NONE', entitled: false, invoicingAvailable: false,
        invoicingBlockReason: 'SUBSCRIPTION_REQUIRED', sandboxCheckoutAvailable: true,
        portalAvailable: false, offers: [monthly, yearly], ...subscription}, calls: [], fail: false};
    await context.route('**/api/**', route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        state.calls.push({path, method: request.method(), body: request.postDataJSON()});
        if (path === '/api/auth/refresh') return route.fulfill({json: {account, accessToken: 'test-token', expiresIn: 300}});
        if (path === '/api/subscription' || path === '/api/subscription/refresh')
            return route.fulfill(state.fail ? {status: 503, json: {}} : {json: state.status});
        if (path === '/api/subscription/portal') return route.fulfill({json: {url: 'https://billing.stripe.com/p/session/test'}});
        if (path === '/api/subscription/checkout') return route.fulfill({status: 409, json: {message: 'Priset har ändrats. Uppdatera abonnemangsstatus.'}});
        return route.fulfill({json: []});
    });
    await page.goto('/');
    await expect(page.locator('#main')).toBeVisible();
    await expect(page.locator('#offline-readiness')).toContainText('Redo utan nät');
    return state;
}

async function openSubscription(page) {
    await page.getByRole('button', {name: 'Konto', exact: true}).click();
    await expect(page.locator('#subscription-sandbox')).toBeVisible();
}

test('agreement acceptance unlocks checkout and can be downloaded from the account', async ({page, context}) => {
    const terms = {version: '2026-12', digest: 'a'.repeat(64),
        text: 'Personuppgiftsbiträdesavtal för Tidrapporten.\n' + 'Avtalsvillkor\n'.repeat(80) + 'Slut.'};
    let acceptance;
    const state = await setup(page, context, {checkoutBlockReason: 'PROCESSING_AGREEMENT_REQUIRED'});
    await context.route('**/api/processing-agreement/notice', route =>
        route.fulfill({json: {pendingVersion: acceptance ? null : terms.version}}));
    await page.reload();
    await context.route('**/api/subscription/checkout', route => acceptance
        ? route.fulfill({json: {url: 'https://checkout.stripe.com/c/pay/test'}})
        : route.fulfill({status: 409, json: {code: 'PROCESSING_AGREEMENT_REQUIRED', message: 'Godkänn biträdesavtalet.'}}));
    await context.route('https://checkout.stripe.com/**', route =>
        route.fulfill({contentType: 'text/html', body: '<h1>Checkout</h1>'}));
    await context.route('**/api/processing-agreement', route => {
        if (route.request().method() === 'GET')
            return route.fulfill({json: {current: terms, subprocessors: {version: '2026-12-26', text: 'Neon'},
                acceptances: [acceptance || {version: '2025-12', digest: 'b'.repeat(64), companyName: 'Testföretaget AB',
                    acceptedAt: '2025-12-18T12:00:00Z'}]}});
        expect(route.request().postDataJSON()).toEqual({
            version: terms.version, digest: terms.digest, subprocessorVersion: '2026-12-26', companyName: 'Testföretaget AB',
            organizationNumber: '556000-0000', representativeName: 'Kontakt Test', authorized: true
        });
        acceptance = {id: 'receipt', version: terms.version, digest: terms.digest,
            companyName: 'Testföretaget AB', acceptedAt: '2026-12-18T12:00:00Z'};
        state.status.checkoutBlockReason = null;
        return route.fulfill({json: acceptance});
    });
    await context.route('**/api/processing-agreement/receipt/copy', route =>
        route.fulfill({contentType: 'text/plain', body: terms.text}));
    await expect(page.locator('#agreement-notice')).toContainText('Version 2026-12');
    await page.getByRole('button', {name: 'Granska avtalet'}).click();
    await expect(page.locator('#processing-agreement')).toHaveJSProperty('open', true);
    await expect(page.locator('#subscription-buy-monthly')).toBeHidden();
    const form = page.locator('#agreement-form');
    await form.getByLabel('Företagsnamn', {exact: true}).fill('Testföretaget AB');
    const history = page.locator('#agreement-history-section');
    await expect(history).toContainText('Version 2025-12');
    expect(await form.evaluate(element => element.nextElementSibling.id)).toBe('agreement-history-section');
    const dialog = page.locator('#agreement-dialog');
    const termsButton = page.getByRole('button', {name: 'Läs allmänna villkor, dataskyddspolicy och biträdesavtal'});
    await termsButton.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#agreement-text')).toContainText(terms.text);
    const content = dialog.locator('#agreement-text');
    await content.evaluate(element => { element.scrollTop = element.scrollHeight; });
    expect(await content.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await expect(dialog.getByRole('button', {name: 'Stäng'})).toBeInViewport();
    await dialog.getByRole('button', {name: 'Stäng'}).click();
    await expect(termsButton).toBeFocused();
    await page.getByRole('button', {name: 'Lista över underbiträden'}).click();
    await expect(dialog).toContainText('Neon');
    expect(await content.evaluate(element => element.scrollTop)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(form.getByLabel('Företagsnamn', {exact: true})).toHaveValue('Testföretaget AB');
    await form.getByLabel('Organisationsnummer', {exact: true}).fill('556000-0000');
    await form.getByLabel('Ditt namn', {exact: true}).fill('Kontakt Test');
    await form.getByRole('checkbox', {name: /Jag är behörig/}).check();
    await form.getByRole('button', {name: 'Godkänn villkoren och biträdesavtalet', exact: true}).click();
    await expect(page.locator('#agreement-status')).toContainText('Du har godkänt');
    await expect(page.locator('#agreement-notice')).toBeHidden();
    await expect(page.locator('#agreement-form')).toBeHidden();
    await expect(page.getByText('Godkänn avtalet för ditt företag innan du väljer abonnemang.')).toBeHidden();
    await expect(history).toContainText('Version 2026-12');
    const download = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Ladda ner avtalet', exact: true}).click();
    expect((await download).suggestedFilename()).toBe('Tidrapporten-avtal.txt');
    await page.locator('#subscription-buy-monthly').click();
    await expect(page).toHaveURL('https://checkout.stripe.com/c/pay/test');
});

test('an unpublished agreement hides purchase controls and an account without a subscription has no portal', async ({page, context}) => {
    const state = await setup(page, context, {checkoutBlockReason: 'PROCESSING_AGREEMENT_UNPUBLISHED'});
    await openSubscription(page);
    await expect(page.locator('#subscription-agreement-help')).toHaveText('Abonnemangsköp öppnar när biträdesavtalet har publicerats.');
    await expect(page.locator('#subscription-buy-monthly')).toBeHidden();
    await expect(page.locator('#subscription-buy-yearly')).toBeHidden();
    await expect(page.getByRole('button', {name: 'Hantera abonnemang', exact: true})).toBeHidden();
    expect(state.calls.some(call => call.path.endsWith('/checkout') || call.path.endsWith('/portal'))).toBe(false);
});

test('locked invoicing leads to mobile subscription prices, VAT and renewal terms before purchase', async ({page, context}) => {
    const state = await setup(page, context);
    await page.getByRole('button', {name: 'Fakturering', exact: true}).click();
    await page.getByRole('button', {name: 'Visa abonnemang', exact: true}).click();
    await expect(page.locator('#account-view')).toBeVisible();
    await expect(page.locator('#subscription-monthly-price')).toContainText('61,25');
    await expect(page.locator('#subscription-monthly-vat')).toContainText('25 % moms');
    await expect(page.locator('#subscription-yearly-price')).toContainText('623,75');
    await expect(page.locator('#subscription-renewal-info')).toBeVisible();
    await expect(page.locator('#subscription-renewal-info')).toContainText('förnyas automatiskt');
    await page.locator('#subscription-sandbox-title').scrollIntoViewIfNeeded();
    await page.screenshot({path: '/tmp/stage4-subscription-mobile.png'});
    await page.getByText('Så fungerar abonnemanget', {exact: true}).click();
    await expect(page.locator('#subscription-purchase-terms')).toContainText('förnyas automatiskt');
    await expect(page.locator('#subscription-purchase-terms')).toContainText('sju dagar');
    await page.locator('#subscription-buy-monthly').click();
    await expect(page.locator('#subscription-sandbox-status')).toContainText('Priset har ändrats');
    expect(state.calls.find(call => call.path.endsWith('/checkout')).body).toEqual({plan: 'MONTHLY', expectedPriceModelId: monthly.id});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('existing customer keeps their own price and can cancel through the account-scoped portal', async ({page, context}) => {
    const state = await setup(page, context, {status: 'ACTIVE', plan: 'MONTHLY', paidUntil: '2027-01-24T12:00:00Z',
        nextBillingAt: '2027-01-24T12:00:00Z', entitled: true, currentPrice: {...monthly, totalIncludingVat: 50}, portalAvailable: true});
    await context.route('https://billing.stripe.com/**', route => route.fulfill({contentType: 'text/html', body: '<h1>Stripe kundportal</h1>'}));
    await openSubscription(page);
    await expect(page.locator('#subscription-details')).toContainText('50,00');
    await expect(page.locator('#subscription-details')).toContainText('Nästa debitering');
    await expect(page.locator('#subscription-buy-monthly')).toBeDisabled();
    await page.setViewportSize({width: 1280, height: 1000});
    await page.locator('#subscription-sandbox-title').scrollIntoViewIfNeeded();
    await page.screenshot({path: '/tmp/stage4-subscription-desktop.png'});
    await page.getByRole('button', {name: 'Säg upp abonnemang', exact: true}).click();
    await expect(page).toHaveURL('https://billing.stripe.com/p/session/test');
    expect(state.calls.find(call => call.path.endsWith('/portal')).body).toBeNull();
    state.status.cancelAtPeriodEnd = true;
    state.status.nextBillingAt = null;
    await page.goto('/?subscription=returned');
    await expect(page.locator('#subscription-sandbox-status')).toContainText('uppsagt');
    await expect(page.locator('#subscription-details')).toContainText('24 januari 2027');
    await expect(page.locator('#subscription-cancel')).toBeHidden();
    await expect(page.locator('#subscription-details')).not.toContainText('Nästa debitering');
});

test('billing failures disable purchases while offline time registration remains usable', async ({page, context}) => {
    const state = await setup(page, context);
    await openSubscription(page);
    await expect(page.locator('#subscription-buy-monthly')).toBeEnabled();
    state.fail = true;
    await page.getByRole('button', {name: 'Uppdatera abonnemangsstatus', exact: true}).click();
    await expect(page.locator('#subscription-sandbox-status')).toContainText('kunde inte hämtas');
    await expect(page.locator('#subscription-buy-monthly')).toBeDisabled();
    await context.setOffline(true);
    await page.getByRole('button', {name: 'Tider', exact: true}).click();
    await page.locator('.week-day.today').click();
    await expect(page.locator('#start')).toBeEditable();
    await page.locator('#start').fill('08:00');
    await page.locator('#end').fill('17:00');
    await expect(page.locator('#autosave-status')).toContainText('Sparad lokalt');
});

test('manual refresh checks Stripe and shows progress and updated paid subscription details', async ({page, context}) => {
    const state = await setup(page, context);
    await openSubscription(page);
    await expect(page.locator('#subscription-buy-monthly')).toBeEnabled();
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    await context.route('**/api/subscription/refresh', async route => {
        expect(route.request().method()).toBe('POST');
        await pending;
        return route.fulfill({json: {...state.status, status: 'ACTIVE', plan: 'MONTHLY',
            currentPrice: monthly, paidUntil: '2027-01-24T12:00:00Z', nextBillingAt: '2027-01-24T12:00:00Z'}});
    });
    await page.locator('#subscription-status-refresh').click();
    try {
        await expect(page.locator('#subscription-sandbox-status')).toHaveText('Kontrollerar abonnemanget hos Stripe …');
        await expect(page.locator('#subscription-status-refresh')).toBeDisabled();
        await expect(page.locator('#subscription-status-refresh')).toHaveText('Uppdaterar abonnemangsstatus …');
    } finally { finish(); }
    await expect(page.locator('#subscription-sandbox-status')).toContainText('Abonnemangsstatus uppdaterad.');
    await expect(page.locator('#subscription-details')).toContainText('Månadsabonnemang');
    await expect(page.locator('#subscription-details')).toContainText('61,25');
    await expect(page.locator('#subscription-details')).toContainText('Betalt till');
    await expect(page.locator('#subscription-details')).toContainText('Nästa debitering');
    await expect(page.locator('#subscription-details')).toContainText('24 januari 2027');
    await expect(page.locator('#subscription-status-refresh')).toBeEnabled();
});

test('manual refresh displays the server error when Stripe cannot be reached', async ({page, context}) => {
    await setup(page, context);
    await openSubscription(page);
    await expect(page.locator('#subscription-buy-monthly')).toBeEnabled();
    await context.route('**/api/subscription/refresh', route => route.fulfill({status: 503,
        json: {message: 'Stripe kunde inte nås. Försök igen.'}}));
    await page.locator('#subscription-status-refresh').click();
    await expect(page.locator('#subscription-sandbox-status')).toHaveText('Stripe kunde inte nås. Försök igen.');
    await expect(page.locator('#subscription-status-refresh')).toBeEnabled();
    await expect(page.locator('#subscription-buy-monthly')).toBeDisabled();
});

test('ended subscriptions can buy again and owner access does not pretend to be a paid plan', async ({page, context}) => {
    const state = await setup(page, context, {status: 'CANCELED', plan: 'MONTHLY', paidUntil: '2020-01-01T00:00:00Z'});
    await openSubscription(page);
    await expect(page.locator('#subscription-sandbox-status')).toContainText('avslutat');
    await expect(page.locator('#subscription-buy-yearly')).toBeEnabled();
    state.status = {...state.status, status: 'NONE', ownerAccess: true, plan: null, paidUntil: null, entitled: true};
    await page.locator('#subscription-status-refresh').click();
    await expect(page.locator('#subscription-sandbox-status')).toContainText('ägaråtkomst');
    await expect(page.locator('#subscription-details')).toContainText('Inget betalt abonnemang');
});

for (const status of ['ACTIVE', 'PAST_DUE', 'CANCELED', 'PENDING']) {
    test(`${status}: current subscription hides new prices until requested and offers no purchase buttons`, async ({page, context}, testInfo) => {
        const state = await setup(page, context, {status, plan: 'MONTHLY', portalAvailable: true,
            paidUntil: status === 'PENDING' ? null : '2027-01-24T12:00:00Z',
            currentPrice: {...monthly, totalIncludingVat: 99}, cancelAtPeriodEnd: status === 'CANCELED'});
        await openSubscription(page);
        await expect(page.locator('#subscription-details')).toContainText('99,00');
        await expect(page.locator('#subscription-offers')).toBeHidden();
        const toggle = page.getByRole('button', {name: 'Se nya priser', exact: true});
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        if (status === 'ACTIVE') await page.screenshot({path: testInfo.outputPath('current-subscription-mobile.png'), fullPage: true});
        await toggle.click();
        await expect(page.locator('#subscription-offers')).toBeVisible();
        await expect(page.locator('#subscription-monthly-price')).toContainText('61,25');
        const priceHelp = page.locator('#subscription-price-help');
        if (status === 'PENDING') await expect(priceHelp).toBeHidden();
        else await expect(priceHelp).toContainText('din betalda period har löpt ut');
        await expect(page.locator('#subscription-buy-monthly')).toBeHidden();
        await expect(page.locator('#subscription-buy-yearly')).toBeHidden();
        await page.getByRole('button', {name: 'Dölj nya priser', exact: true}).click();
        await expect(page.locator('#subscription-offers')).toBeHidden();
        expect(state.calls.filter(call => call.path.endsWith('/checkout'))).toHaveLength(0);

        state.status = {...state.status, status: 'CANCELED', paidUntil: '2020-01-01T00:00:00Z'};
        await page.locator('#subscription-status-refresh').click();
        await expect(page.locator('#subscription-show-prices')).toBeHidden();
        await expect(page.locator('#subscription-offers')).toBeVisible();
        await expect(page.locator('#subscription-buy-monthly')).toBeVisible();
        await expect(page.locator('#subscription-buy-monthly')).toBeEnabled();
    });
}

for (const returnType of ['processing', 'returned']) {
    test(`Stripe ${returnType} return automatically synchronizes without clicking refresh`, async ({page, context}) => {
        const state = await setup(page, context);
        let synchronizations = 0;
        await context.route('**/api/subscription/refresh', route => {
            synchronizations++;
            expect(route.request().method()).toBe('POST');
            state.status = {...state.status, status: 'ACTIVE', plan: 'MONTHLY', currentPrice: monthly,
                paidUntil: '2027-01-24T12:00:00Z', nextBillingAt: '2027-01-24T12:00:00Z'};
            return route.fulfill({json: state.status});
        });
        await page.goto(`/?subscription=${returnType}`);
        await expect(page.locator('#account-view')).toBeVisible();
        await expect(page.locator('#subscription-sandbox-status')).toContainText('betalt till');
        await expect(page.locator('#subscription-details')).toContainText('61,25');
        await expect(page.locator('#subscription-details')).toContainText('Nästa debitering');
        await expect(page).toHaveURL(/\/$/);
        expect(synchronizations).toBe(1);
    });
}

test('return from checkout retries while payment is pending and shows the confirmed subscription automatically', async ({page, context}) => {
    // Keep the retry timer paused until the test has observed the pending state.
    const pausedAt = new Date();
    await page.clock.install({time: pausedAt.getTime() - 60_000});
    await page.clock.pauseAt(pausedAt);
    const state = await setup(page, context);
    let synchronizations = 0;
    await context.route('**/api/subscription/refresh', route => {
        synchronizations++;
        const paid = synchronizations > 1;
        return route.fulfill({json: {...state.status, status: paid ? 'ACTIVE' : 'PENDING', plan: 'YEARLY',
            currentPrice: paid ? yearly : null, paidUntil: paid ? '2027-11-24T12:00:00Z' : null}});
    });
    await page.goto('/?subscription=processing');
    await expect(page.locator('#subscription-payment-pending')).toBeVisible();
    await expect(page.locator('#subscription-payment-pending')).toHaveText(pendingNotice);
    await expect(page.locator('#subscription-details')).toContainText('Årsabonnemang');
    await expect(page.locator('#subscription-status-refresh')).toBeEnabled();
    await expect(page.locator('#subscription-sandbox-status')).toBeEmpty();
    expect(synchronizations).toBe(1);
    await page.clock.runFor(2000);
    await expect(page.locator('#subscription-sandbox-status')).toContainText('betalt till');
    await expect(page.locator('#subscription-details')).toContainText('Årsabonnemang');
    await expect(page.locator('#subscription-details')).toContainText('623,75');
    expect(synchronizations).toBe(2);
    await expect(page.locator('#subscription-payment-pending')).toBeHidden();
});

test('a normal account visit reads locally without contacting Stripe', async ({page, context}) => {
    const state = await setup(page, context);
    await openSubscription(page);
    await expect(page.locator('#subscription-buy-monthly')).toBeEnabled();
    expect(state.calls.filter(call => call.path === '/api/subscription/refresh')).toHaveLength(0);
});

test('pending payment has a persistent notice when opening the account later', async ({page, context}, testInfo) => {
    await setup(page, context, {status: 'PENDING'});
    await openSubscription(page);
    await expect(page.locator('#subscription-payment-pending')).toBeVisible();
    await expect(page.locator('#subscription-payment-pending')).toHaveText(pendingNotice);
    await expect(page.locator('#subscription-sandbox-status')).toBeEmpty();
    await expect(page.locator('#subscription-details')).toBeHidden();
    await expect(page.locator('#subscription-buy-monthly')).toBeHidden();
    await page.locator('#subscription-payment-pending').screenshot({path: testInfo.outputPath('pending-payment.png')});
});

test('checkout return displays pending purchase before a subscription has been synchronized', async ({page, context}) => {
    const state = await setup(page, context);
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    await context.route('**/api/subscription/refresh', async route => {
        await pending;
        return route.fulfill({json: {...state.status, status: 'ACTIVE', plan: 'MONTHLY',
            paidUntil: '2027-01-24T12:00:00Z'}});
    });
    await page.goto('/?subscription=processing');
    try {
        await expect(page.locator('#subscription-payment-pending')).toBeVisible();
        await expect(page.locator('#subscription-payment-pending')).toHaveText(pendingNotice);
        await expect(page.locator('#subscription-sandbox-status')).toBeEmpty();
        await expect(page.locator('#subscription-buy-monthly')).toBeHidden();
    } finally { finish(); }
    await expect(page.locator('#subscription-payment-pending')).toBeHidden();
    await expect(page.locator('#subscription-sandbox-status')).toContainText('betalt till');
});
