# Angaluma Dynamic Product Add-on System – Implementation Report

**Theme Branch:** `feat/23dec/edit-website`  
**Workspace:** `/home/dhilip/Downloads/angaluma-source-code`  
**Live Theme Status:** Unmodified / Not published  

---

## 1. Existing Theme Architecture Analysis

Before implementation, the existing Angaluma Shopify Online Store 2.0 theme was inspected to locate integration points, naming collisions, and cart pipelines:

- **Product Sections & Templates:**
  - `sections/main-product.liquid` and `sections/main-product-layout-2.liquid` declare allowed product blocks via `%schema%` (`blocks` array) and render blocks inside `.product-detail__information`.
  - `sections/featured-product.liquid` declares featured product blocks via `%schema%` for homepage/featured product cards.
  - `templates/product.json` and `templates/product.layout-2.json` control default block ordering on product pages (`buy_buttons_LcQGtR` renders `snippets/buy-buttons.liquid`).
- **Buy Buttons, Forms & Variants:**
  - `snippets/buy-buttons.liquid` renders `<product-form>` wrapping `form[data-type="add-to-cart-form"]` (with hidden `input[name="id"]`, quantity input, `.product_submit_button`, optional `terms-conditions` `.conditions_form_product`, and dynamic accelerated checkout `.btn-checkout-dynamic` wrapping `{{ form | payment_button }}`).
  - `assets/theme.js` implements `ProductForm`, `VariantRadiosDetail` (which dispatches `change` on `input[name="id"]`), and `TermsConditions`.
- **Cart Drawer & Cart Page Architecture:**
  - `snippets/minicart.liquid`, `sections/minicart-form.liquid`, and `snippets/cart-item.liquid` handle the Cart Drawer (`<cart-notification id="minicart_wrapper">`, `#minicart-form`).
  - `sections/main-cart-items.liquid` handles the Cart Page (`<cart-items>`, `#main-cart-items`, `CartRemoveButton`).
  - Both `snippets/cart-item.liquid` and `sections/main-cart-items.liquid` natively render non-underscore-prefixed line item properties (`property.first` / `property.last`) and hide `_`-prefixed private properties.
  - Cart drawer mutations funnel through `CartNotification.prototype.updateQuantity` (`assets/cart-components.js`), including `MiniCartRemoveButton` and `MiniCartWishlistAction` (`assets/theme.js`).
  - Cart page mutations funnel through `CartItems.prototype.updateQuantity` (`assets/cart.js`), including `CartRemoveButton` (which invokes `updateQuantity(line, 0)`) and quantity input `onChange` (which invokes `updateQuantity(line, key, qty, name, target)`).
- **Existing Naming Collisions Avoided:**
  - `blocks/_product-addons.liquid` already exists for **Compare Colors / Ask a Question / WhatsApp / Share** buttons.
  - `snippets/cart-addons.liquid` already exists for **Shipping Protection / Order Note / Gift Wrap / Estimate Shipping / Coupon** widgets.
  - To avoid touching or breaking these existing features, all new collection add-on files use the `product-collection-addon*` prefix (`_product-collection-addons` block type).
- **Modal & Utility Infrastructure:**
  - `assets/utils.js` is loaded globally via `layout/theme.liquid` and provides `fetchConfig`, `Shopify.formatMoney`, and `PUB_SUB_EVENTS` / `publish`.
  - `assets/global.js` exposes `tingle.modal` (`PopupBase`), reused for accessible variant-details and help popups.
- **Confirmed Architectural Approach:**
  - Add-on products (`Pico`, `Falls`, `Cut`, `Pre-pleating`, `Cotton Petticoat`, `Saree Shapewear`) are added to the cart alongside their parent saree as standard Shopify line items linked via shared line-item properties.
  - Per store owner rules:
    1. Every add-on line item is locked to **`quantity: 1`** per purchase (`qty: 1` always even if main product quantity is `2+`, with quantity selectors hidden and cart mutations clamped to `1` in Cart Drawer and Cart Page, matching the existing `Shipping Protection` fixed-quantity pattern).
    2. Removing a main parent saree (`_addon_role == 'parent'`) in the Cart Drawer or Cart Page cascades to remove all of its associated add-ons atomically via `/cart/update`.
    3. `/pages/*` (`sections/page-default.liquid`), Cart Drawer container/form structure (`snippets/minicart.liquid`, `sections/minicart-form.liquid`), `blocks/_product-addons.liquid`, and `snippets/cart-addons.liquid` remain untouched.

---

## 2. Verified Metafield and Metaobject Mappings

Verified directly against Shopify Admin configuration screenshots provided during analysis:

### Metaobject 1: `addon_item` (Add-on Item)

| Admin Field Label | Verified Key (`item.<key>`) | Shopify Field Type | Implementation Notes |
|---|---|---|---|
| Title (shown as Display name column in entries table) | `title` | Single line text (One) | Reads `item.title.value`, falls back to `item.display_name.value`, then `addon_product.title`. |
| Product | `product` | Product reference (One) | Resolved via `.value`; skipped if blank or has 0 available variants. |
| Description | `description` | Multi-line text (One) | Displayed next to thumbnail in the item row and details modal fallback. |
| Image | `image` | File / Image (One) | Falls back to product `featured_image` or first available variant `featured_image`. |
| Input Type | `input_type` | Choice list (Single line text, One) | Supports `checkbox` and `variant_dropdown` (`downcased` + `stripped`). |
| Enable Notes | `enable_notes` | True or false (One) | Reveals optional notes `<textarea>` when selected. |
| Notes Label | `notes_label` | Single line text (One) | Defaults to `'Additional instructions (optional)'` if blank. |
| Details Page | `details_page` | Page reference (One) | Linked only when page has non-empty content/media. |
| Enabled | `enabled` | True or false (One) | Skipped unless `enabled.value == true`. |
| Details Button Label | `details_button_label` | Single line text (One) | Label for variant `"See photos and details"` modal trigger / details link. |
| Dropdown Placeholder | `dropdown_placeholder` | Single line text (One) | Custom placeholder for dropdown; falls back to `Choose <Option Name>`. |

Verified existing entries (`6` active): `Pico`, `Falls`, `Cut`, `Pre-pleat this saree`, `Cotton Petticoat`, `Saree Shapewear`.

### Metaobject 2: `addon_group` (Add-on Group)

| Admin Field Label | Verified Key (`group.<key>`) | Shopify Field Type | Implementation Notes |
|---|---|---|---|
| Title | `title` | Single line text (One) | Defaults to `'Add-ons'`. |
| Subtitle | `subtitle` | Single line text (One) | Rendered under the group title in the accordion header. |
| Items | `items` | List of Add-on Item references | Deduplicated per group by `system.id \| default: system.handle`. |
| Footer Note | `footer_note` | Multi-line text (One) | Rendered below items inside the accordion panel. |
| Help Label | `help_label` | Single line text (One) | Defaults to `'How it works'`. |
| Help Page | `help_page` | Page reference (One) | Verified for URL and non-blank content before showing help link. Currently points to temporary placeholder handle `your-privacy-choices` on test groups. |
| Help Section | `help_section` | Single line text (One) | Extracts matching `#<slug>` or `[data-addon-section="<slug>"]` heading section in modal, or `#<slug>` anchor for full-page navigation. |
| Help Display Type | `help_display_type` | Choice list (Single line text, One) | Supports `popup`, `page`, and `popup_and_page` (defaults to `popup` if help page exists and field is blank). |
| Default Open | `default_open` | True or false (One) | Expands group accordion on initial load when `true`. |
| Enabled | `enabled` | True or false (One) | Skipped unless `enabled.value == true`. |

Verified existing groups (`3` active): `Add finishing services`, `Add pre-pleating`, `Add petticoat & shapewear`.

### Collection & Product Metafields

| Resource | Admin Name | Verified Namespace & Key | Type | Implementation Usage |
|---|---|---|---|---|
| Collection | Add-on Groups | `custom.addon_groups` | List of `addon_group` | Assigned to `saree` collection. |
| Product | Add-on Mode | `custom.addon_mode` | Single line text (choice) | `inherit`, `custom`, `disabled`; blank defaults to `inherit`. |
| Product | Custom Add-on Groups | `custom.custom_addon_groups` | List of `addon_group` | Exclusive group list when `addon_mode == 'custom'`. |
| Product | Excluded Add-on Items | `custom.excluded_addon_items` | List of `addon_item` | Excluded in both `inherit` and `custom` modes. |
| Product | Excluded Add-on Groups | `custom.excluded_addon_groups` | List of `addon_group` | Excluded in both `inherit` and `custom` modes. |

---

## 3. Add-on Resolution Logic (`snippets/product-collection-addons.liquid`)

1. **Mode Check:**
   - Reads `target_product.metafields.custom.addon_mode.value | default: '' | downcase | strip`.
   - Blank resolves to `inherit`.
   - If `target_product == blank` or `addon_mode == 'disabled'`, nothing renders.
2. **Exclusion Sets Built Upfront:**
   - Collects comma-delimited metaobject IDs (`system.id | default: system.handle`) from `excluded_addon_groups` and `excluded_addon_items`.
3. **Group Discovery & Deduplication (`seen_group_ids`):**
   - **Mode `custom`:** Iterates only `target_product.metafields.custom.custom_addon_groups.value`. Collection groups are not merged.
   - **Mode `inherit`:**
     1. If a current collection URL context (`collection`) exists and `target_product.collections` contains `collection.id`, processes `collection.metafields.custom.addon_groups.value` first to preserve collection browsing order.
     2. Then iterates every `prod_col in target_product.collections` so direct `/products/<handle>`, search links, and homepage featured product cards all resolve add-ons cleanly without relying on collection URLs.
     3. Deduplicates groups across multiple collections using `seen_group_ids`.
4. **Eligibility Filtering (`product-collection-addon-group.liquid` & `product-collection-addon-item.liquid`):**
   - Skips any group with `enabled.value != true` or present in `excluded_addon_groups`.
   - Inside each group, skips disabled items (`enabled.value != true`), duplicate items within the group, items present in `excluded_addon_items`, items with a blank product reference, or items whose product has zero available variants.
   - Hides groups whose rendered `items_markup` is empty (`eligible_items_count == 0`).
   - Hides the entire `<product-collection-addons>` section and assets if `eligible_group_count == 0`.
   - Zero hardcoded collection handles, product handles, product/variant IDs, group titles, item titles, prices, colors, or sizes.

---

## 4. Newly Created Files

| File | Purpose & Code Summary |
|---|---|
| `blocks/_product-collection-addons.liquid` | OS 2.0 theme block rendering `snippets/product-collection-addons.liquid` for `closest.product`. Suppresses emitting any wrapper `<div>` when empty (outside Theme Editor `request.design_mode`). Schema exposes toggles `show_optional_tag` (default `true`) and `show_price_summary` (default `true`). |
| `snippets/product-collection-addons.liquid` | Resolution & deduplication engine for `disabled` / `custom` / `inherit` modes and exclusions; lazily includes `product-collection-addons.css` and deferred `product-collection-addons.js` only when >= 1 eligible group exists; renders `<product-collection-addons>` root, validation alert banner, group container, and optional live `.pca-summary` breakdown (`Product`, `Add-ons`, `Estimated total`). |
| `snippets/product-collection-addon-group.liquid` | Renders an accessible accordion `<section data-pca-group>` with group title, `(optional)` tag, subtitle, live `data-pca-group-summary` line (`Selected: ...`), chevron SVG, panel items, footer note, Help link/button, and `<template data-pca-help-page-template>` holding verified Help Page content. |
| `snippets/product-collection-addon-item.liquid` | Validates at least one available variant; renders either checkbox (supporting optional multi-variant disclosure if a checkbox item has multiple available variants) or multi-option `<select>` dropdowns; optional thumbnail, description, dynamic variant price / `"From ..."` range, details modal trigger, details page link, conditional notes textarea, and serialized product/variant/media JSON payload (`<script type="application/json" data-pca-product-json>`). |
| `assets/product-collection-addons.css` | Scoped storefront styling using Angaluma tokens (`#cb2828`, `#29231f`, `#514943`, Poppins typography, `0.6px` letter spacing, border `#e5dace`), 3-column item rows on desktop, 2-column stacked layout on `< 768px`, styled custom checkboxes, compatible Buy Now button `.pca-buy-now-btn`, and `tingle.modal` popup layouts. |
| `assets/product-collection-addons.js` | Defines `<product-collection-addons>` custom element managing: accordion toggles; checkbox + notes state; multi-option variant matrix (`updateOptionAvailability` disabling unavailable option combinations); dynamic image/price/badge updates; group header `Selected: ...` summary; integer-cents subtotal/total calculations (`Product` scaled by `qty`, each selected add-on counted once at `qty: 1`); capture-phase interception of `form[data-type="add-to-cart-form"]` when add-ons are active/incomplete; atomic multi-item `POST /cart/add.js` (`quantity: 1` fixed on every add-on line item, JSON and `FormData` when custom file property exists); `reconcileCartUI()` + minicart drawer refresh/error reporting; Buy Now swap to `.pca-buy-now-btn`; and accessible `tingle.modal` Help & `"See photos and details"` dialogs. |

---

## 5. Modified Files & Exact Integration Points

| File | Modification Summary & Integration Point |
|---|---|
| `sections/main-product.liquid` | Registered `{ "type": "_product-collection-addons" }` in `%schema%` `blocks` right before `"_product-share"`. |
| `sections/main-product-layout-2.liquid` | Registered `{ "type": "_product-collection-addons" }` in `%schema%` `blocks` right before `"_product-share"`. |
| `sections/featured-product.liquid` | Registered `{ "type": "_product-collection-addons" }` in `%schema%` `blocks` right before `"_product-buy-buttons"`. |
| `templates/product.json` | Added block `"collection_addons"` (`type: "_product-collection-addons"`, `show_optional_tag: true`, `show_price_summary: true`) inside `sections.main.blocks` and placed `"collection_addons"` in `block_order` immediately before `"buy_buttons_LcQGtR"`. |
| `templates/product.layout-2.json` | Added block `"collection_addons"` (`type: "_product-collection-addons"`, `show_optional_tag: true`, `show_price_summary: true`) inside `sections.main.blocks` and placed `"collection_addons"` in `block_order` immediately before `"buy_buttons_LcQGtR"`. |
| `snippets/cart-item.liquid` | Detects `is_addon_line_item` from `item.properties` (`_addon_role == 'addon'`), marks `#minicart__product-{{ item.key }}` with `data-addon-role`, `data-addon-key`, `data-addon-quantity`, replaces `<quantity-input>` with fixed `Qty: 1`, and hides `<minicart-item-edit>` on add-on lines while keeping `<mini-cart-remove-button>`. |
| `sections/main-cart-items.liquid` | Detects `is_addon_line_item` on `<tr class="cart-item">`, adds `data-addon-role`, `data-addon-line`, `data-addon-key`, `data-addon-quantity`, replaces `<quantity-input>` with `<span class="shipping-protection-fixed-qty heading-style">1</span>`, and hides `<cart-item-edit>` on add-on lines while keeping `<cart-remove-button>`. |
| `assets/utils.js` | Added shared `window.dispatchAddonAwareCartMutation(...)` (upgrading parent `0`-qty removals into atomic `/cart/update` bundle removals and clamping `normalizedQty > 1` on `_addon_role === "addon"` lines down to `1`) and `window.enforceAddonMaxQuantity(...)` (auto-resetting any rendered cart add-on row with `qty > 1` to `1`). |
| `assets/cart-components.js` | Updated `CartNotification.prototype.cartAction` to invoke `window.enforceAddonMaxQuantity`, updated `updateQuantity` to route through `window.dispatchAddonAwareCartMutation` and handle `/cart/update.js` `description`/`message` error shapes, and guarded `updateMessageErrors` against an undefined `target` element. |
| `assets/cart.js` | Updated `CartItems.constructor` and `CartUtils.updateCartUI` to invoke `window.enforceAddonMaxQuantity`, updated `CartItems.prototype.updateQuantity` to normalize 2-arg `(line, 0)` and 5-arg callers via `window.dispatchAddonAwareCartMutation`, and added null guards in `updateLiveRegions` and `updateMessageErrors`. |

**Explicitly Untouched Files:** `snippets/minicart.liquid`, `sections/minicart-form.liquid`, `sections/page-default.liquid`, `blocks/_product-addons.liquid`, and `snippets/cart-addons.liquid` were verified unmodified against `HEAD`.

---

## 6. Product Page, Cart, Checkout & Buy Now Behavior

### Product Page
- Groups render above the Add to Cart / Buy Now buttons with expandable accordions, subtitles, `(optional)` labels, item prices (`+ ₹...` or `From ₹...`), descriptions, thumbnails, conditional notes inputs, and Help links.
- Selecting add-ons updates each group header (`Selected: Pico + Falls`), updates item thumbnails/prices/badges, dynamically disables unavailable multi-option combinations (marking them `(Sold out)`), and reveals the breakdown box (`Product`, `Add-ons (N)` at fixed `qty: 1` per add-on, `Estimated total`). All monetary math runs in integer cents using `Shopify.formatMoney` and active store money format.
- Incomplete multi-option add-ons block Add to Cart / Buy Now with an accessible alert banner, expand the containing accordion if closed, and focus the missing `<select>`.

### Cart & Checkout Relationship Model
- On form submit (both main product form and sticky product form) with selected add-ons:
  - Generates a unique `_addon_bundle_id` (`pca_<timestamp>_<random>`).
  - Sends one atomic `POST /cart/add.js` (or `FormData` when the parent product includes an uploaded file property) containing:
    - **Main product** (`id: mainVariantId`, `quantity: qty`): visible `<Group Label>: <Selected Items>` summary properties + `_addon_bundle_id`, `_addon_role: "parent"`, `_parent_product_id`, `_parent_variant_id`.
    - **Each selected add-on** (`id: addonVariantId`, `quantity: 1` fixed): visible `"For Product": "<Title> (<Variant>)"`, visible `"Notes"` (when entered) + `_addon_bundle_id`, `_addon_role: "addon"`, `_parent_product_id`, `_parent_variant_id`, `_addon_item_id`.
  - Multiple identical sarees added with different add-ons receive distinct `_addon_bundle_id` properties, causing Shopify to keep them as separate cart line items with unique line keys.
  - Because cart templates natively print non-`_` properties while `cart-item.liquid` and `main-cart-items.liquid` suppress the `+`/`-` quantity stepper on `is_addon_line_item` and JS clamps any `qty > 1` mutation down to `1`, add-on items stay locked at `1` qty (`Pico 1`, `Falls 1`, etc.) until removed.
  - Removing a main product (`_addon_role: "parent"`) in the Cart Drawer (`mini-cart-remove-button`, wishlist confirmation removal, or qty `0`) or on the Cart Page (`cart-remove-button` or qty `0`) removes the parent and all add-ons sharing its `_addon_bundle_id` atomically via `/cart/update`. Removing a single add-on removes only that add-on via `/cart/change`.

### Buy Now Compatibility
- When **no add-ons** are selected, the native dynamic checkout button `.btn-checkout-dynamic` remains visible and unchanged.
- When **any add-on is selected (or partially selected)**, `.btn-checkout-dynamic` is hidden and replaced with `.pca-buy-now-btn` ("Buy it now"), which respects main variant availability and the `.conditions_form_product` terms checkbox. Clicking it validates add-ons, submits the complete multi-item `/cart/add.js` request, waits for HTTP 2xx + valid `items` array, and redirects to `${Shopify.routes.root}checkout` only upon success.
- **Limitation (Documented):** Native dynamic accelerated checkout (`{{ form | payment_button }}`) does not reliably inject arbitrary sidecar add-on line items into a single accelerated payment session; hence swapping to a cart-first `/cart/add.js` -> `/checkout` flow guarantees add-ons are never silently dropped on Buy Now.
- **Server-Side Enforcement Limitation (Documented):** Theme-level JavaScript and line item properties enforce add-on pairing and parent-removal cascading in the theme UI/AJAX layer only. They do **not** provide server-side enforcement against direct `/cart/change.js` / Cart API requests or post-redirect edits on checkout itself (which would require Shopify Functions or Checkout UI Extensions).

---

## 7. Testing Results

> **Verification Scope Disclosure:** No Shopify CLI (`shopify` / `theme-check`) or live store theme sync was available or executed in this environment, so live store data/preview remains untouched. Automated verification covered Liquid tag balance, schema/JSONC parsing, JS syntax (`node --check`), untouched-file verification against `git diff HEAD`, and an offline Node DOM/fetch runtime harness mocking Shopify endpoints and browser APIs.

| # | Scenario | Status | Details / Evidence |
|---|---|---|---|
| 1 | Inherit mode displays 3 configured groups & 6 eligible items | **NOT TESTED** | Logic verified by code inspection in `snippets/product-collection-addons.liquid`; requires live Shopify Liquid store preview. |
| 2 | Excluding `Saree Shapewear` hides it while keeping `Cotton Petticoat` | **NOT TESTED** | `excluded_addon_items` ID filter verified by code review; requires Shopify Admin test value + store preview. |
| 3 | Excluding `Pico` hides `Pico` without affecting `Falls` & `Cut` | **NOT TESTED** | Same per-item exclusion filter; requires live preview. |
| 4 | Excluding an entire group hides that group | **NOT TESTED** | `excluded_addon_groups` ID filter verified by code review; requires live preview. |
| 5 | Excluding all items in a group hides the empty group | **NOT TESTED** | Group renders only when `eligible_items_count > 0` and stripped markup is non-empty; requires live preview. |
| 6 | Custom mode displays only `custom_addon_groups` | **NOT TESTED** | `addon_mode == 'custom'` branch verified in Liquid; requires live preview. |
| 7 | Custom mode with no assigned groups hides add-ons | **NOT TESTED** | `eligible_group_count == 0` guard skips rendering root & assets; requires live preview. |
| 8 | Disabled mode hides the entire add-on section | **NOT TESTED** | `unless is_disabled` guard skips output when `addon_mode == 'disabled'`; requires live preview. |
| 9 | Products without configured collection groups show no add-ons | **NOT TESTED** | Verified via `eligible_group_count > 0` check; requires live preview. |
| 10 | Frocks & Pavadai Sattai unaffected | **NOT TESTED** | No collection groups assigned outside Saree; requires live preview. |
| 11 | Newly created groups/items work without code changes | **NOT TESTED** | Zero hardcoded titles, handles, or IDs in Liquid/JS/CSS. |
| 12 | Disabled metaobject entries are hidden | **NOT TESTED** | Both group and item check `enabled.value != true`; requires live preview. |
| 13 | Missing / unavailable add-on products handled gracefully | **NOT TESTED** | `is_item_eligible` requires non-blank product and `available_variants_count > 0`; requires live preview. |
| 14 | Checkbox selection and deselection work correctly | **PASS** (Simulated DOM) | Verified in `test_addons_runtime.mjs` (checkbox selection updates state, group `Selected:` line, totals, notes visibility). |
| 15 | Color and size dropdowns resolve valid variants | **PASS** (Simulated DOM) | Verified in `test_addons_runtime.mjs` (`Black / M` -> `3001`, plus `"See photos and details"` modal `"Use this choice"` syncing `Beige / L` -> `3004`). |
| 16 | Sold-out variants cannot be added | **PASS** (Simulated DOM) | Verified in `test_addons_runtime.mjs`: `Black / L` disabled automatically after selecting `Black`, and incomplete selection fails `validateBeforeSubmit()`. |
| 17 | Pre-pleating notes preserved and submitted | **PASS** (Simulated DOM) | Verified `"6 pleats, neat finish"` submitted under `properties["Notes"]` on the add-on line item in `/cart/add.js`. |
| 18 | Add-on price totals update dynamically while locking add-ons to qty 1 | **PASS** (Simulated DOM) | Verified integer-cents calculation (`qty 2`: Product `Rs. 4000.00`, Add-ons `+ Rs. 900.00` at qty 1 each, Estimated total `Rs. 4900.00`). |
| 19 | Main product (`qty: 2`) + selected add-ons (`qty: 1` fixed) added atomically via `/cart/add.js` | **PASS** (Simulated DOM) | Verified 3-item payload (parent `qty: 2`, both add-ons locked at `qty: 1`) with matching `_addon_bundle_id` and visible summary/parent properties. |
| 20 | Cart drawer and cart page refresh APIs succeed cleanly | **PASS** (Simulated DOM) | Verified `CartNotification` and `CartItems` process section HTML and cart counts from mocked `/cart/update` and `/cart/change` responses without errors. |
| 21 | Removing a main product removes all its associated add-ons | **PASS** (Simulated DOM) | Verified both Cart Drawer (`CartNotification.updateQuantity("saree1:aaa", 0)`) and Cart Page (`CartItems.updateQuantity("1", 0)` and 5-arg `"0"` input) inspect `/cart.js` and dispatch `POST /cart/update` setting parent + bundle add-ons to `0`. |
| 22 | Add-on qty capped at 1 (`qty > 1` clamped) while parent qty changes and single add-on removals work cleanly | **PASS** (Simulated DOM) | Verified attempting add-on qty `2` / `3` in Drawer or Cart Page clamps to `1`, `enforceAddonMaxQuantity` resets rendered rows > 1, single add-on remove removes only itself, and parent qty `2` uses `/cart/change`. |
| 23 | Multiple sarees maintain independent add-on relationships | **PASS** (Simulated DOM) | Verified removing `bundle_1` leaves `bundle_2` items (`saree1:ddd`, `cut2:eee`) untouched in `updates`. |
| 24 | Buy Now does not silently omit selected add-ons | **PASS** (Simulated DOM) | Verified `.btn-checkout-dynamic` hides when add-ons are active and `.pca-buy-now-btn` submits `/cart/add.js` before redirecting to `/checkout`. |
| 25 | Direct product URLs resolve collection add-ons | **NOT TESTED** | `product-collection-addons.liquid` iterates `target_product.collections` regardless of URL; requires live storefront. |
| 26 | Multi-collection products avoid duplicate groups | **NOT TESTED** | Deduplication via `seen_group_ids`; requires live multi-collection test in Shopify. |
| 27 | Desktop, tablet, and mobile responsive layouts | **NOT TESTED** | CSS media queries added for `< 768px`, `tingle` modal responsive sizing; visual browser rendering not run against live store. |
| 28 | Existing variant selector, wishlist, quick view, discounts, shipping, checkout unaffected | **PASS** (Static) / **NOT TESTED** (Live) | `blocks/_product-addons.liquid`, `snippets/cart-addons.liquid`, and cart templates confirmed untouched; `CartNotification`/`CartItems` guards verified; full store regression requires live checkout preview. |
| 29 | Error responses (`updateMessageErrors`) & rapid duplicate clicks | **PASS** (Simulated DOM) | Verified `this.isSubmitting` guard and `updateMessageErrors(..., undefined)` no-throw behavior when remove buttons encounter errors. |
| 30 | Liquid balance, JS syntax (`node --check`), JSONC schemas, git clean isolation | **PASS** (Static) | `verify_all.py`: 9 Liquid files balanced, 4 JS files valid syntax, templates/schemas valid, 5 minicart/page/legacy files untouched vs `HEAD`. |

---

## 8. Remaining Limitations & Pending Configuration

1. **Placeholder Help Pages:** Shopify Admin entries for `Add finishing services` and `Add pre-pleating` currently link `Help Page` to `Your Privacy Choices` (`your-privacy-choices`). The modal detects this handle and displays a friendly notice; replace with published dedicated Shopify Pages once ready.
2. **Service Product Stock Configuration:** For `Pico`, `Falls`, `Cut`, and `Pre-pleating` products, ensure Shopify Admin sets **Track quantity = OFF** (or **Continue selling when out of stock = ON**) and products remain **Active** in Online Store sales channel so multi-saree purchases are never blocked by inventory `0`.
3. **Theme Sync Required for Live Store Verification:** Changes currently exist in local workspace branch `feat/23dec/edit-website` and must be pushed to a development/duplicate theme (`shopify theme push --unpublished` or Theme Library upload) to complete live Liquid rendering and checkout QA (Tests 1–13, 25–28).
4. **No Server-Side Cart Enforcement:** As required to document, direct API calls or checkout-side edits are outside theme JS scope unless paired with Shopify Functions / Checkout UI Extensions.

---

## 9. Performance & Accessibility Notes

- **Zero overhead when unused:** On non-saree products (Frocks, Pavadai Sattai) or `disabled` products, zero CSS, JS, `<template>`, or JSON tags are emitted in the HTML.
- **Asset Loading:** `product-collection-addons.css` and deferred `product-collection-addons.js` are requested only when at least one eligible add-on group renders; add-on item thumbnails use `loading="lazy"` with explicit width/height (`64x64`).
- **Accessibility:** Accordion buttons manage `aria-expanded` and `aria-controls`; validation banners use `role="alert"`; summary boxes use `aria-live="polite"`; modals lock body scroll (`overflow: hidden` / `open-popup`), support close button, overlay click, `Escape` key, and restore focus to the triggering element on close.

---

## 10. Rollback Instructions

To completely revert this feature on the development branch without affecting any pre-existing theme files:

1. **Restore modified files to `HEAD`:**
   ```bash
   git checkout -- \
     assets/cart-components.js \
     assets/cart.js \
     assets/utils.js \
     sections/featured-product.liquid \
     sections/main-cart-items.liquid \
     sections/main-product-layout-2.liquid \
     sections/main-product.liquid \
     snippets/cart-item.liquid \
     templates/product.json \
     templates/product.layout-2.json
   ```
   *(If `.git` is locked in a restricted environment, restore each with `git show HEAD:<path> > <path>`.)*
2. **Delete newly created files:**
   ```bash
   rm -f \
     blocks/_product-collection-addons.liquid \
     snippets/product-collection-addons.liquid \
     snippets/product-collection-addon-group.liquid \
     snippets/product-collection-addon-item.liquid \
     assets/product-collection-addons.css \
     assets/product-collection-addons.js \
     ADDON-IMPLEMENTATION-REPORT.md
   ```

---

## 11. Step-by-Step Shopify Admin Guide for Future Groups & Items

1. **Create each Add-on Product (Shopify Admin → Products):**
   - Create the service or accessory product (e.g., `"Fall & Pico"`, `"Blouse Stitching"`, `"Tassels"`).
   - For unlimited service add-ons, turn **Track quantity OFF** (or enable continue selling) and verify **Status = Active** & **Sales channel = Online Store**.
   - For optioned accessories (Color/Size), add variants and product photos.
2. **Create an Add-on Item Entry (Shopify Admin → Content → Metaobjects → Add-on Item → Add entry):**
   - **Title:** Customer-facing item label.
   - **Product:** Select the add-on product created in Step 1.
   - **Description / Image:** Optional short description and thumbnail (falls back to product image).
   - **Input Type:** Choose `checkbox` (for single-service or simple toggle add-ons) or `variant_dropdown` (for Color/Size selectors).
   - **Enable Notes / Notes Label:** Enable if customers can type custom instructions.
   - **Details Page / Details Button Label / Dropdown Placeholder:** Optional detail modal/link settings.
   - **Enabled:** Must be `True`.
3. **Create or Update an Add-on Group Entry (Shopify Admin → Content → Metaobjects → Add-on Group):**
   - Set **Title** (e.g. `"Add blouse stitching"`), optional **Subtitle**, select **Items** in display order, add optional **Footer Note**, configure **Help Label / Help Page / Help Section / Help Display Type**, choose **Default Open** (`True`/`False`), and set **Enabled = `True`**.
4. **Assign Groups to Collections (Shopify Admin → Products → Collections):**
   - Open any collection (e.g., *Sarees*, *Lehengas*) → scroll to **Metafields → Add-on Groups** → select the desired groups in display order → **Save**. All products in that collection inherit those groups automatically.
5. **Per-Product Overrides or Exclusions (Shopify Admin → Products → `<Product>` → Metafields):**
   - **Add-on Mode:** Keep blank or `inherit` to load collection groups; set `custom` to load **Custom Add-on Groups** exclusively; set `disabled` to hide all add-ons for that product.
   - **Excluded Add-on Groups / Excluded Add-on Items:** Hide specific collection groups or individual items on a particular product without duplicating the collection group.
6. **Publish Dedicated Help Pages (Shopify Admin → Online Store → Pages):**
   - Create a page (e.g. *Saree Finishing & Pre-Pleating Guide*), optionally add section headings with HTML IDs (e.g., `<h2 id="finishing-services">...</h2>`, `<h2 id="pre-pleating">...</h2>`) matching **Help Section**, then update **Help Page** on each `Add-on Group` entry to replace the placeholder `Your Privacy Choices` link.
