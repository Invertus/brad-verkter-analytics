# @bradsearch/brad-verkter-analytics

BradSearch analytics tracking provider for Verkter storefronts. Self-contained React provider that automatically tracks autocomplete interactions and cart events.

## Installation

```bash
npm install @bradsearch/brad-verkter-analytics
```

## Quick Start

```jsx
import { BradSearchAnalyticsProvider } from '@bradsearch/brad-verkter-analytics';

function App() {
  return (
    <BradSearchAnalyticsProvider websiteId="your-umami-website-id">
      <YourApp />
    </BradSearchAnalyticsProvider>
  );
}
```

## Props

| Prop | Type | Required | Default | Description |
|------|------|----------|---------|-------------|
| `websiteId` | `string` | Yes | - | Umami website ID (UUID) |
| `scriptUrl` | `string` | No | `https://analytics.bradsearch.com/script.js` | Umami script URL |
| `enabled` | `boolean` | No | `true` | Enable/disable tracking |
| `debug` | `boolean` | No | `NODE_ENV === 'development'` | Enable debug logging |
| `cartId` | `string` | No | - | Cart ID for cart enrichment |
| `customerId` | `number` | No | - | Logged-in customer's id (`customer.bradsearch_customer_id`). Every event then carries `customer_id`. Leave empty for guests |
| `graphqlUrl` | `string` | No | `/graphql` | The storefront's own GraphQL endpoint, used for the visitor cookie call |
| `children` | `ReactNode` | Yes | - | App content |

## Magento PWA Studio Integration

```jsx
// 1. Create new package at path packages/peregrine/lib/context/bradSearchAnalytics/index.js

/**
 * BradSearch Analytics Provider
 *
 * Re-exports from @bradsearch/brad-verkter-analytics and wraps with Verkter-specific
 * context integration (storeConfig and cartContext).
 */

import React from 'react';
import { BradSearchAnalyticsProvider as BaseBradSearchAnalyticsProvider, useBradSearchTracker } from '@bradsearch/brad-verkter-analytics';
import { useAppContext } from '../app';
import { useCartContext } from '../cart';

/**
 * BradSearch Analytics Provider Component
 *
 * Wraps the base provider with Verkter-specific context integration.
 * Reads configuration from storeConfig and cart ID from cart context.
 */
export const BradSearchAnalyticsProvider = ({ children }) => {
    const [{ storeConfig }] = useAppContext();
    const [cartState] = useCartContext();

    const isEnabled = storeConfig?.bradsearch_analytics_enabled === '1' ||
        storeConfig?.bradsearch_analytics_enabled === true;

    if (!isEnabled || !storeConfig?.bradsearch_analytics_website_id) {
        return <>{children}</>;
    }

    return (
        <BaseBradSearchAnalyticsProvider
            websiteId={storeConfig.bradsearch_analytics_website_id}
            enabled={isEnabled}
            cartId={cartState?.cartId}
        >
            {children}
        </BaseBradSearchAnalyticsProvider>
    );
};

// Re-export the tracker hook for advanced usage
export { useBradSearchTracker };

// 2. packages/venia-ui/lib/components/Adapter/adapter.js - wrap code with data provider

import { BradSearchAnalyticsProvider } from '@magento/peregrine/lib/context/bradSearchAnalytics';

<BradSearchAnalyticsProvider>
    <ErrorToasts>{children}</ErrorToasts>
</BradSearchAnalyticsProvider>

// 3. packages/peregrine/lib/talons/Header/storeSwitcher.gql.js

bradsearch_analytics_enabled
bradsearch_analytics_website_id

// 4. packages/peregrine/lib/store/reducers/app.js

bradsearch_analytics_enabled: false
bradsearch_analytics_website_id: ''

// 5. Now need to extend code to enable custom data tracking. 

// 5.1 packages/peregrine/lib/hooks/useDataLayer.js 

import { useBradSearchTracker } from '@magento/peregrine/lib/context/bradSearchAnalytics';

// Get BradSearch tracker instance once at hook level
const bradSearchTracker = useBradSearchTracker();

 // add new field to existing object
searchProductClickEvent: productId => {
    if (bradSearchTracker && productId) {
        try {
            bradSearchTracker.trackSearchProductClick({
                productId: parseInt(productId)
            });
        } catch (error) {
            console.error('[BradSearch Analytics] Error tracking search product click:', error);
        }
    }
}

// 5.2 packages/venia-ui/lib/components/SearchPage/searchPage.js

// Get search product click tracking handler
const { searchProductClickEvent } = useDataLayer();

<Gallery
    items={data.products.items}
    {/* onProductClick is currently missing. Pass it down so event reaches packages/venia-ui/lib/components/Gallery/item.js  */}
    onProductClick={searchProductClickEvent}
/>

// 5.3 packages/venia-ui/lib/components/Gallery/item.js

const handleProductClick = () => {
    if (onProductClick) {
        onProductClick(item.id);
    }
};

<Link to={productLink} className={classes.images} onClick={handleProductClick}>

<AddToCartbutton item={item} onProductClick={onProductClick} />

// 5.4 packages/venia-ui/lib/components/Gallery/addToCartButton.js

const { item, onProductClick } = props;

const handlePress = async (...props) => {
    if (onProductClick) {
        onProductClick(item.id);
    }
    
    await handleAddToCart(...props);
};
    
<Button
    className={classes.root}
    disabled={isDisabled}
    onPress={handleAddToCart}
    onPress={handlePress}
    priority="high"
    type="button"/>

```

## Logged-in customer id

Needs `bradsearch/magento-extension` with the `bradsearch_customer_id` field on the GraphQL `Customer` type. Magento returns `customer { id }` as null; this field returns the signed-in customer's own id, the same `customer_id` the server-side `order-paid` event sends. Guests get an authorization error from the `customer` query, so the query below is skipped for them.

Release order: deploy the extension and clear Magento's GraphQL schema cache (`bin/magento cache:clean config`) before the PWA asks for `bradsearch_customer_id`. Until then the query errors and events go out without `customer_id`; nothing else breaks.

1. In `packages/peregrine/lib/context/bradSearchAnalytics/index.js`, query the id and pass it to the provider. Call the hooks before the early `return`:

```jsx
import { gql, useQuery } from '@apollo/client';
import { useUserContext } from '../user';

const GET_BRADSEARCH_CUSTOMER_ID = gql`
    query GetBradSearchCustomerId {
        customer {
            bradsearch_customer_id
        }
    }
`;

// inside BradSearchAnalyticsProvider
const [{ isSignedIn }] = useUserContext();
const { data: customerData } = useQuery(GET_BRADSEARCH_CUSTOMER_ID, {
    skip: !isSignedIn,
    fetchPolicy: 'cache-and-network',
    nextFetchPolicy: 'cache-first'
});

<BaseBradSearchAnalyticsProvider
    websiteId={storeConfig.bradsearch_analytics_website_id}
    enabled={isEnabled}
    cartId={cartState?.cartId}
    customerId={isSignedIn ? customerData?.customer?.bradsearch_customer_id : null}
>
```

How the provider handles `customerId`:

- empty (`undefined`, `null`, `''`, `0`): no `customer_id` is sent
- empty after an id (sign-out, or the query still loading): the last id stays until the page reloads
- a new id (sign-in, another customer): later events carry the new id
- a numeric string is sent as a number
- events sent before the id first arrives (e.g. a search URL opened directly) carry no `customer_id`

## Visitor ID

Needs `@bradsearch/analytics-core` 1.8.1 or newer and `bradsearch/magento-extension` with the `bradsearchVisitor` GraphQL mutation. No PWA code change: the provider does it when it starts tracking.

- The provider calls `startVisitorId()` from `@bradsearch/analytics-core/consent` once per page load. It creates or refreshes the `bradsearch_vid` cookie when the shopper allows storage, and deletes it after a "no".
- At the start of each visit (30 minutes without a page load) it sends `mutation { bradsearchVisitor(vid: "<id>") }` as a `POST` to `graphqlUrl` on the page's own origin. Magento answers with the same cookie for 400 days, which Safari does not cut to 7 days.
- No ID (storage not allowed, or the answer still loading) means no call. A failed call is ignored: the script-set cookie stays.

Release order: deploy the extension and clear Magento's GraphQL schema cache (`bin/magento cache:clean config`) first. Until then the call returns a GraphQL error, which is ignored.

`/graphql` has to be served on the same host as the storefront pages (PWA Studio's default: Apollo uses `new URL('/graphql', location.origin)`), so the cookie lands on the shop's own host.

## Search results page (view-search, AI search fields)

Needs `bradsearch/magento-extension` with the `bradsearch_search` field on the GraphQL `products` type.

1. Add the BradSearch block to the `ProductSearch` query (`packages/peregrine/lib/talons/SearchPage/searchPage.gql.js`), inside `products { ... }`:

```graphql
bradsearch_search {
    correlation_id
    ai_search {
        used
        match
    }
    ai_matches {
        product_id
        ai_match
    }
}
```

Keep `id` in `items` - the events use it as the product id.

2. Call the hook in `packages/venia-ui/lib/components/SearchPage/searchPage.js`, after `useSearchPage()`:

```jsx
import { useBradSearchResultsPage } from '@bradsearch/brad-verkter-analytics';

// BradSearch analytics: view-search for each result set shown (query, products, AI search state)
useBradSearchResultsPage({
    query: searchTerm,
    products: data && data.products,
    loading
});
```

Product clicks already sent through `useBradSearchTracker().trackSearchProductClick()` (step 5.1 above) need no change.

## Tracked Events

The provider automatically tracks:

1. **Autocomplete Product Clicks** - When users click products in autocomplete
2. **Autocomplete Responses** - When autocomplete returns results (for impressions)
3. **Cart Enrichment** - Associates tracking with cart ID when provided
4. **Customer id** - With `customerId` set, every event carries `customer_id` (except the cart/checkout page-visit signals, which send only `page_name` and `cart_id`)

With the search results page wired up (see below):

5. **Search results page views** (`view-search`) - sent by `useBradSearchResultsPage` once per result set shown (new query, page, sort or filter): query, product ids, `ai_used` / `ai_match` and the search's `X-Request-Correlation-ID`
6. **Search results product clicks** (`search-product-click`) - sent through `useBradSearchTracker().trackSearchProductClick()`; on a results page tracked by `useBradSearchResultsPage` the click also carries the product's `ai_match` and the search's correlation id

## How It Works

The provider uses DOM event listeners to track interactions:
- Listens for `bradsearch-autocomplete-product-click` custom events
- Listens for `bradsearch-autocomplete-success` custom events

These events are dispatched by the `@bradsearch/brad-verkter-autocomplete` component.

## Exports

- `BradSearchAnalyticsProvider` - Main React provider component
- `useBradSearchTracker` - Hook to access tracker instance (advanced usage)
- `useBradSearchResultsPage` - Hook that tracks the search results page (view-search)
- `DEFAULT_SCRIPT_URL` - Default analytics script URL
- `DEFAULT_GRAPHQL_URL` - Default GraphQL endpoint for the visitor cookie call (`/graphql`)
