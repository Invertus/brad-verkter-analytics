import { dropVisitorCookie, startVisitorId, visitorId } from '@bradsearch/analytics-core/consent';

const VISITOR_MUTATION = 'mutation BradSearchVisitor($vid: String!) { bradsearchVisitor(vid: $vid) }';

const ignore = () => {};

const visitorRequest = (id) => ({
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: VISITOR_MUTATION, variables: { vid: id } })
});

// The shop may have set the cookie while a "No" landed
const dropRefusedCookie = () => {
    if (!visitorId()) dropVisitorCookie();
};

/**
 * Ask the shop to set the visitor cookie from the server; a failed call keeps the script-set cookie
 */
export const sendVisitorCookie = (graphqlUrl, id) => {
    if (!id || !graphqlUrl || typeof fetch !== 'function') return;

    try {
        fetch(graphqlUrl, visitorRequest(id)).then(dropRefusedCookie, ignore);
    } catch (e) {
        ignore(e);
    }
};

/**
 * Start the visitor ID for this page; only the first call counts. Never throws into the shop's React tree
 */
export const startVisitor = (graphqlUrl, debug = false) => {
    try {
        startVisitorId({ onNewVisit: id => sendVisitorCookie(graphqlUrl, id) });
    } catch (e) {
        if (debug) console.warn('[BradSearch Analytics] Visitor ID did not start:', e);
    }
};
