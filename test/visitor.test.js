const WEBSITE_ID = '00000000-0000-4000-8000-000000000001';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const STORED_ID = '3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b';

let React;
let render;
let waitFor;
let act;
let cleanup;
let MemoryRouter;
let BradSearchAnalyticsProvider;
let useBradSearchTracker;
let visitorId;
let resetVisitorId;
let resetConsent;

jest.mock('@bradsearch/analytics-core', () => {
    const actual = jest.requireActual('@bradsearch/analytics-core');

    class FakeProvider {
        initialize() {
            return Promise.resolve();
        }

        track() {}
    }

    return { ...actual, UmamiProvider: FakeProvider };
});

const clearVisitor = () => {
    document.cookie = 'bradsearch_vid=; Path=/; Max-Age=0';
    window.localStorage.clear();
    delete window.bradsearchConsent;
    delete window.bradsearchConsentState;
    delete window.__bradsearchVisit;
};

beforeEach(() => {
    jest.resetModules();
    clearVisitor();
    global.fetch = jest.fn(() => Promise.resolve({ ok: true }));
    jest.spyOn(console, 'log').mockImplementation(() => {});

    React = require('react');
    ({ render, waitFor, act, cleanup } = require('@testing-library/react/pure'));
    ({ MemoryRouter } = require('react-router-dom'));
    ({ BradSearchAnalyticsProvider, useBradSearchTracker } = require('../src/BradSearchAnalyticsProvider'));
    ({ visitorId, resetVisitorId, resetConsent } = require('@bradsearch/analytics-core/consent'));
});

afterEach(() => {
    cleanup();
    // each test loads the modules again: take this copy's listeners off the page
    resetVisitorId();
    resetConsent();
    jest.restoreAllMocks();
    delete global.fetch;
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

const sentMutations = () => global.fetch.mock.calls.map(([url, options]) => ({
    url,
    options,
    body: JSON.parse(options.body)
}));

describe('visitor ID', () => {
    it('creates the ID and asks the shop to set the cookie on a new visit', async () => {
        await mount();

        const id = visitorId();
        expect(id).toMatch(UUID_V4);
        expect(document.cookie).toContain(`bradsearch_vid=${id}`);

        const [mutation] = sentMutations();
        expect(sentMutations()).toHaveLength(1);
        expect(mutation.url).toBe('/graphql');
        expect(mutation.options.method).toBe('POST');
        expect(mutation.options.credentials).toBe('same-origin');
        expect(mutation.options.headers).toEqual({ 'Content-Type': 'application/json' });
        expect(mutation.body.query).toContain('bradsearchVisitor(vid: $vid)');
        expect(mutation.body.variables).toEqual({ vid: id });
    });

    it('starts once per page, also when the tracker is created again', async () => {
        const view = await mount();
        const id = visitorId();

        await view.rerender({ websiteId: '00000000-0000-4000-8000-000000000002' });
        await view.rerender({ websiteId: WEBSITE_ID });

        expect(visitorId()).toBe(id);
        expect(sentMutations()).toHaveLength(1);
    });

    it('sends the mutation to the graphqlUrl prop', async () => {
        await mount({ graphqlUrl: '/shop/graphql' });

        expect(sentMutations()[0].url).toBe('/shop/graphql');
    });

    it('sends nothing while there is no visitor ID', async () => {
        window.bradsearchConsent = false;

        await mount();

        expect(visitorId()).toBeNull();
        expect(document.cookie).not.toContain('bradsearch_vid');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('sends the mutation once the shopper accepts cookies', async () => {
        window.bradsearchConsent = 'pending';
        await mount();
        expect(global.fetch).not.toHaveBeenCalled();

        act(() => {
            document.dispatchEvent(new CustomEvent('bradsearch-consent', { detail: { granted: true } }));
        });

        expect(sentMutations()).toHaveLength(1);
        expect(sentMutations()[0].body.variables).toEqual({ vid: visitorId() });
    });

    it('sends nothing on the next page of the same visit', async () => {
        document.cookie = `bradsearch_vid=${STORED_ID}; Path=/`;
        window.localStorage.setItem('bradsearch_vid', JSON.stringify({ id: STORED_ID, last: Date.now() - 60 * 1000 }));

        await mount();

        expect(visitorId()).toBe(STORED_ID);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('sends the stored ID again when a new visit starts', async () => {
        document.cookie = `bradsearch_vid=${STORED_ID}; Path=/`;
        window.localStorage.setItem(
            'bradsearch_vid',
            JSON.stringify({ id: STORED_ID, last: Date.now() - 31 * 60 * 1000 })
        );

        await mount();

        expect(sentMutations()).toHaveLength(1);
        expect(sentMutations()[0].body.variables).toEqual({ vid: STORED_ID });
    });

    it('sends the mutation when another copy on the page already started the visit', async () => {
        document.cookie = `bradsearch_vid=${STORED_ID}; Path=/`;
        window.localStorage.setItem('bradsearch_vid', JSON.stringify({ id: STORED_ID, last: Date.now() }));
        window.__bradsearchVisit = { id: STORED_ID, isNew: true };

        await mount();

        expect(sentMutations()).toHaveLength(1);
        expect(sentMutations()[0].body.variables).toEqual({ vid: STORED_ID });
    });

    it('does not start when tracking is off', async () => {
        render(tree({ enabled: false }));

        expect(document.cookie).not.toContain('bradsearch_vid');
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('deletes the cookie the shop set when a "no" came while the call was out', async () => {
        let answer;
        global.fetch = jest.fn(() => new Promise((resolve) => { answer = resolve; }));
        await mount();
        const id = visitorId();

        act(() => {
            document.dispatchEvent(new CustomEvent('bradsearch-consent', { detail: { granted: false } }));
        });
        document.cookie = `bradsearch_vid=${id}; Path=/`;
        await act(async () => { answer({ ok: true }); });

        expect(visitorId()).toBeNull();
        expect(document.cookie).not.toContain(`bradsearch_vid=${id}`);
    });

    it('keeps the cookie the shop set while the shopper still allows it', async () => {
        await mount();
        const id = visitorId();

        await act(async () => {});

        expect(document.cookie).toContain(`bradsearch_vid=${id}`);
    });

    it('ignores a failed call', async () => {
        global.fetch = jest.fn(() => Promise.reject(new Error('offline')));

        await mount();

        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(visitorId()).toMatch(UUID_V4);
    });

    it('ignores a fetch that throws', async () => {
        global.fetch = jest.fn(() => {
            throw new Error('blocked');
        });

        await mount();

        expect(visitorId()).toMatch(UUID_V4);
    });
});

describe('a visitor ID that fails to start', () => {
    const failingStart = () => {
        jest.resetModules();
        jest.doMock('@bradsearch/analytics-core/consent', () => ({
            ...jest.requireActual('@bradsearch/analytics-core/consent'),
            startVisitorId: () => {
                throw new Error('storage broken');
            }
        }));
    };

    afterEach(() => {
        jest.dontMock('@bradsearch/analytics-core/consent');
    });

    it('does not throw out of startVisitor, and warns only with debug', () => {
        failingStart();
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const { startVisitor } = require('../src/visitor');

        expect(() => startVisitor('/graphql')).not.toThrow();
        expect(warn).not.toHaveBeenCalled();

        expect(() => startVisitor('/graphql', true)).not.toThrow();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('leaves the shop page rendered and the tracker created', async () => {
        failingStart();
        React = require('react');
        ({ render, waitFor, cleanup } = require('@testing-library/react/pure'));
        ({ MemoryRouter } = require('react-router-dom'));
        ({ BradSearchAnalyticsProvider, useBradSearchTracker } = require('../src/BradSearchAnalyticsProvider'));

        const view = render(tree());
        await waitFor(() => expect(useBradSearchTracker()).not.toBeNull());

        expect(view.getByText('app')).toBeTruthy();
        expect(global.fetch).not.toHaveBeenCalled();
    });
});
