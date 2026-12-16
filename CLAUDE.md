# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

React provider package (`@bradsearch/brad-verkter-analytics`) that provides analytics tracking for Verkter storefronts. Self-contained provider that automatically tracks autocomplete interactions and cart events using `@bradsearch/analytics-core`.

## Architecture

The provider wraps the application and sets up DOM event listeners for tracking:
- Autocomplete product clicks (`bradsearch-autocomplete-product-click` events)
- Autocomplete responses (`bradsearch-autocomplete-success` events)
- Cart enrichment via optional `cartId` prop
- Customer id via optional `customerId` prop: `tracker.updateIdentity({ customerId })`, so every tracked event carries `customer_id`; empty values never send or clear an id
- Visitor ID: `startVisitorId()` from `@bradsearch/analytics-core/consent` once per page, when tracking starts; on each new visit the `bradsearchVisitor` GraphQL mutation is sent to the storefront's own `/graphql` (`graphqlUrl` prop) so Magento sets the 400-day cookie; errors are ignored
- Search results page: `useBradSearchResultsPage` sends `view-search`; `useBradSearchTracker` adds the shown search's `ai_match` / correlation id to `search-product-click`

**Key files:**
- `src/BradSearchAnalyticsProvider.js` - Main React provider component with event listeners
- `src/visitor.js` - Starts the visitor ID and sends the visitor cookie mutation
- `src/config/constants.js` - Default script URL and GraphQL endpoint constants

**Data flow:**
1. Provider receives `websiteId` prop (required) and optional `scriptUrl`, `enabled`, `cartId`, `customerId`, `graphqlUrl`
2. Imports `@bradsearch/analytics-core` statically; when enabled it starts the visitor ID and creates the tracker
3. Initializes Umami tracker with provided configuration
4. Listens for DOM events and tracks automatically
5. Updates cart enrichment when `cartId` changes

## Development

```bash
npm install   # Install dependencies
npm test      # Jest tests in test/
npm run build # Build dist/ from src/
```

The package uses Babel to transpile JSX and modern syntax before publishing. The `prepublishOnly` script runs `npm run build` automatically.

## Build Output

- Source files live in `src/`
- Babel compiles to `dist/` (excluded from git, included in npm package)
- Published package only contains `dist/` folder

## Integration Notes

- `websiteId` is the only required prop
- `scriptUrl` defaults to `https://analytics.bradsearch.com/script.js`
- `enabled` defaults to `true`
- `debug` defaults to `NODE_ENV === 'development'`
- Pass `cartId` from your cart context to enable cart enrichment
- Pass `customerId` from the `customer { bradsearch_customer_id }` GraphQL field (brad-magento2-extension Analytics module) for signed-in customers
- The provider is SSR-safe (checks for `document` before adding listeners)
