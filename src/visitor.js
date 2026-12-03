import { startVisitorId, VISITOR_COOKIE, visitorId } from '@bradsearch/analytics-core/consent';

const VISITOR_MUTATION = 'mutation BradSearchVisitor($vid: String!) { bradsearchVisitor(vid: $vid) }';

const ignore = () => {};

const visitorRequest = (id) => ({
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: VISITOR_MUTATION, variables: { vid: id } })
});

// The shop may have set the cookie while a "No" landed: same delete as analytics-core's
const dropRefusedCookie = () => {
    if (visitorId()) return;
    try {
        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `${VISITOR_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    } catch (e) {
        ignore(e);
    }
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
 * Start the visitor ID for this page; only the first call counts
 */
export const startVisitor = (graphqlUrl) => {
    startVisitorId({ onNewVisit: id => sendVisitorCookie(graphqlUrl, id) });
};
