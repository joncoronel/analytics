// Cloudflare's types have an Element too (HTMLRewriter's), whose methods hide the
// ones browsers give every element. This puts those back.
interface Element {
  append(...nodes: (Node | string)[]): void
  prepend(...nodes: (Node | string)[]): void
  before(...nodes: (Node | string)[]): void
  after(...nodes: (Node | string)[]): void
}
