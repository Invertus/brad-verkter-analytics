const WEBSITE_ID = '00000000-0000-4000-8000-000000000001';

let sent;
let React;
let render;
let waitFor;
let act;
let cleanup;
let MemoryRouter;
let BradSearchAnalyticsProvider;
let useBradSearchTracker;

jest.mock('@bradsearch/analytics-core', () => {
    const actual = jest.requireActual('@bradsearch/analytics-core');

    class FakeProvider {
        constructor() {
            global.__providerCount += 1;
            this.number = global.__providerCount;
        }

        initialize() {
            return Promise.resolve();
        }

        track(eventName, payload) {
            global.__sentEvents.push({ eventName, payload, provider: this.number });
        }

        trackPageView(data) {
            global.__sentEvents.push({ eventName: 'pageview', payload: data });
        }
    }

    return { ...actual, UmamiProvider: FakeProvider };
});

beforeEach(() => {
    jest.resetModules();
    global.__sentEvents = [];
    global.__providerCount = 0;
    sent = global.__sentEvents;
    jest.spyOn(console, 'log').mockImplementation(() => {});

    React = require('react');
    ({ render, waitFor, act, cleanup } = require('@testing-library/react/pure'));
    ({ MemoryRouter } = require('react-router-dom'));
    ({ BradSearchAnalyticsProvider, useBradSearchTracker } = require('../src/BradSearchAnalyticsProvider'));
});

afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
});

const tree = (props) => (
    <MemoryRouter initialEntries={['/']}>
        <BradSearchAnalyticsProvider websiteId={WEBSITE_ID} debug={false} {...props}>
            <span>app</span>
        </BradSearchAnalyticsProvider>
    </MemoryRouter>
);

const mount = async (props) => {
    const view = render(tree(props));
    await waitFor(() => expect(useBradSearchTracker()).not.toBeNull());
    return { rerender: async (next) => { await act(async () => { view.rerender(tree(next)); }); } };
};

const lastSent = () => sent[sent.length - 1];

const searchInAutocomplete = () => {
    act(() => {
        document.dispatchEvent(new CustomEvent('bradsearch-autocomplete-success', {
            detail: { query: 'test', productIds: ['1', '2'] }
        }));
    });
    return lastSent().payload;
};

// analytics-core 1.5 hands the provider a flat payload, older versions a nested one
const customerIdOf = (payload) => (payload.identity ? payload.identity.customerId : payload.customer_id);

describe('customerId prop', () => {
    it('adds the logged-in customer id to every event', async () => {
        await mount({ customerId: 42 });

        expect(customerIdOf(searchInAutocomplete())).toBe(42);

        useBradSearchTracker().trackSearchProductClick({ productId: 1 });
        expect(lastSent().eventName).toBe('search-product-click');
        expect(customerIdOf(lastSent().payload)).toBe(42);
    });

    it.each([
        ['undefined', undefined],
        ['null', null],
        ['an empty string', ''],
        ['zero', 0],
        ['a non-numeric string', 'abc']
    ])('sends no customer id for a guest (%s)', async (_label, customerId) => {
        await mount({ customerId });

        const payload = searchInAutocomplete();

        expect(customerIdOf(payload)).toBeUndefined();
        expect(payload.identity && Object.prototype.hasOwnProperty.call(payload.identity, 'customerId')).toBeFalsy();
    });

    it('sends a numeric string id as a number', async () => {
        await mount({ customerId: '42' });

        expect(customerIdOf(searchInAutocomplete())).toBe(42);
    });

    it('starts sending the id after login', async () => {
        const view = await mount({ customerId: null });
        expect(customerIdOf(searchInAutocomplete())).toBeUndefined();

        await view.rerender({ customerId: 42 });

        expect(customerIdOf(searchInAutocomplete())).toBe(42);
    });

    it('sends the new id when the customer changes', async () => {
        const view = await mount({ customerId: 42 });

        await view.rerender({ customerId: 43 });

        expect(customerIdOf(searchInAutocomplete())).toBe(43);
    });

    it('keeps the last id when the prop becomes empty', async () => {
        const view = await mount({ customerId: 42 });

        await view.rerender({ customerId: null });
        expect(customerIdOf(searchInAutocomplete())).toBe(42);

        await view.rerender({ customerId: undefined });
        expect(customerIdOf(searchInAutocomplete())).toBe(42);
    });

    it('keeps the id when the tracker is created again', async () => {
        const view = await mount({ customerId: 42 });
        expect(global.__providerCount).toBe(1);

        await view.rerender({ customerId: 42, scriptUrl: 'https://analytics.example.com/script.js' });
        await waitFor(() => expect(global.__providerCount).toBe(2));
        await act(async () => {});

        useBradSearchTracker().trackSearchProductClick({ productId: 1 });
        expect(lastSent().provider).toBe(2);
        expect(customerIdOf(lastSent().payload)).toBe(42);
    });
});
