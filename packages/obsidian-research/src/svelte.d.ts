/**
 * Lets `tsc` import `.svelte` files. `svelte-check` type-checks the components themselves.
 */

declare module "*.svelte" {
  import type { Component } from "svelte";

  /** A compiled Svelte component. */
  const component: Component<Record<string, unknown>>;
  export default component;
}
