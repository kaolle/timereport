import {chromium, expect, test} from '@playwright/test';

const origin = 'http://127.0.0.1:4173';
const code = { code: 'FAIR1234', active: true, version: 1 };
const account = {accountId: '33333333-3333-4333-8333-333333333333', email: 'offline@example.test'};
const snapshot = page => page.evaluate(async () => (await import('/js/storage.js')).snapshot());
const selectedDate = page => page.locator('.week-day.selected').getAttribute('data-date');

async function mockApi(context, entries = [], codes = [code]) {
    const state = {entries, codes, writes: [], reads: []};
    await context.route('**/api/**', async route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path === '/api/auth/refresh') return route.fulfill({
            json: {
                accessToken: 'offline-test-access',
                expiresIn: 300,
                account
            }
        });
        if (path === '/api/subscription') return route.fulfill({json: {invoicingAvailable: true, entitled: true}});
        if (path === '/api/customer-codes' && request.method() === 'GET') return route.fulfill({json: state.codes});
        if (path === '/api/vacation-days') return route.fulfill({json: []});
        if (path === '/api/time-entries' && request.method() === 'GET') {
            state.reads.push(request.url());
            return route.fulfill({json: state.entries});
        }
        if (path === '/api/customer-codes/FAIR1234' && request.method() === 'PUT') {
            state.codes = [code];
            return route.fulfill({json: code});
        }
        if (path.startsWith('/api/time-entries/') && request.method() !== 'GET') {
            state.writes.push({method: request.method(), body: request.postData()});
        }
        // A server outage must leave the local queue intact.
        return route.fulfill({status: 503, json: {message: 'Testservern är otillgänglig.'}});
    });
    return state;
}

async function open(page) {
    await page.goto(origin);
    await expect(page.locator('#offline-readiness')).toContainText('Redo utan nät');
    await expect(page.locator('#entry-fields')).toBeEnabled();
    await expect(page.locator('#refresh')).toBeEnabled();
    await page.locator('.week-day.today').click();
    await expect(page.locator('#entry-panel')).toBeVisible();
}

async function save(page, comment = 'Utveckling av kundportal', start = '08:00', end = '17:00') {
    await page.locator('#comment').fill(comment);
    await page.locator('#start').fill(start);
    await page.locator('#end').fill(end);
    await expect.poll(async () => (await snapshot(page)).entries.some(entry => !entry.deleted && entry.comment === comment)).toBe(true);
    await expect(page.locator('#autosave-status')).toContainText('Sparad lokalt');
}

async function refresh(page) {
    await page.getByRole('button', { name: 'Konto', exact: true }).click();
    if (!await page.locator('#local-tools').evaluate(details => details.open)) await page.getByText('Fler alternativ', { exact: true }).click();
    await page.locator('#refresh').click();
    await expect(page.locator('#refresh')).toBeEnabled();
    await page.getByRole('button', { name: 'Tider', exact: true }).click();
}

async function remove(page) {
    await page.locator('#delete-current').click();
    await page.locator('#confirm-delete').click();
    await expect(page.locator('#delete-dialog')).toBeHidden();
}

test('monthly tasks can be added, checked and removed offline and survive reopening', async ({page, context}) => {
    await mockApi(context);
    await open(page);
    await context.setOffline(true);
    const showTodo = () => page.getByRole('button', {name: 'Att göra', exact: true}).click();
    await showTodo();
    const month = page.locator('#todo-month');
    const currentMonth = await month.inputValue();
    const selected = page.locator('.todo-month-group[data-selected]');
    const tasks = selected.getByRole('textbox');
    await expect(tasks).toHaveCount(2);
    await tasks.nth(0).fill('Granska fakturor');
    await tasks.nth(0).press('Enter');
    await expect(tasks.nth(1)).toBeFocused();
    await tasks.nth(1).fill('Sammanställ utlägg');
    await tasks.nth(1).press('Enter');
    await expect(tasks.nth(2)).toBeFocused();
    await tasks.nth(2).fill('Skicka underlag');
    await selected.getByRole('checkbox', {name: 'Klar, uppgift 1', exact: true}).check();

    const otherMonth = currentMonth === '2030-01' ? '2030-02' : '2030-01';
    await month.fill(otherMonth);
    await expect(tasks).toHaveCount(2);
    await expect(tasks.first()).toHaveValue('');
    await tasks.nth(1).fill('Boka uppföljning');
    await tasks.nth(1).press('Enter');
    await expect(tasks.nth(2)).toBeFocused();
    await tasks.nth(2).fill('Planera nästa uppdrag');

    await page.reload();
    await showTodo();
    await expect(month).toHaveValue(currentMonth);
    await expect(tasks.nth(2)).toHaveValue('Skicka underlag');
    await expect(selected.getByRole('checkbox', {name: 'Klar, uppgift 1', exact: true})).toBeChecked();
    await selected.getByRole('button', {name: 'Ta bort uppgift 3', exact: true}).click();
    await expect(tasks).toHaveCount(2);
    await month.fill(otherMonth);
    await expect(tasks.first()).toHaveValue('Boka uppföljning');
    await expect(tasks.last()).toHaveValue('Planera nästa uppdrag');
    await month.fill(currentMonth);
    await expect(tasks).toHaveCount(2);
    await expect(tasks.last()).toHaveValue('Sammanställ utlägg');
});

test('a clipped task can be read with a tap on a narrow phone while offline', async ({page, context}) => {
    await mockApi(context);
    await page.setViewportSize({width: 320, height: 640});
    await open(page);
    await context.setOffline(true);
    await page.getByRole('button', {name: 'Att göra', exact: true}).tap();
    const selected = page.locator('.todo-month-group[data-selected]');
    const task = selected.getByRole('textbox', {name: 'Uppgift 1', exact: true});
    const more = selected.getByRole('button', {name: 'Visa hela texten för uppgift 1', exact: true});
    const fullText = 'Följ upp tidsunderlaget med kunden och bekräfta vilka utlägg som ska tas med på nästa faktura.';
    await task.fill('Ring kunden');
    await expect(more).toBeHidden();
    await task.fill(fullText);
    await more.tap();
    await expect(page.getByText(fullText, {exact: true})).toBeVisible();
    await expect(task).not.toBeFocused();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await more.tap();
    await expect(page.getByText(fullText, {exact: true})).toBeHidden();
    await task.fill('Ring kunden igen');
    await expect(more).toBeHidden();
});

async function mockTodos(context, server) {
    const response = ({id, text, done, position, version}) => ({id, text, done, position, version});
    await context.route('**/api/todos/**', async route => {
        const request = route.request();
        const [, , , month, id] = new URL(request.url()).pathname.split('/');
        if (request.method() === 'GET') {
            const tasks = [...server.items.values()].filter(item => item.month === month && item.text);
            return route.fulfill({json: tasks.map(response)});
        }
        server.putAttempts++;
        const {expectedVersion, changeId, ...task} = request.postDataJSON();
        const current = server.items.get(id);
        if (current?.changeId === changeId) return route.fulfill({json: response(current)});
        if ((current?.version ?? 0) !== expectedVersion) return route.fulfill({
            status: 409,
            json: current ? response(current) : null
        });
        const saved = {...task, id, month, changeId, version: expectedVersion + 1};
        server.items.set(id, saved);
        if (server.loseResponse) {
            server.loseResponse = false;
            return route.abort('failed');
        }
        return route.fulfill({json: response(saved)});
    });
}

test('the task overview extends when scrolling and saves edits in the correct month', async ({page, context}) => {
    const december = {
        id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        month: '2030-12',
        text: 'Avsluta året',
        done: false,
        position: 0,
        version: 1
    };
    const server = {items: new Map([[december.id, december]]), putAttempts: 0};
    await mockApi(context);
    await mockTodos(context, server);
    await open(page);
    await page.getByRole('button', {name: 'Att göra', exact: true}).tap();
    const picker = page.locator('#todo-month');
    await picker.fill('2031-01');
    const scroll = page.getByRole('region', {name: 'Att göra per månad', exact: true});
    const sections = page.locator('.todo-month-group');
    await expect(page.locator('.todo-month-group[data-selected]')).toHaveAttribute('data-todo-month', '2031-01');
    const task = page.locator('[data-todo-month="2030-12"]').getByRole('textbox').first();
    await expect(task).toHaveValue('Avsluta året');
    await task.fill('Sammanställ december');
    await expect.poll(() => server.items.get(december.id)).toMatchObject({
        month: '2030-12',
        text: 'Sammanställ december'
    });

    await page.setViewportSize({width: 1280, height: 900});
    await picker.fill('2031-02');
    const selected = page.locator('.todo-month-group[data-selected]');
    await expect(selected).toHaveAttribute('data-todo-month', '2031-02');
    const topInList = section => section.evaluate(month => month.getBoundingClientRect().top
        - month.closest('#todo-scroll').getBoundingClientRect().top);
    expect(await topInList(selected)).toBeGreaterThanOrEqual(0);
    expect(await topInList(selected)).toBeLessThan(40);
    const beforeLater = await sections.count();
    await scroll.evaluate(area => {
        area.scrollTop = area.scrollHeight;
    });
    await expect.poll(() => sections.count()).toBeGreaterThan(beforeLater);
    const beforeEarlier = await sections.count();
    const firstMonth = await sections.first().getAttribute('data-todo-month');
    const first = page.locator(`[data-todo-month="${firstMonth}"]`);
    const anchorOffset = await first.evaluate(section => {
        const area = section.closest('#todo-scroll');
        area.scrollTop = 0;
        return section.getBoundingClientRect().top - area.getBoundingClientRect().top;
    });
    await expect.poll(() => sections.count()).toBeGreaterThan(beforeEarlier);
    expect(await topInList(first)).toBeCloseTo(anchorOffset);
    await expect(picker).toHaveValue('2031-02');
    await expect(task).toHaveValue('Sammanställ december');
});

test('monthly tasks migrate and sync between devices without losing offline edits', async ({
                                                                                               page,
                                                                                               context,
                                                                                               browser
                                                                                           }) => {
    const server = {items: new Map(), loseResponse: true, putAttempts: 0};
    const secondContext = await browser.newContext({hasTouch: true});
    const second = await secondContext.newPage();
    const showTodo = tab => tab.getByRole('button', {name: 'Att göra', exact: true}).click();
    const tasks = tab => tab.locator('.todo-month-group[data-selected]').getByRole('textbox');
    try {
        for (const device of [context, secondContext]) {
            await mockApi(device);
            await mockTodos(device, server);
        }
        await open(page);
        await page.evaluate(async accountId => {
            const {today} = await import('/js/domain.js');
            const item = {id: crypto.randomUUID(), position: 0, text: 'Tidigare sparad uppgift', done: false};
            localStorage.setItem(`timereport-todo-${accountId}-${today().slice(0, 7)}`, JSON.stringify([item]));
        }, account.accountId);
        await showTodo(page);
        await expect(page.locator('#todo-status')).toContainText('tillfälligt otillgänglig');
        await page.reload();
        await expect(page.locator('#main')).toBeVisible();
        await expect.poll(() => server.putAttempts).toBe(2);
        await showTodo(page);
        await expect(page.locator('#todo-status')).toHaveText('Uppgifterna är synkroniserade.');
        expect(server.items.size).toBe(1);

        await open(second);
        await showTodo(second);
        await expect(tasks(second).first()).toHaveValue('Tidigare sparad uppgift');
        await context.setOffline(true);
        await tasks(page).first().fill('Version från offline');
        await tasks(page).nth(1).fill('Ny uppgift från mobilen');
        await tasks(second).first().fill('Version från datorn');
        await expect.poll(() => [...server.items.values()].map(item => item.text)).toEqual(['Version från datorn']);
        await context.setOffline(false);
        await expect(page.locator('.todo-month-group[data-selected]').getByRole('status')).toContainText('egen rad');
        await expect.poll(() => [...server.items.values()].map(item => item.text).sort()).toEqual([
            'Ny uppgift från mobilen', 'Version från datorn', 'Version från offline'
        ]);

        await showTodo(second);
        const mobileTaskId = [...server.items.values()].find(item => item.text === 'Ny uppgift från mobilen').id;
        const row = tab => tab.locator(`[data-todo-id="${mobileTaskId}"]`);
        await expect(row(second).getByRole('textbox')).toHaveValue('Ny uppgift från mobilen');
        await secondContext.setOffline(true);
        await row(second).getByRole('button', {name: /Ta bort uppgift/}).click();
        await expect(row(second)).toHaveCount(0);
        await secondContext.setOffline(false);
        await expect.poll(() => [...server.items.values()].filter(item => item.text).length).toBe(2);
        await showTodo(page);
        await expect(row(page)).toHaveCount(0);
    } finally {
        await secondContext.close();
    }
});

test('vacation days keep the time form closed until the vacation mark is removed', async ({page, context}) => {
    await mockApi(context);
    await open(page);
    await context.setOffline(true);
    const day = page.locator('.week-day.today');
    const vacation = page.locator('.week-day-slot').filter({has: day}).locator('input[type="checkbox"]');
    await vacation.check();
    await expect(page.locator('#entry-panel')).toBeHidden();
    await day.click();
    await expect(page.locator('#entry-panel')).toBeHidden();
    await expect(day).toHaveAttribute('aria-expanded', 'false');
    await page.reload();
    await expect(vacation).toBeChecked();
    await day.click();
    await expect(page.locator('#entry-panel')).toBeHidden();
    await vacation.uncheck();
    await expect.poll(async () => (await snapshot(page)).vacationDays.length).toBe(0);
    await day.click();
    await expect(page.locator('#entry-panel')).toBeVisible();
    await expect(page.locator('#start')).toBeFocused();
});

test('mobile flow saves offline, survives reload and reopening, edits and deletes locally', async ({ page, context }) => {
    const state = await mockApi(context);
    await open(page);
    await context.setOffline(true);
    await save(page);
    await expect(page.locator('#preview')).toHaveText('8 h 30 min');
    await page.reload();
    await expect(page.locator('#main')).toBeVisible();
    await page.locator('.week-day.today').click();
    await expect(page.locator('#comment')).toHaveValue('Utveckling av kundportal');
    await page.locator('#deduction').fill('15');
    await expect.poll(async () => (await snapshot(page)).entries[0].deductedMinutes).toBe(15);
    await expect(page.locator('#preview')).toHaveText('8 h 45 min');
    const second = await context.newPage();
    await page.close();
    await open(second);
    await expect(second.locator('#preview')).toHaveText('8 h 45 min');
    await remove(second);
    expect((await snapshot(second)).entries).toHaveLength(0);
    expect((await snapshot(second)).outbox).toHaveLength(0);
    await second.reload();
    await expect(second.locator('#entry-fields')).toBeEnabled();
    expect((await snapshot(second)).entries).toHaveLength(0);
    expect(state.writes).toHaveLength(0);
});

test('a stalled server serves the cached shell and permits time and inline codes before token renewal', async ({page, context}) => {
    const state = await mockApi(context);
    await open(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    let release;
    let stalledAssets = 0;
    const waiting = new Promise(resolve => { release = resolve; });
    await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === origin && (url.pathname === '/api/auth/refresh'
            || request.serviceWorker() && (['/', '/index.html', '/styles.css'].includes(url.pathname)
                || url.pathname.startsWith('/js/')))) {
            if (url.pathname !== '/api/auth/refresh') stalledAssets++;
            await waiting;
        }
        await route.fallback();
    });
    try {
        await page.reload({waitUntil: 'domcontentloaded', timeout: 12000});
        await expect(page.locator('#entry-fields')).toBeEnabled({timeout: 8000});
        await expect(page.locator('#session-message')).toContainText('sparas lokalt');
        expect(stalledAssets).toBeGreaterThan(0);
        await page.locator('.week-day.today').click();
        await page.locator('#start').fill('08:00');
        await page.locator('#end').fill('17:00');
        await page.locator('#customer-code').fill('SLOW-SERVER');
        await expect(page.locator('#save-new-code')).toBeVisible();
        await page.locator('#save-new-code').click();
        await expect.poll(async () => (await snapshot(page)).entries[0]?.customerCode).toBe('SLOW-SERVER');
        expect((await snapshot(page)).codes.some(code => code.code === 'SLOW-SERVER')).toBe(true);
        expect(state.writes).toHaveLength(0);
    } finally {
        release();
    }
});

test('local entries and pending writes survive a complete browser restart', async ({}, testInfo) => {
    const directory = testInfo.outputPath('browser-profile');
    let context = await chromium.launchPersistentContext(directory, { headless: true, viewport: { width: 390, height: 844 } });
    try {
        await mockApi(context);
        const page = await context.newPage();
        await open(page);
        await context.setOffline(true);
        await save(page, 'Sparad före omstart');
        await context.close();
        context = await chromium.launchPersistentContext(directory, { headless: true, viewport: { width: 390, height: 844 }, offline: true });
        const reopened = await context.newPage();
        await open(reopened);
        await expect(reopened.locator('#comment')).toHaveValue('Sparad före omstart');
        const data = await snapshot(reopened);
        expect(data.entries).toHaveLength(1);
        expect(data.outbox).toHaveLength(1);
        expect(data.outbox[0]).toMatchObject({operation: 'put', expectedVersion: 0});
    } finally { await context.close(); }
});

test('failed synchronization and refresh preserve pending edits and deletion tombstones', async ({page, context}) => {
    const state = await mockApi(context);
    await open(page);
    const date = await selectedDate(page);
    const remote = { id: 'fd4c7a76-2b47-45e6-bcc0-0fa7cf690ecc', date, start: '08:00:00', end: '17:00:00',
        deductedMinutes: 30, customerCode: 'FAIR1234', comment: 'Från servern', version: 3 };
    state.entries = [remote];
    await refresh(page);
    await expect(page.locator('#comment')).toHaveValue('Från servern');
    await page.locator('#comment').fill('Lokal ändring');
    await expect.poll(async () => (await snapshot(page)).entries[0].comment).toBe('Lokal ändring');
    await page.getByRole('button', { name: 'Konto', exact: true }).click();
    if (!await page.locator('#local-tools').evaluate(details => details.open)) await page.getByText('Fler alternativ', { exact: true }).click();
    await page.locator('#sync').click();
    await expect(page.locator('#sync')).toBeEnabled();
    await expect.poll(() => state.writes.length).toBe(1);
    await refresh(page);
    expect((await snapshot(page)).entries[0].comment).toBe('Lokal ändring');
    await remove(page);
    await refresh(page);
    const data = await snapshot(page);
    expect(data.entries.filter(entry => !entry.deleted)).toHaveLength(0);
    expect(data.outbox[0]).toMatchObject({operation: 'delete', expectedVersion: 3});
});

test('validates overlap, zero lunch, daily defaults and comments as plain text', async ({ page, context }) => {
    await mockApi(context);
    await open(page);
    await context.setOffline(true);
    await save(page, '<img src=x onerror=alert(1)>');
    await expect(page.locator('#comment')).toHaveValue('<img src=x onerror=alert(1)>');
    await expect(page.locator('#entry-panel img')).toHaveCount(0);
    await page.locator('#new-entry').click();
    await expect(page.locator('#deduction')).toHaveValue('0');
    await page.locator('#start').fill('08:00');
    await page.locator('#end').fill('17:00');
    await expect(page.locator('#form-error')).toContainText('överlappar');
    expect((await snapshot(page)).entries).toHaveLength(1);
    await save(page, 'Nästa pass', '17:00', '18:00');
    expect((await snapshot(page)).entries).toHaveLength(2);
    await expect(page.locator('#week-total')).toHaveText('9 h 30 min');
    const previous = await page.evaluate(async () => {
        const domain = await import('/js/domain.js');
        return domain.shiftDate(domain.today(), -1);
    });
    // On Mondays yesterday belongs to the previous week.
    if (await page.locator(`.week-day[data-date="${previous}"]`).count() === 0) {
        await page.locator('#previous-week').click();
    }
    await page.locator(`.week-day[data-date="${previous}"]`).click();
    await expect(page.locator('#deduction')).toHaveValue('30');
});

test('cross-tab edits cannot silently overwrite a newer local revision', async ({ page, context }) => {
    await mockApi(context);
    await open(page);
    await context.setOffline(true);
    await save(page);
    const second = await context.newPage();
    await open(second);
    // Keep the first tab dirty while a second tab commits a newer revision.
    await page.locator('#customer-code').fill('UNCONFIRMED');
    await second.evaluate(async () => {
        const storage = await import('/js/storage.js');
        const current = (await storage.snapshot()).entries[0];
        await storage.saveEntry({...current, comment: 'Nyare ändring'}, current.localRevision);
    });
    await page.locator('#comment').fill('Äldre ändring');
    await page.locator('#customer-code').fill('');
    await expect(page.locator('#form-error')).toContainText('annan flik');
    expect((await snapshot(page)).entries[0].comment).toBe('Nyare ändring');
});

test('an open edit cannot recreate a server entry deleted during refresh', async ({ page, context }) => {
    const state = await mockApi(context);
    await open(page);
    const date = await selectedDate(page);
    state.entries = [{
        id: '01aa9af4-753f-4ef3-aee5-a735ef08a513', date, start: '08:00', end: '17:00',
        deductedMinutes: 30, customerCode: 'FAIR1234', comment: 'Original', version: 1
    }];
    await refresh(page);
    await expect(page.locator('#comment')).toHaveValue('Original');
    await page.locator('#customer-code').fill('UNCONFIRMED');
    state.entries = [];
    await refresh(page);
    expect((await snapshot(page)).entries).toHaveLength(0);
    await page.locator('#comment').fill('Inaktuell ändring');
    await page.locator('#customer-code').fill('FAIR1234');
    await expect(page.locator('#form-error')).toContainText('togs bort');
    const data = await snapshot(page);
    expect(data.entries).toHaveLength(0);
    expect(data.outbox).toHaveLength(0);
});

test('storage failure rolls back the write and never reports success', async ({ page, context }) => {
    await mockApi(context);
    await open(page);
    await context.setOffline(true);
    await page.evaluate(() => {
        const original = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
            if (this.name === 'outbox') throw new DOMException('Lagringen är full', 'QuotaExceededError');
            return original.apply(this, args);
        };
    });
    await page.locator('#comment').fill('Inte sparad');
    await page.locator('#start').fill('08:00');
    await page.locator('#end').fill('17:00');
    await expect(page.locator('#form-error')).toContainText('Lagringen är full');
    await expect(page.locator('#autosave-status')).not.toContainText('Sparad lokalt');
    await expect(page.locator('#comment')).toHaveValue('Inte sparad');
    const data = await snapshot(page);
    expect(data.entries).toHaveLength(0);
    expect(data.outbox).toHaveLength(0);
});

test('empty customer catalogue allows optional codes and adding an online code', async ({page, context}) => {
    await mockApi(context, [], []);
    await open(page);
    await expect(page.locator('#customer-code')).toBeEnabled();
    await expect(page.locator('#customer-codes')).toBeDisabled();
    await page.getByRole('button', { name: 'Fakturering', exact: true }).click();
    await page.getByRole('tab', { name: 'Kunder', exact: true }).click();
    await page.locator('#new-code').fill('FAIR1234');
    await page.locator('#add-code').click();
    await expect(page.locator('#customer-codes')).toBeEnabled();
    await page.getByRole('button', { name: 'Tider', exact: true }).click();
    await page.locator('#customer-codes').selectOption('FAIR1234');
    await expect(page.locator('#customer-code')).toHaveValue('FAIR1234');
});

test('mobile and desktop layouts fit the viewport and provide installation assets', async ({ page, context }, testInfo) => {
    await mockApi(context);
    await open(page);
    await context.setOffline(true);
    await save(page, 'Planering och utveckling');
    for (const [width, height] of [[320, 740], [390, 844], [1280, 960]]) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (width < 760) {
            const header = await page.locator('.site-header').boundingBox();
            const navigation = page.getByRole('navigation', {name: 'Huvudmeny', exact: true});
            const menu = await navigation.boundingBox();
            expect(menu.y + menu.height - header.y).toBeLessThan(175);
            const buttonHeights = await navigation.getByRole('button').evaluateAll(buttons =>
                buttons.map(button => button.getBoundingClientRect().height));
            expect(buttonHeights.every(height => height >= 44)).toBe(true);
        }
        await page.screenshot({ path: testInfo.outputPath(`layout-${width}.png`), fullPage: true });
    }
    const manifest = await (await page.request.get(`${origin}/manifest.json`)).json();
    expect(manifest.display).toBe('standalone');
    for (const icon of manifest.icons) expect((await page.request.get(new URL(icon.src, origin).href)).ok()).toBe(true);
});


test('normal view hides device tools and shows only a compact pending status', async ({ page, context }) => {
    await mockApi(context);
    await open(page);
    await expect(page.getByText('REDO FÖR NÄSTA ARBETSDAG', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'På den här enheten' })).toHaveCount(0);
    await expect(page.locator('#sync-summary')).toBeHidden();
    await expect(page.locator('#sync')).toBeHidden();
    await expect(page.locator('#refresh')).toBeHidden();
    await expect(page.locator('#export')).toBeHidden();
    await context.setOffline(true);
    await save(page, 'Sparad utan verktygspanel');
    await expect(page.locator('#sync-summary')).toContainText('sparad lokalt');
    await expect(page.locator('#sync-summary')).toContainText('väntar på anslutning');
    await page.getByRole('button', { name: 'Konto', exact: true }).click();
    await page.getByText('Fler alternativ', { exact: true }).click();
    await expect(page.locator('#sync')).toBeVisible();
    await expect(page.locator('#export')).toBeVisible();
});

test('returning to the app downloads updated server data without manual refresh and throttles repeated events', async ({ page, context }) => {
    // Pause before opening the app; browser time can advance past Node's current time during a CI round trip.
    const pausedAt = new Date();
    await page.clock.install({time: pausedAt.getTime() - 60_000});
    await page.clock.pauseAt(pausedAt);
    const state = await mockApi(context);
    // Include network latency so readiness cannot accidentally stand in for a completed refresh.
    await context.route('**/api/time-entries?**', async route => {
        await new Promise(resolve => setTimeout(resolve, 250));
        await route.fallback();
    });
    const initialRead = page.waitForResponse(response => new URL(response.url()).pathname === '/api/time-entries');
    await page.goto(origin);
    await initialRead;
    await expect(page.locator('#refresh')).toBeEnabled();
    await expect(page.locator('#offline-readiness')).toContainText('Redo utan nät');
    // Choosing a day starts another refresh; this scenario only needs the current week.
    const date = await page.locator('.week-day.today').getAttribute('data-date');
    state.entries = [{ id: '99999999-9999-4999-8999-999999999999', date, start: '08:00', end: '17:00',
        deductedMinutes: 30, customerCode: 'FAIR1234', comment: 'Ändrad på annan enhet', version: 1 }];
    const before = state.reads.length;
    await page.clock.runFor(31000);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(async () => (await snapshot(page)).entries[0]?.comment).toBe('Ändrad på annan enhet');
    await expect.poll(() => state.reads.length).toBe(before + 1);
    // Wait for refresh to finish so repeated events exercise throttling, not the in-flight guard.
    await expect(page.locator('#refresh')).toBeEnabled();
    await page.evaluate(() => {
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.runFor(1000);
    expect(state.reads).toHaveLength(before + 1);
    await expect(page.locator('#refresh')).toBeHidden();
});
