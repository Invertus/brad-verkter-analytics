import { startVisitorId } from '@bradsearch/analytics-core/consent';

const VISITOR_MUTATION = 'mutation BradSearchVisitor($vid: String!) { bradsearchVisitor(vid: $vid) }';

const ignore = () => {};

const visitorRequest = (id) => ({
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: VISITOR_MUTATION, variables: { vid: id } })
});

/**
 * Ask the shop to set the visitor cookie from the server; a failed call keeps the script-set cookie
 */
export const sendVisitorCookie = (graphqlUrl, id) => {
    if (!id || !graphqlUrl || typeof fetch !== 'function') return;

    try {
        fetch(graphqlUrl, visitorRequest(id)).catch(ignore);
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
