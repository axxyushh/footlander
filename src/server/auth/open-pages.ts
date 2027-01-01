/** Pages anyone may open. Every other page needs an account. */
const OPEN = ["/sign-in", "/sign-up", "/data-sources", "/photo-credits", "/unsubscribe", "/opengraph-image"];
export const isOpenPage = (path: string) => path === "/" || OPEN.some((p) => path === p || path.startsWith(`${p}/`));
