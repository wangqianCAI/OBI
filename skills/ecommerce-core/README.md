# Ecommerce Core Ontology

This package defines platform-neutral ecommerce business objects, intents, and risk defaults used
by PageGraph skill packages.

It is not a runnable platform skill. Platform skills such as `skills/pdd-shop` map their own URLs,
titles, landmarks, and actions onto these shared objects.

## Business Objects

- `product`
- `order`
- `logistics_package`
- `after_sale`
- `inventory`
- `promotion`
- `shop_overview`

## Boundary

The ontology contains stable ecommerce concepts only. It must not contain platform-specific URLs,
shop names, account ids, order ids, tracking numbers, cookies, or credentials.
